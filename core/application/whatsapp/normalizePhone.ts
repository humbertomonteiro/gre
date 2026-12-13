/**
 * Normaliza um telefone brasileiro para o formato esperado pela Meta
 * Cloud API: código do país (55) + DDD + número, somente dígitos
 * (ex.: "5511999999999"). Retorna null quando o número não tem um
 * formato válido — nesse caso o lembrete não é enviado.
 *
 * Aceita as formas comuns de cadastro: com ou sem +55, com máscara
 * "(11) 99999-9999", com zero de tronco "011999999999".
 */
export function normalizeBrazilianPhone(raw: string): string | null {
  if (!raw) return null;

  let digits = raw.replace(/\D/g, "");

  // Zero de tronco nacional (ex.: 011 99999-9999).
  digits = digits.replace(/^0+/, "");

  // Sem código do país: DDD (2) + número (8 ou 9).
  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }

  if (!digits.startsWith("55")) return null;
  if (digits.length !== 12 && digits.length !== 13) return null;

  const ddd = digits.slice(2, 4);
  const subscriber = digits.slice(4);

  // DDD válido: 11–99, primeiro dígito diferente de zero.
  if (!/^[1-9]\d$/.test(ddd)) return null;

  if (subscriber.length === 9) {
    // Celular: 9 dígitos começando com 9.
    if (!subscriber.startsWith("9")) return null;
  } else if (subscriber.length === 8) {
    // Fixo: 8 dígitos começando com 2–5.
    if (!/^[2-5]/.test(subscriber)) return null;
  } else {
    return null;
  }

  return digits;
}
