import {
  centsToReais,
  formatCents,
  formatCentsInput,
  isValidCents,
  normalizeMoneyToCents,
  parseMoneyInput,
  reaisToCents,
} from "../../../application/money/money";

describe("money (centavos inteiros)", () => {
  describe("reaisToCents", () => {
    it("converte valores exatos", () => {
      expect(reaisToCents(200)).toBe(20000);
      expect(reaisToCents(199.9)).toBe(19990);
      expect(reaisToCents(0.01)).toBe(1);
      expect(reaisToCents(1234.56)).toBe(123456);
    });

    it("arredonda half-up com tolerância a erro de ponto flutuante", () => {
      expect(reaisToCents(1.005)).toBe(101);
      expect(reaisToCents(2.675)).toBe(268);
      expect(reaisToCents(0.125)).toBe(13);
      expect(reaisToCents(0.124)).toBe(12);
    });

    it("rejeita valores inválidos", () => {
      expect(reaisToCents(Number.NaN)).toBeNull();
      expect(reaisToCents(Number.POSITIVE_INFINITY)).toBeNull();
      expect(reaisToCents(-1)).toBeNull();
    });
  });

  describe("centsToReais", () => {
    it("deriva o decimal legado a partir dos centavos", () => {
      expect(centsToReais(20000)).toBe(200);
      expect(centsToReais(19990)).toBe(199.9);
      expect(centsToReais(1)).toBe(0.01);
    });
  });

  describe("formatCents", () => {
    it("formata em pt-BR com Intl", () => {
      // Intl pt-BR usa espaço não separável após "R$".
      expect(formatCents(20000).replace(/ /g, " ")).toBe("R$ 200,00");
      expect(formatCents(123456).replace(/ /g, " ")).toBe("R$ 1.234,56");
      expect(formatCents(5).replace(/ /g, " ")).toBe("R$ 0,05");
      expect(formatCents(0).replace(/ /g, " ")).toBe("R$ 0,00");
    });

    it("exibe o mesmo texto que o formato legado decimal exibia", () => {
      const legacy = (v: number) =>
        new Intl.NumberFormat("pt-BR", {
          style: "currency",
          currency: "BRL",
        }).format(v);
      for (const cents of [1, 99, 100, 19990, 20000, 123456, 1000000]) {
        expect(formatCents(cents)).toBe(legacy(cents / 100));
      }
    });
  });

  describe("formatCentsInput", () => {
    it("formata para o campo de texto editável", () => {
      expect(formatCentsInput(20000)).toBe("200,00");
      expect(formatCentsInput(123456)).toBe("1.234,56");
      expect(formatCentsInput(5)).toBe("0,05");
    });
  });

  describe("parseMoneyInput", () => {
    it("aceita os formatos que a usuária digita", () => {
      expect(parseMoneyInput("200")).toBe(20000);
      expect(parseMoneyInput("200,5")).toBe(20050);
      expect(parseMoneyInput("200,50")).toBe(20050);
      expect(parseMoneyInput("1.234,56")).toBe(123456);
      expect(parseMoneyInput("1234.56")).toBe(123456);
      expect(parseMoneyInput("R$ 1.234,56")).toBe(123456);
      expect(parseMoneyInput(" 200 ")).toBe(20000);
      expect(parseMoneyInput("0")).toBe(0);
      expect(parseMoneyInput("1.234")).toBe(123400); // milhar sem centavos
    });

    it("faz ida e volta com formatCentsInput", () => {
      for (const cents of [0, 1, 50, 19990, 20000, 123456, 999999]) {
        expect(parseMoneyInput(formatCentsInput(cents))).toBe(cents);
      }
    });

    it("rejeita entradas inválidas", () => {
      expect(parseMoneyInput("")).toBeNull();
      expect(parseMoneyInput("abc")).toBeNull();
      expect(parseMoneyInput("-10")).toBeNull();
      expect(parseMoneyInput("10,999")).toBeNull(); // mais de 2 casas
      expect(parseMoneyInput("1.2.3,4")).toBeNull();
      expect(parseMoneyInput(",50")).toBeNull();
      expect(parseMoneyInput("R$")).toBeNull();
    });
  });

  describe("isValidCents / normalizeMoneyToCents", () => {
    it("valida centavos inteiros não negativos", () => {
      expect(isValidCents(0)).toBe(true);
      expect(isValidCents(20000)).toBe(true);
      expect(isValidCents(200.5)).toBe(false);
      expect(isValidCents(-1)).toBe(false);
      expect(isValidCents("20000")).toBe(false);
      expect(isValidCents(undefined)).toBe(false);
    });

    it("centavos vencem quando presentes; senão converte o legado", () => {
      expect(normalizeMoneyToCents(15000, 200)).toBe(15000);
      expect(normalizeMoneyToCents(undefined, 199.9)).toBe(19990);
      expect(normalizeMoneyToCents(undefined, undefined)).toBeNull();
      expect(normalizeMoneyToCents(200.5, 200)).toBe(20000); // centavos inválidos caem no legado
    });
  });
});
