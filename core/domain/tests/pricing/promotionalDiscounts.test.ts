import {
  PromotionalDiscount,
  normalizePromoDiscount,
  normalizePromoDiscounts,
  promoDiscountsForCompetence,
  promoScopeLabel,
  promoValueLabel,
} from "../../../application/pricing/promotionalDiscounts";
import { formatCents } from "../../../application/money/money";

/**
 * Descontos promocionais: descrição breve obrigatória, valor fixo
 * ou percentual por parcela, escopo em uma parcela específica ou
 * em todas. O promocional reduz a parcela antes do desconto de
 * pontualidade; o total nunca passa do valor bruto.
 */

const fixedAll: PromotionalDiscount = {
  id: "promo-1",
  description: "Promoção matrícula antecipada",
  kind: "fixed",
  fixedCents: 1000,
  scope: { type: "all" },
  active: true,
};

describe("aplicação dos descontos promocionais", () => {
  it("desconto fixo em todas: R$ 140 → R$ 130 em qualquer competência", () => {
    for (const month of [1, 3, 7]) {
      const applied = promoDiscountsForCompetence([fixedAll], month, 2026, 14000);
      expect(applied.totalCents).toBe(1000);
      expect(applied.netCents).toBe(13000);
      expect(applied.items).toEqual([
        { description: "Promoção matrícula antecipada", amountCents: 1000 },
      ]);
    }
  });

  it("desconto fixo numa parcela só não vaza para as outras", () => {
    const marchOnly: PromotionalDiscount = {
      ...fixedAll,
      id: "promo-2",
      description: "Acordo de março",
      fixedCents: 2000,
      scope: { type: "installment", month: 3, year: 2026 },
    };
    expect(promoDiscountsForCompetence([marchOnly], 3, 2026, 14000).netCents).toBe(12000);
    expect(promoDiscountsForCompetence([marchOnly], 4, 2026, 14000).netCents).toBe(14000);
    expect(promoDiscountsForCompetence([marchOnly], 3, 2027, 14000).netCents).toBe(14000);
  });

  it("desconto percentual incide sobre o bruto", () => {
    const percent: PromotionalDiscount = {
      id: "promo-3",
      description: "Irmão matriculado",
      kind: "percent",
      percentBps: 1000, // 10%
      scope: { type: "all" },
      active: true,
    };
    const applied = promoDiscountsForCompetence([percent], 1, 2026, 14000);
    expect(applied.totalCents).toBe(1400);
    expect(applied.netCents).toBe(12600);
  });

  it("descontos combinam na ordem cadastrada e o total é limitado ao bruto", () => {
    const big: PromotionalDiscount = {
      ...fixedAll,
      id: "promo-4",
      description: "Bolsa parcial",
      fixedCents: 10000,
    };
    const applied = promoDiscountsForCompetence([big, fixedAll], 1, 2026, 9000);
    expect(applied.totalCents).toBe(9000);
    expect(applied.netCents).toBe(0);
    expect(applied.items).toEqual([
      { description: "Bolsa parcial", amountCents: 9000 },
    ]);
  });

  it("desconto desativado não se aplica", () => {
    const inactive = { ...fixedAll, active: false };
    expect(promoDiscountsForCompetence([inactive], 1, 2026, 14000).netCents).toBe(14000);
  });
});

describe("validação dos descontos promocionais", () => {
  it("descrição é obrigatória e limitada a 80 caracteres", () => {
    expect(normalizePromoDiscount({ ...fixedAll, description: "  " })).toBeNull();
    expect(
      normalizePromoDiscount({ ...fixedAll, description: "x".repeat(81) })
    ).toBeNull();
    expect(normalizePromoDiscount(fixedAll)?.description).toBe(
      "Promoção matrícula antecipada"
    );
  });

  it("percentual fora de 1–10000 pontos-base é descartado", () => {
    const base = { ...fixedAll, kind: "percent" as const, fixedCents: undefined };
    expect(normalizePromoDiscount({ ...base, percentBps: 0 })).toBeNull();
    expect(normalizePromoDiscount({ ...base, percentBps: 10001 })).toBeNull();
    expect(normalizePromoDiscount({ ...base, percentBps: 550 })?.percentBps).toBe(550);
  });

  it("valor fixo precisa ser positivo; escopo inválido descarta", () => {
    expect(normalizePromoDiscount({ ...fixedAll, fixedCents: 0 })).toBeNull();
    expect(
      normalizePromoDiscount({
        ...fixedAll,
        scope: { type: "installment", month: 13, year: 2026 },
      })
    ).toBeNull();
  });

  it("lista normaliza removendo inválidos e duplicados, com teto de 20", () => {
    const list = normalizePromoDiscounts([
      fixedAll,
      fixedAll,
      { ...fixedAll, id: "promo-x", description: "" },
      ...Array.from({ length: 25 }, (_, i) => ({
        ...fixedAll,
        id: `promo-extra-${i}`,
      })),
    ]);
    expect(list.length).toBeLessThanOrEqual(20);
    expect(list.filter((d) => d.id === "promo-1")).toHaveLength(1);
  });

  it("rótulos de escopo e valor para exibição", () => {
    expect(promoScopeLabel({ type: "all" })).toBe("Todas as parcelas");
    expect(promoScopeLabel({ type: "installment", month: 3, year: 2026 })).toBe(
      "Parcela de mar/2026"
    );
    expect(promoValueLabel(fixedAll, formatCents)).toBe(
      `${formatCents(1000)} por parcela`
    );
    expect(
      promoValueLabel(
        { ...fixedAll, kind: "percent", percentBps: 1000 },
        formatCents
      )
    ).toBe("10% por parcela");
  });
});
