/**
 * Valor monetário por extenso em pt-BR, para recibos e contratos
 * (ex.: 12000 → "cento e vinte reais").
 *
 * Suporta valores de R$ 0,00 até R$ 999.999.999,99 — muito além de
 * qualquer mensalidade de reforço escolar. Fora dessa faixa, lança
 * erro em vez de gerar um extenso errado num documento.
 */

const UNITS = [
  "zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove",
  "dez", "onze", "doze", "treze", "quatorze", "quinze", "dezesseis", "dezessete",
  "dezoito", "dezenove",
];
const TENS = [
  "", "", "vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta",
  "oitenta", "noventa",
];
const HUNDREDS = [
  "", "cento", "duzentos", "trezentos", "quatrocentos", "quinhentos",
  "seiscentos", "setecentos", "oitocentos", "novecentos",
];

function under1000(n: number): string {
  if (n === 100) return "cem";
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds > 0) parts.push(HUNDREDS[hundreds]);
  if (rest > 0) {
    if (rest < 20) {
      parts.push(UNITS[rest]);
    } else {
      const tens = Math.floor(rest / 10);
      const unit = rest % 10;
      parts.push(unit > 0 ? `${TENS[tens]} e ${UNITS[unit]}` : TENS[tens]);
    }
  }
  return parts.join(" e ");
}

function integerInWords(n: number): string {
  if (n === 0) return "zero";
  const scales: Array<[number, string, string]> = [
    [1_000_000, "milhão", "milhões"],
    [1_000, "mil", "mil"],
  ];
  let remaining = n;
  const chunks: string[] = [];
  for (const [value, singular, plural] of scales) {
    const count = Math.floor(remaining / value);
    if (count === 0) continue;
    remaining -= count * value;
    if (value === 1_000 && count === 1) {
      chunks.push("mil");
    } else {
      chunks.push(`${under1000(count)} ${count === 1 ? singular : plural}`);
    }
  }
  if (remaining > 0) chunks.push(under1000(remaining));

  if (chunks.length === 1) return chunks[0];
  const last = chunks[chunks.length - 1];
  const needsE =
    remaining > 0 && remaining < 100
      ? true
      : last.startsWith("cem") || last.includes(" e ");
  return `${chunks.slice(0, -1).join(" ")}${needsE ? " e " : " "}${last}`;
}

/** Centavos → extenso monetário ("cento e vinte reais e cinquenta centavos"). */
export function amountInWords(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new Error("Valor inválido para extenso monetário.");
  }
  const reais = Math.floor(cents / 100);
  const centavos = cents % 100;
  if (reais > 999_999_999) {
    throw new Error("Valor acima do limite suportado pelo extenso monetário.");
  }

  const parts: string[] = [];
  if (reais > 0) {
    // Milhões exatos pedem "de" antes do substantivo ("um milhão de reais").
    const deReais =
      reais >= 1_000_000 && reais % 1_000_000 === 0 ? "de " : "";
    parts.push(
      `${integerInWords(reais)} ${deReais}${reais === 1 ? "real" : "reais"}`
    );
  }
  if (centavos > 0) {
    parts.push(
      `${integerInWords(centavos)} ${centavos === 1 ? "centavo" : "centavos"}`
    );
  }
  if (parts.length === 0) return "zero reais";
  return parts.join(" e ");
}
