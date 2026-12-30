import {
  buildRegistrationDiscount,
  parsePercentInput,
  parseWholeReaisInput,
  registrationDiscountErrors,
  registrationDiscountPreview,
} from "../lib/registrationDiscount";

describe("desconto no cadastro do aluno", () => {
  it("valor fixo é em reais inteiros", () => {
    expect(parseWholeReaisInput("10")).toBe(1000);
    expect(parseWholeReaisInput("R$ 20")).toBe(2000);
    expect(parseWholeReaisInput("10,50")).toBeNull();
    expect(parseWholeReaisInput("0")).toBeNull();
  });

  it("percentual aceita vírgula e limita a 100%", () => {
    expect(parsePercentInput("10")).toBe(1000);
    expect(parsePercentInput("7,5%")).toBe(750);
    expect(parsePercentInput("101")).toBeNull();
    expect(parsePercentInput("0")).toBeNull();
  });

  it("monta desconto fixo para todas as parcelas com descrição", () => {
    expect(
      buildRegistrationDiscount(
        {
          discountKind: "fixed",
          discountValue: "10",
          discountDescription: "Promoção de matrícula",
          discountScope: "all",
        },
        "d1",
        { month: 1, year: 2027 }
      )
    ).toEqual({
      id: "d1",
      description: "Promoção de matrícula",
      kind: "fixed",
      fixedCents: 1000,
      scope: { type: "all" },
      active: true,
    });
  });

  it("percentual só na primeira parcela usa a competência inicial", () => {
    const discount = buildRegistrationDiscount(
      {
        discountKind: "percent",
        discountValue: "10",
        discountDescription: "Irmão matriculado",
        discountScope: "first",
      },
      "d2",
      { month: 1, year: 2027 }
    );
    expect(discount?.percentBps).toBe(1000);
    expect(discount?.scope).toEqual({
      type: "installment",
      month: 1,
      year: 2027,
    });
  });

  it("prévia mostra antes e depois sem passar do bruto", () => {
    expect(
      registrationDiscountPreview(
        {
          discountKind: "fixed",
          discountValue: "10",
          discountDescription: "Promoção",
          discountScope: "all",
        },
        14000
      )
    ).toEqual({ discountCents: 1000, netCents: 13000 });
    expect(
      registrationDiscountPreview(
        {
          discountKind: "percent",
          discountValue: "10",
          discountDescription: "Promoção",
          discountScope: "all",
        },
        14000
      )
    ).toEqual({ discountCents: 1400, netCents: 12600 });
  });

  it("exige descrição e não aceita fixo maior que a parcela", () => {
    const errors = registrationDiscountErrors(
      {
        discountKind: "fixed",
        discountValue: "200",
        discountDescription: "",
        discountScope: "all",
      },
      14000
    );
    expect(errors.discountDescription).toBeTruthy();
    expect(errors.discountValue).toContain("maior que o valor da parcela");
  });

  it("sem desconto não gera erro nem desconto", () => {
    const values = {
      discountKind: "none" as const,
      discountValue: "",
      discountDescription: "",
      discountScope: "all" as const,
    };
    expect(registrationDiscountErrors(values, 14000)).toEqual({});
    expect(
      buildRegistrationDiscount(values, "d3", { month: 1, year: 2027 })
    ).toBeNull();
  });
});
