import {
  calculateCancellationFee,
  defaultRuleForTermination,
  normalizeTerminationFee,
  toTerminationFeeSnapshot,
  usedMonthsForTermination,
} from "../../../application/finance/cancellationFee";
import {
  DEFAULT_CANCELLATION_FEE_CONFIG,
  normalizeCancellationFeeConfig,
} from "../../../application/finance/financeSettings";
import {
  PricingPlanSnapshot,
  defaultPricingSettings,
  suggestMonthlyCents,
  buildPricingPlan,
} from "../../../application/pricing/pricing";

/** Plano EI 7 meses do 1º semestre: R$ 140/mês (faixas 200…140). */
function eiPlan7(): PricingPlanSnapshot {
  const settings = defaultPricingSettings("dono-1");
  const suggestion = suggestMonthlyCents(settings, 1, "Educação Infantil", 7)!;
  return buildPricingPlan(suggestion, suggestion.monthlyCents);
}

const base = {
  plan: eiPlan7(),
  contractStartDate: "2027-01-05",
  contractEndDate: "2027-08-04",
  contractedMonths: 7,
  chargedMonthlyCents: 14000,
};

describe("taxa de cancelamento — recálculo pela tabela", () => {
  it("EI 7 meses rescindido com 3 meses usados cobra R$ 120", () => {
    const fee = calculateCancellationFee({
      ...base,
      rule: "tabela",
      terminatedAt: "2027-03-20",
    });
    expect(fee.available).toBe(true);
    expect(fee.earlyTermination).toBe(true);
    expect(fee.usedMonths).toBe(3);
    expect(fee.usedMonthlyCents).toBe(18000);
    expect(fee.monthlyDifferenceCents).toBe(4000);
    expect(fee.amountCents).toBe(12000);
  });

  it("rescisão no mês do término não gera taxa", () => {
    const fee = calculateCancellationFee({
      ...base,
      rule: "tabela",
      terminatedAt: "2027-08-04",
    });
    expect(fee.earlyTermination).toBe(false);
    expect(fee.amountCents).toBe(0);
  });

  it("sem plano de tabela, a regra fica indisponível com explicação", () => {
    const fee = calculateCancellationFee({
      ...base,
      plan: null,
      rule: "tabela",
      terminatedAt: "2027-03-20",
    });
    expect(fee.available).toBe(false);
    expect(fee.unavailableReason).toContain("plano de tabela");
    expect(fee.amountCents).toBe(0);
  });
});

describe("taxa de cancelamento — demais regras", () => {
  it("taxa fixa cobra o valor configurado na rescisão antecipada", () => {
    const fee = calculateCancellationFee({
      ...base,
      rule: "fixa",
      fixedCents: 10000,
      terminatedAt: "2027-03-20",
    });
    expect(fee.amountCents).toBe(10000);
    expect(fee.fixedCents).toBe(10000);
  });

  it("taxa fixa não cobra quando o contrato já completou o período", () => {
    const fee = calculateCancellationFee({
      ...base,
      rule: "fixa",
      fixedCents: 10000,
      terminatedAt: "2027-08-04",
    });
    expect(fee.amountCents).toBe(0);
  });

  it("percentual incide sobre o valor restante (4 × R$ 140 × 10% = R$ 56)", () => {
    const fee = calculateCancellationFee({
      ...base,
      rule: "percentual-restante",
      percentBps: 1000,
      terminatedAt: "2027-03-20",
    });
    expect(fee.remainingMonths).toBe(4);
    expect(fee.remainingValueCents).toBe(56000);
    expect(fee.amountCents).toBe(5600);
  });

  it("percentual arredonda para o centavo mais próximo", () => {
    const fee = calculateCancellationFee({
      ...base,
      rule: "percentual-restante",
      percentBps: 333, // 3,33% de R$ 560 = R$ 18,648 → R$ 18,65
      terminatedAt: "2027-03-20",
    });
    expect(fee.amountCents).toBe(1865);
  });

  it("percentual fica indisponível em contrato indeterminado", () => {
    const fee = calculateCancellationFee({
      ...base,
      rule: "percentual-restante",
      percentBps: 1000,
      contractedMonths: null,
      contractEndDate: null,
      terminatedAt: "2027-03-20",
    });
    expect(fee.available).toBe(false);
    expect(fee.unavailableReason).toContain("indeterminado");
  });

  it("sem taxa nunca cobra", () => {
    const fee = calculateCancellationFee({
      ...base,
      rule: "sem-taxa",
      terminatedAt: "2027-03-20",
    });
    expect(fee.amountCents).toBe(0);
    expect(fee.available).toBe(true);
  });

  it("valor manual prevalece e vale mesmo sem rescisão antecipada", () => {
    const fee = calculateCancellationFee({
      ...base,
      rule: "manual",
      manualCents: 7500,
      terminatedAt: "2027-08-04",
    });
    expect(fee.amountCents).toBe(7500);
    expect(fee.manualCents).toBe(7500);
  });

  it("cancelamento antes do início: percentual sobre o contrato inteiro", () => {
    const fee = calculateCancellationFee({
      ...base,
      rule: "percentual-restante",
      percentBps: 1000,
      terminatedAt: "2026-12-20",
    });
    expect(fee.usedMonths).toBe(0);
    expect(fee.remainingMonths).toBe(7);
    expect(fee.amountCents).toBe(9800); // 10% de 7 × R$ 140
  });
});

