import {
  buildPricingPlan,
  calculateTerminationSettlement,
  defaultPricingSettings,
  grantedOnTimeDiscount,
  normalizePricingSettings,
  onTimeDiscountFor,
  suggestMonthlyCents,
} from "../../../application/pricing/pricing";

/**
 * Tabelas de preços: sugestão por semestre/nível/duração (com as
 * fronteiras dos semestres), desconto de pontualidade no
 * vencimento e recálculo do cancelamento antecipado.
 */

const settings = defaultPricingSettings("dono-1");
const EI = "Educação Infantil";
const EF = "Ensino Fundamental";

describe("sugestão de mensalidade pela tabela", () => {
  it("pré-matrícula: início em janeiro do próximo ano usa o 1º semestre", () => {
    // A sugestão depende só do mês de início do contrato: uma
    // matrícula feita em dezembro/2026 para janeiro/2027 cai na
    // tabela do 1º semestre, não na do 2º.
    const suggestion = suggestMonthlyCents(settings, 1, EI, 7);
    expect(suggestion?.semesterName).toBe("1º semestre");
    expect(suggestion?.monthlyCents).toBe(14000);
    expect(suggestion?.tiers).toHaveLength(7);
  });

  it("1º semestre: EI 7 meses = R$ 140 e EF 1 mês = R$ 210", () => {
    expect(suggestMonthlyCents(settings, 1, EI, 7)?.monthlyCents).toBe(14000);
    expect(suggestMonthlyCents(settings, 2, EF, 1)?.monthlyCents).toBe(21000);
    expect(suggestMonthlyCents(settings, 3, EI, 3)?.monthlyCents).toBe(18000);
  });

  it("fronteiras: julho ainda é 1º semestre; agosto já é 2º", () => {
    expect(suggestMonthlyCents(settings, 7, EI, 5)?.monthlyCents).toBe(16000);
    expect(suggestMonthlyCents(settings, 7, EI, 5)?.semesterName).toBe(
      "1º semestre"
    );
    expect(suggestMonthlyCents(settings, 8, EI, 5)?.monthlyCents).toBe(14000);
    expect(suggestMonthlyCents(settings, 8, EI, 5)?.semesterName).toBe(
      "2º semestre"
    );
  });

  it("dezembro é 2º semestre; duração sem faixa não sugere", () => {
    expect(suggestMonthlyCents(settings, 12, EF, 5)?.monthlyCents).toBe(15000);
    // 2º semestre só tem faixas até 5 meses.
    expect(suggestMonthlyCents(settings, 12, EF, 7)).toBeNull();
    expect(suggestMonthlyCents(settings, 6, EI, 12)).toBeNull();
  });

  it("nível inexistente não sugere", () => {
    expect(suggestMonthlyCents(settings, 1, "Ensino Médio", 3)).toBeNull();
  });

  it("editar a tabela muda novas sugestões sem tocar no plano já contratado", () => {
    const suggestion = suggestMonthlyCents(settings, 1, EI, 7)!;
    const plan = buildPricingPlan(suggestion, 14000);

    const edited = defaultPricingSettings("dono-1");
    edited.semesters[0].levels[0].tiers = edited.semesters[0].levels[0].tiers.map(
      (tier) => (tier.months === 7 ? { ...tier, monthlyCents: 13000 } : tier)
    );

    expect(suggestMonthlyCents(edited, 1, EI, 7)?.monthlyCents).toBe(13000);
    // O snapshot do contrato vigente guarda os valores originais.
    expect(plan.tableMonthlyCents).toBe(14000);
    expect(plan.tiers.find((tier) => tier.months === 7)?.monthlyCents).toBe(
      14000
    );
  });

  it("ajuste manual fica registrado no plano (fromTable falso)", () => {
    const suggestion = suggestMonthlyCents(settings, 1, EI, 7)!;
    const plan = buildPricingPlan(suggestion, 13500);
    expect(plan.fromTable).toBe(false);
    expect(plan.tableMonthlyCents).toBe(14000);
    expect(plan.chargedMonthlyCents).toBe(13500);
  });
});

