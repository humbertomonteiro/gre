import { amountInWords } from "../../../application/money/amountInWords";

/**
 * Valor por extenso usado em contratos e recibos: os textos
 * esperados são os gerados pela implementação vigente.
 */
describe("amountInWords", () => {
  it("zero reais", () => {
    expect(amountInWords(0)).toBe("zero reais");
  });

  it("um real (singular)", () => {
    expect(amountInWords(100)).toBe("um real");
  });

  it("cento e vinte reais", () => {
    expect(amountInWords(12000)).toBe("cento e vinte reais");
  });

  it("milhares com centavos", () => {
    expect(amountInWords(123456)).toBe(
      "mil e duzentos e trinta e quatro reais e cinquenta e seis centavos"
    );
  });

  it("um milhão de reais em centavos", () => {
    expect(amountInWords(100000000)).toBe("um milhão de reais");
  });

  it("somente centavos", () => {
    expect(amountInWords(50)).toBe("cinquenta centavos");
    expect(amountInWords(1)).toBe("um centavo");
    expect(amountInWords(99)).toBe("noventa e nove centavos");
  });

  it("reais e centavos no singular", () => {
    expect(amountInWords(101)).toBe("um real e um centavo");
    expect(amountInWords(199)).toBe("um real e noventa e nove centavos");
  });

  it("rejeita valores inválidos", () => {
    expect(() => amountInWords(-1)).toThrow();
    expect(() => amountInWords(10.5)).toThrow();
    expect(() => amountInWords(Number.NaN)).toThrow();
  });
});
