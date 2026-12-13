import { normalizeBrazilianPhone } from "../../../application/whatsapp/normalizePhone";

describe("normalizeBrazilianPhone", () => {
  it.each([
    ["(11) 99999-9999", "5511999999999"],
    ["11999999999", "5511999999999"],
    ["+55 11 99999-9999", "5511999999999"],
    ["5511999999999", "5511999999999"],
    ["011 99999-9999", "5511999999999"],
    ["0011999999999", "5511999999999"],
    ["(85) 98888-7777", "5585988887777"],
    ["11 3456-7890", "551134567890"],
    ["+55 (21) 2345-6789", "552123456789"],
  ])("normaliza %s para %s", (input, expected) => {
    expect(normalizeBrazilianPhone(input)).toBe(expected);
  });

  it.each([
    "",
    "123",
    "99999-9999", // sem DDD
    "12345678901", // celular de 9 dígitos sem começar com 9
    "+1 415 555 0132", // fora do Brasil
    "55119999999999", // longo demais
    "abcdefghij",
  ])("rejeita %s", (input) => {
    expect(normalizeBrazilianPhone(input)).toBeNull();
  });
});