describe("desconto de pontualidade", () => {
  it("pagar no dia do vencimento concede o desconto", () => {
    expect(onTimeDiscountFor(14000, "2027-01-10", "2027-01-10", 2000)).toBe(
      2000
    );
    expect(
      grantedOnTimeDiscount(14000, 12000, "2027-01-10", "2027-01-10", 2000)
    ).toBe(2000);
  });

  it("pagar um dia depois do vencimento não concede desconto", () => {
    expect(onTimeDiscountFor(14000, "2027-01-10", "2027-01-11", 2000)).toBe(0);
    expect(
      grantedOnTimeDiscount(14000, 12000, "2027-01-10", "2027-01-11", 2000)
    ).toBe(0);
  });

  it("desconto é limitado ao valor da mensalidade e ao que faltou pagar", () => {
    expect(onTimeDiscountFor(1500, "2027-01-10", "2027-01-05", 2000)).toBe(
      1500
    );
    // Pagou só R$ 10 a menos: desconto registrado é R$ 10.
    expect(
      grantedOnTimeDiscount(14000, 13000, "2027-01-10", "2027-01-05", 2000)
    ).toBe(1000);
    // Pagou integral: sem desconto registrado.
    expect(
      grantedOnTimeDiscount(14000, 14000, "2027-01-10", "2027-01-05", 2000)
    ).toBe(0);
  });
});

describe("recálculo do cancelamento antecipado", () => {
  const plan = buildPricingPlan(
    suggestMonthlyCents(settings, 1, EI, 7)!,
    14000
  );

  it("7 meses a R$ 140 rescindido com 3 meses usados: acerto de R$ 120", () => {
    const settlement = calculateTerminationSettlement({
      plan,
      contractStartDate: "2027-01-05",
      contractEndDate: "2027-08-04",
      terminatedAt: "2027-03-20",
      chargedMonthlyCents: 14000,
    });
    expect(settlement).toEqual({
      usedMonths: 3,
      contractedMonths: 7,
      usedMonthlyCents: 18000,
      chargedMonthlyCents: 14000,
      monthlyDifferenceCents: 4000,
      amountCents: 12000,
    });
  });

  it("rescisão no mês do término ou depois: sem acerto", () => {
    expect(
      calculateTerminationSettlement({
        plan,
        contractStartDate: "2027-01-05",
        contractEndDate: "2027-08-04",
        terminatedAt: "2027-08-01",
        chargedMonthlyCents: 14000,
      })
    ).toBeNull();
    expect(
      calculateTerminationSettlement({
        plan,
        contractStartDate: "2027-01-05",
        contractEndDate: "2027-08-04",
        terminatedAt: "2027-09-10",
        chargedMonthlyCents: 14000,
      })
    ).toBeNull();
  });

  it("sem plano de tabela: sem acerto", () => {
    expect(
      calculateTerminationSettlement({
        plan: null,
        contractStartDate: "2027-01-05",
        contractEndDate: "2027-08-04",
        terminatedAt: "2027-03-20",
        chargedMonthlyCents: 14000,
      })
    ).toBeNull();
  });

  it("mensalidade cobrada acima da faixa utilizada: sem acerto", () => {
    expect(
      calculateTerminationSettlement({
        plan,
        contractStartDate: "2027-01-05",
        contractEndDate: "2027-08-04",
        terminatedAt: "2027-03-20",
        chargedMonthlyCents: 19000,
      })
    ).toBeNull();
  });

  it("descontos de pontualidade já concedidos não entram no recálculo", () => {
    // Aluno pagou R$ 120/mês (com desconto), mas a mensalidade
    // contratada é R$ 140: o acerto compara valores de tabela.
    const settlement = calculateTerminationSettlement({
      plan,
      contractStartDate: "2027-01-05",
      contractEndDate: "2027-08-04",
      terminatedAt: "2027-02-15",
      chargedMonthlyCents: 14000,
    });
    expect(settlement?.amountCents).toBe((19000 - 14000) * 2);
  });
});

describe("normalização das configurações", () => {
  it("sem documento salvo, valem as tabelas padrão da escola", () => {
    const normalized = normalizePricingSettings(null, "dono-1");
    expect(normalized.onTimeDiscountCents).toBe(2000);
    expect(normalized.semesters).toHaveLength(2);
    expect(normalized.contractClauses.length).toBeGreaterThan(0);
  });

  it("documento inválido cai para os padrões", () => {
    const normalized = normalizePricingSettings(
      { semesters: "x", onTimeDiscountCents: -5 },
      "dono-1"
    );
    expect(normalized.onTimeDiscountCents).toBe(2000);
    expect(normalized.semesters).toHaveLength(2);
  });
});
