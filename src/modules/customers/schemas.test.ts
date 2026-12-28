import { describe, expect, it } from "vitest";
import { createCustomerSchema, updateCustomerSchema } from "./schemas";

const required = { full_name: "Ana", identification: "0102", address: "Calle 1" };

describe("createCustomerSchema", () => {
  it("trims values and stores missing phone and email as null", () => {
    const parsed = createCustomerSchema.parse({
      full_name: " Ana ",
      identification: " 0102 ",
      address: " Calle 1 ",
      phone: "  ",
      email: "",
    });
    expect(parsed).toEqual({ ...required, phone: null, email: null });
  });

  it("accepts a phone and an email", () => {
    expect(createCustomerSchema.parse({ ...required, phone: " 099 ", email: " A@B.ec " })).toMatchObject({
      phone: "099",
      email: "a@b.ec",
    });
  });

  it.each([
    ["full_name", "  ", "Ingresa el nombre."],
    ["identification", "", "Ingresa la identificación."],
    ["address", " ", "Ingresa la dirección."],
    ["email", "nope", "Ingresa un correo válido."],
    ["full_name", "a".repeat(121), "El nombre es demasiado largo."],
    ["identification", "1".repeat(31), "La identificación es demasiado larga."],
    ["address", "a".repeat(251), "La dirección es demasiado larga."],
    ["phone", "1".repeat(31), "El teléfono es demasiado largo."],
  ])("rejects %s %j", (field, value, message) => {
    const result = createCustomerSchema.safeParse({ ...required, [field]: value });
    expect(result.error?.issues[0]).toMatchObject({ path: [field], message });
  });
});

describe("updateCustomerSchema", () => {
  it("needs the id of the customer", () => {
    expect(updateCustomerSchema.safeParse(required).success).toBe(false);
  });
});
