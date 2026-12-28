import { SelectField } from "@/shared/components/select-field";
import { ROLE_LABELS, type AppRole } from "../types";

const options = (Object.keys(ROLE_LABELS) as AppRole[]).map((value) => ({ value, label: ROLE_LABELS[value] }));

export function RoleField({ defaultValue = "seller" }: { defaultValue?: AppRole }) {
  return <SelectField name="role" label="Rol" defaultValue={defaultValue} options={options} />;
}
