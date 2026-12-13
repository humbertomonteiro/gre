/**
 * Dinheiro em centavos inteiros.
 *
 * Todos os valores monetários do GRE são guardados e calculados em
 * centavos inteiros (ex.: R$ 1.234,56 = 123456). Isso elimina os
 * erros de arredondamento de ponto flutuante que valores decimais em
 * reais acumulavam em somas, multas e descontos.
 *
 * Convenções:
 * - Conversão de reais (legado) para centavos usa arredondamento
 *   "meio para cima" (round half up) sobre o valor absoluto.
 * - A exibição usa `Intl.NumberFormat` pt-BR/BRL a partir dos
 *   centavos, sem passar por float intermediário além da divisão
 *   final por 100 feita pelo próprio formatador.
 * - A leitura da entrada do usuário aceita o formato pt-BR
 *   ("1.234,56", "200", "200,5") e também o formato com ponto
 *   decimal ("1234.56"), retornando `null` para entradas inválidas.
 */

const brlFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const decimalFormatter = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Um valor em centavos é válido quando é um inteiro seguro ≥ 0. */
export function isValidCents(value: unknown): value is number {
  return (
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0
  );
}

/**
 * Converte um valor decimal em reais (formato legado) para centavos
 * inteiros, com arredondamento meio-para-cima. Retorna `null` para
 * valores não finitos ou negativos (valores monetários do GRE nunca
 * são negativos; um legado negativo é dado ambíguo e deve ser
 * sinalizado, não convertido silenciosamente).
 */
export function reaisToCents(reais: number): number | null {
  if (typeof reais !== "number" || !Number.isFinite(reais) || reais < 0) {
    return null;
  }
  // O épsilon corrige representações como 1.005 * 100 = 100.49999...
  return Math.round(reais * 100 + 1e-9);
}

/** Converte centavos para reais decimais (apenas para o campo legado). */
export function centsToReais(cents: number): number {
  return cents / 100;
}

/** Formata centavos como moeda pt-BR: 123456 → "R$ 1.234,56". */
export function formatCents(cents: number): string {
  return brlFormatter.format(cents / 100);
}

/**
 * Formata centavos para preencher um campo de entrada monetária,
 * sem o símbolo: 123456 → "1.234,56".
 */
export function formatCentsInput(cents: number): string {
  return decimalFormatter.format(cents / 100);
}

/**
 * Lê um valor monetário digitado pelo usuário e devolve centavos
 * inteiros, ou `null` se a entrada for inválida.
 *
 * Aceita: "200", "200,5", "200,56", "1.234,56", "1234.56",
 * "R$ 1.234,56", com espaços ao redor. Rejeita: vazio, texto,
 * mais de 2 casas decimais, negativos (sinal não é aceito na
 * entrada de valores do GRE).
 */
export function parseMoneyInput(raw: string): number | null {
  if (typeof raw !== "string") return null;

  const cleaned = raw
    .trim()
    .replace(/^R\$\s*/i, "")
    .replace(/\s/g, "");
  if (!cleaned) return null;

  let integerPart: string;
  let fractionPart = "";

  // Grupos de milhar válidos: primeiro grupo de 1–3 dígitos e os
  // demais com exatamente 3 ("1.234.567"). Sem pontos, qualquer
  // sequência de dígitos serve.
  const stripThousands = (rawInteger: string): string | null => {
    if (!rawInteger.includes(".")) return rawInteger;
    const groups = rawInteger.split(".");
    if (!/^\d{1,3}$/.test(groups[0])) return null;
    if (!groups.slice(1).every((g) => /^\d{3}$/.test(g))) return null;
    return groups.join("");
  };

  if (cleaned.includes(",")) {
    // pt-BR: vírgula é o separador decimal; pontos são milhares.
    const parts = cleaned.split(",");
    if (parts.length !== 2) return null;
    const stripped = stripThousands(parts[0]);
    if (stripped === null) return null;
    integerPart = stripped;
    fractionPart = parts[1];
  } else if (cleaned.includes(".")) {
    const parts = cleaned.split(".");
    if (parts.length === 2 && parts[1].length <= 2) {
      // Ponto decimal: "1234.56"
      integerPart = parts[0];
      fractionPart = parts[1];
    } else {
      // Pontos de milhar sem decimais: "1.234"
      const stripped = stripThousands(cleaned);
      if (stripped === null) return null;
      integerPart = stripped;
    }
  } else {
    integerPart = cleaned;
  }

  if (!/^\d+$/.test(integerPart)) return null;
  if (fractionPart !== "" && !/^\d{1,2}$/.test(fractionPart)) return null;

  const cents =
    Number.parseInt(integerPart, 10) * 100 +
    (fractionPart ? Number.parseInt(fractionPart.padEnd(2, "0"), 10) : 0);

  return Number.isSafeInteger(cents) ? cents : null;
}

/**
 * Normaliza um valor monetário vindo de um documento ou DTO que pode
 * estar no formato novo (centavos) ou no legado (reais decimais).
 * O campo em centavos, quando presente e válido, é a fonte da
 * verdade; caso contrário converte o legado. Retorna `null` quando
 * nenhum dos dois é utilizável.
 */
export function normalizeMoneyToCents(
  centsValue: unknown,
  legacyReais: unknown
): number | null {
  if (isValidCents(centsValue)) return centsValue;
  if (typeof legacyReais === "number") return reaisToCents(legacyReais);
  return null;
}
