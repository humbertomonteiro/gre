import {
  LATE_FEE_GAP,
  describeLateFee,
  lateFeeAmountCents,
  lateFeeClause,
  lateFeeRuleFromConfig,
} from "../../../application/money/lateFee";
import { formatCents } from "../../../application/money/money";

/** Texto normalizado (Intl usa espaço não separável após "R$"). */
function plain(text: string): string {
  return text.replace(/\u00A0/g, " ");
}

describe("lateFee", () => {
  describe("percentual", () => {
    const rule = { kind: "percent", percent: 2 } as const;

    it("descreve a multa percentual", () => {
      expect(describeLateFee(rule)).toBe("multa de 2% sobre a mensalidade por mês corrido de atraso");
    });

    it("descreve percentual fracionário com duas casas", () => {
      expect(describeLateFee({ kind: "percent", percent: 2.5 })).toBe(
        "multa de 2,50% sobre a mensalidade por mês corrido de atraso"
      );
    });

    it("calcula a multa sobre a mensalidade, com arredondamento", () => {
      expect(lateFeeAmountCents(rule, 20000)).toBe(400);
      expect(lateFeeAmountCents(rule, 19999)).toBe(400);
    });

    it("acumula por mês corrido de atraso", () => {
      expect(lateFeeAmountCents(rule, 20000, 3)).toBe(1200);
    });

    it("adaptador traduz a configuração financeira (pontos-base)", () => {
      expect(
        lateFeeRuleFromConfig({ mode: "percent", percentBps: 200, fixedCents: 2000 })
      ).toEqual({ kind: "percent", percent: 2 });
      expect(
        lateFeeRuleFromConfig({ mode: "fixed", percentBps: 200, fixedCents: 1000 })
      ).toEqual({ kind: "fixedPerMonth", amountCents: 1000 });
    });

    it("a cláusula do contrato reflete o percentual", () => {
      expect(lateFeeClause(rule)).toContain("2%");
    });
  });

  describe("valor fixo", () => {
    const rule = { kind: "fixed", amountCents: 1000 } as const;

    it("descreve a multa fixa", () => {
      expect(plain(describeLateFee(rule))).toBe(
        `multa de ${plain(formatCents(1000))}`
      );
      expect(plain(describeLateFee(rule))).toContain("R$ 10,00");
    });

    it("o valor não depende dos meses de atraso", () => {
      expect(lateFeeAmountCents(rule, 20000)).toBe(1000);
      expect(lateFeeAmountCents(rule, 20000, 5)).toBe(1000);
    });
  });

  describe("valor fixo por mês", () => {
    const rule = { kind: "fixedPerMonth", amountCents: 2000 } as const;

    it("descreve a multa por mês corrido", () => {
      expect(plain(describeLateFee(rule))).toContain(
        "por mês corrido de atraso"
      );
    });

    it("multiplica pelos meses corridos de atraso", () => {
      expect(lateFeeAmountCents(rule, 20000, 1)).toBe(2000);
      expect(lateFeeAmountCents(rule, 20000, 3)).toBe(6000);
    });

    it("trata zero meses como um mês", () => {
      expect(lateFeeAmountCents(rule, 20000, 0)).toBe(2000);
    });
  });

  describe("sem regra configurada", () => {
    it("a descrição vira lacuna sublinhada", () => {
      expect(describeLateFee(null)).toContain(LATE_FEE_GAP);
      expect(describeLateFee(undefined)).toContain(LATE_FEE_GAP);
      expect(lateFeeClause(null)).toContain(LATE_FEE_GAP);
    });

    it("não calcula valor de multa", () => {
      expect(lateFeeAmountCents(null, 20000)).toBeNull();
      expect(lateFeeAmountCents(undefined, 20000, 3)).toBeNull();
    });
  });
});
