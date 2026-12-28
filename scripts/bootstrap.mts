/** Creates the first administrator. Safe to run again: it does nothing if one exists. */
import nextEnv from "@next/env";
import { createClient } from "@supabase/supabase-js";

const MIN_PASSWORD_LENGTH = 10;

nextEnv.loadEnvConfig(process.cwd(), true, { info: () => {}, error: console.error });

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing environment variable: ${name}`);
    process.exit(1);
  }
  return value;
}

function stop(message: string, cause: { message: string }): never {
  console.error(`${message}: ${cause.message}`);
  process.exit(1);
}

const supabase = createClient(required("NEXT_PUBLIC_SUPABASE_URL"), required("SUPABASE_SECRET_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: admins, error: readError } = await supabase
  .from("profiles")
  .select("email")
  .eq("role", "admin")
  .eq("is_active", true)
  .limit(1);
if (readError) stop("Could not read the existing users", readError);
if (admins.length > 0) {
  console.log("An active administrator already exists. Nothing to do.");
  process.exit(0);
}

const email = required("BOOTSTRAP_ADMIN_EMAIL").trim().toLowerCase();
const password = required("BOOTSTRAP_ADMIN_PASSWORD");
const fullName = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || "Administrador";
if (password.length < MIN_PASSWORD_LENGTH) {
  console.error(`BOOTSTRAP_ADMIN_PASSWORD needs at least ${MIN_PASSWORD_LENGTH} characters.`);
  process.exit(1);
}

const { data: created, error: createError } = await supabase.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
});
if (createError) stop("Could not create the administrator", createError);

const { error: profileError } = await supabase
  .from("profiles")
  .insert({ id: created.user.id, email, full_name: fullName, role: "admin", must_change_password: true });
if (profileError) {
  await supabase.auth.admin.deleteUser(created.user.id);
  stop("Could not create the administrator profile", profileError);
}

console.log(`Administrator created: ${email}. The password must be changed on first login.`);
