/**
 * Contato rápido por WhatsApp (link `wa.me`).
 *
 * Independente da API oficial da Meta: abre o WhatsApp do próprio
 * usuário com a conversa do responsável e uma mensagem
 * pré-preenchida. É contato manual iniciado pelo usuário — não é
 * lembrete automático, não exige consentimento de lembretes e
 * nunca é registrado como lembrete enviado.
 */

import { normalizeBrazilianPhone } from "./normalizePhone";
import { formatCents } from "../money/money";
import { competenceLabel } from "../contract/contract";

export interface WhatsAppLink {
  /** URL completa `https://wa.me/<E.164>?text=<mensagem>`. */
  href: string;
  /** Número normalizado (55 + DDD + número, só dígitos). */
  phone: string;
  message: string;
}

/**
 * Monta o link de contato rápido, ou `null` quando o telefone
 * cadastrado não é válido (nesse caso a UI desabilita o botão).
 */
export function buildWhatsAppLink(
  phone: string | null | undefined,
  message: string
): WhatsAppLink | null {
  const normalized = normalizeBrazilianPhone(phone ?? "");
  if (!normalized) return null;
  return {
    href: `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`,
    phone: normalized,
    message,
  };
}

/** Saudação educada e contextual para contato geral com o responsável. */
export function guardianGreetingMessage(input: {
  guardianName: string;
  studentName: string;
  schoolName?: string;
}): string {
  const school = input.schoolName?.trim()
    ? ` Aqui é do ${input.schoolName.trim()}.`
    : "";
  return (
    `Olá, ${firstName(input.guardianName)}!${school} ` +
    `Estou entrando em contato sobre o(a) ${input.studentName}. ` +
    `Podemos conversar?`
  );
}

/** Mensagem de cobrança educada para uma mensalidade em aberto. */
export function overdueWhatsAppMessage(input: {
  guardianName: string;
  studentName: string;
  month: number;
  year: number;
  amountDueCents: number;
  schoolName?: string;
}): string {
  const school = input.schoolName?.trim()
    ? ` Aqui é do ${input.schoolName.trim()}.`
    : "";
  return (
    `Olá, ${firstName(input.guardianName)}!${school} ` +
    `Passando para lembrar da mensalidade de ${competenceLabel(input.month, input.year)} ` +
    `do(a) ${input.studentName}, no valor de ${formatCents(input.amountDueCents)}, ` +
    `que está em aberto. Se já tiver feito o pagamento, por favor desconsidere esta mensagem. ` +
    `Qualquer dúvida, estou à disposição. Obrigado!`
  );
}

function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}