describe("meses utilizados e demonstrativo", () => {
  it("conta do mês de início ao mês da rescisão, inclusive", () => {
    expect(usedMonthsForTermination("2027-01-05", "2027-01-31", 7)).toBe(1);
    expect(usedMonthsForTermination("2027-01-05", "2027-03-01", 7)).toBe(3);
    expect(usedMonthsForTermination("2027-01-05", "2026-12-31", 7)).toBe(0);
    expect(usedMonthsForTermination("2027-01-05", "2028-01-01", 7)).toBe(7);
  });

  it("o demonstrativo gravado normaliza de volta sem perdas", () => {
    const fee = calculateCancellationFee({
      ...base,
      rule: "percentual-restante",
      percentBps: 1000,
      terminatedAt: "2027-03-20",
    });
    const snapshot = toTerminationFeeSnapshot(fee);
    expect(normalizeTerminationFee(snapshot)).toEqual(snapshot);
  });

  it("demonstrativo inválido é rejeitado", () => {
    expect(normalizeTerminationFee(null)).toBeNull();
    expect(normalizeTerminationFee({ rule: "outra" })).toBeNull();
    expect(
      normalizeTerminationFee({ rule: "fixa", amountCents: -1 })
    ).toBeNull();
  });
});

describe("configuração da regra padrão", () => {
  it("sem configuração, o padrão é o recálculo pela tabela", () => {
    expect(normalizeCancellationFeeConfig(null)).toEqual(
      DEFAULT_CANCELLATION_FEE_CONFIG
    );
    expect(normalizeCancellationFeeConfig({})).toEqual(
      DEFAULT_CANCELLATION_FEE_CONFIG
    );
  });

  it("lê os campos planos do documento", () => {
    expect(
      normalizeCancellationFeeConfig({
        cancellationMode: "percentual-restante",
        cancellationPercentBps: 1500,
        cancellationFixedCents: 5000,
      })
    ).toEqual({
      mode: "percentual-restante",
      percentBps: 1500,
      fixedCents: 5000,
    });
  });

  it("valores inválidos caem para o padrão campo a campo", () => {
    expect(
      normalizeCancellationFeeConfig({
        cancellationMode: "invalido",
        cancellationPercentBps: 99999,
        cancellationFixedCents: -5,
      })
    ).toEqual(DEFAULT_CANCELLATION_FEE_CONFIG);
  });

  it("regra inicial: padrão da escola; tabela sem plano cai para sem taxa", () => {
    expect(
      defaultRuleForTermination(
        { mode: "fixa", fixedCents: 1000, percentBps: 0 },
        false
      )
    ).toBe("fixa");
    expect(
      defaultRuleForTermination(DEFAULT_CANCELLATION_FEE_CONFIG, true)
    ).toBe("tabela");
    expect(
      defaultRuleForTermination(DEFAULT_CANCELLATION_FEE_CONFIG, false)
    ).toBe("sem-taxa");
  });
});
