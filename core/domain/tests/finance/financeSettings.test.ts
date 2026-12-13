import {
  DEFAULT_LATE_FEE_CONFIG,
  LateFeeConfig,
  bpsToPercent,
  lateFeePerMonthCents,
  lateFeeConfigToDoc,
  normalizeLateFeeConfig,
  percentToBps,
} from "@/core/application/finance/financeSettings";

describe("normalizeLateFeeConfig", () => {
  it("sem documento vale o padrão histórico (R$ 20 fixos/mês)", () => {
    expect(normalizeLateFeeConfig(null)).toEqual(DEFAULT_LATE_FEE_CONFIG);
    expect(normalizeLateFeeConfig(undefined)).toEqual(DEFAULT_LATE_FEE_CONFIG);
    expect(normalizeLateFeeConfig({})).toEqual(DEFAULT_LATE_FEE_CONFIG);
  });

  it("lê o documento gravado (campos planos)", () => {
    expect(
      normalizeLateFeeConfig({
        userId: "u1",
        lateFeeMode: "percent",
        lateFeePercentBps: 250,
        lateFeeFixedCents: 1500,
      })
    ).toEqual({ mode: "percent", percentBps: 250, fixedCents: 1500 });
  });

  it("valores inválidos caem para o padrão campo a campo", () => {
    expect(
      normalizeLateFeeConfig({
        lateFeeMode: "juros",
        lateFeePercentBps: 99999,
        lateFeeFixedCents: -5,
      })
    ).toEqual(DEFAULT_LATE_FEE_CONFIG);
    expect(
      normalizeLateFeeConfig({
        lateFeeMode: "percent",
        lateFeePercentBps: 2.5,
        lateFeeFixedCents: 3000,
      })
    ).toEqual({ mode: "percent", percentBps: 200, fixedCents: 3000 });
  });

  it("lateFeeConfigToDoc grava os campos planos com userId", () => {
    expect(
      lateFeeConfigToDoc("u1", { mode: "percent", percentBps: 200, fixedCents: 2000 })
    ).toEqual({
      userId: "u1",
      lateFeeMode: "percent",
      lateFeePercentBps: 200,
      lateFeeFixedCents: 2000,
    });
  });
});

describe("lateFeePerMonthCents", () => {
  it("percentual: 2% de R$ 120,00 = R$ 2,40", () => {
    const config: LateFeeConfig = { mode: "percent", percentBps: 200, fixedCents: 2000 };
    expect(lateFeePerMonthCents(12000, config)).toBe(240);
  });

  it("percentual arredonda para o centavo mais próximo (meio para cima)", () => {
    const config: LateFeeConfig = { mode: "percent", percentBps: 250, fixedCents: 2000 };
    // 2,5% de R$ 99,99 = R$ 2,49975 → R$ 2,50
    expect(lateFeePerMonthCents(9999, config)).toBe(250);
    // 2,5% de R$ 100,10 = R$ 2,5025 → R$ 2,50
    expect(lateFeePerMonthCents(10010, config)).toBe(250);
  });

  it("valor fixo ignora a mensalidade", () => {
    const config: LateFeeConfig = { mode: "fixed", percentBps: 200, fixedCents: 1500 };
    expect(lateFeePerMonthCents(12000, config)).toBe(1500);
    expect(lateFeePerMonthCents(50000, config)).toBe(1500);
  });

  it("percentual zero e fixo zero significam sem multa", () => {
    expect(lateFeePerMonthCents(12000, { mode: "percent", percentBps: 0, fixedCents: 2000 })).toBe(0);
    expect(lateFeePerMonthCents(12000, { mode: "fixed", percentBps: 200, fixedCents: 0 })).toBe(0);
  });
});

describe("percentToBps / bpsToPercent", () => {
  it("converte com arredondamento e teto de 100%", () => {
    expect(percentToBps(2)).toBe(200);
    expect(percentToBps(2.5)).toBe(250);
    expect(percentToBps(0.333)).toBe(33);
    expect(percentToBps(150)).toBe(10000);
    expect(percentToBps(-1)).toBe(0);
    expect(bpsToPercent(250)).toBe(2.5);
  });
});
