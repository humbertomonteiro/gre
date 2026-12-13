import { MonthlyPayment, Student } from "../../domain/entities";
import { formatCents } from "../money/money";
import { formatCivilDateBR } from "../dates/civilDate";
import {
  DEFAULT_LATE_FEE_CONFIG,
  LateFeeConfig,
} from "../finance/financeSettings";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

function formatDueDate(payment: MonthlyPayment): string {
  return formatCivilDateBR(payment.dueDate, {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

/** Escapa texto interpolado no HTML (nomes vêm do cadastro). */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const SCHOOL_NAME = "GRE — Gerenciador de Reforço Escolar";

const OPT_OUT_TEXT =
  "Se não quiser mais receber estes avisos por e-mail, responda a esta " +
  "mensagem pedindo a remoção do seu e-mail da lista de avisos.";

function layout(title: string, paragraphsHtml: string[]): string {
  const body = paragraphsHtml
    .map(
      (p) =>
        `<p style="margin:0 0 16px 0;font-size:16px;line-height:1.6;color:#1e293b;">${p}</p>`
    )
    .join("\n");
  return `<!DOCTYPE html>
<html lang="pt-BR">
<body style="margin:0;padding:0;background-color:#f1f5f9;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:16px;border:1px solid #e2e8f0;">
          <tr>
            <td style="padding:28px 28px 8px 28px;">
              <p style="margin:0 0 4px 0;font-size:13px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:#2563eb;">${SCHOOL_NAME}</p>
              <h1 style="margin:0 0 20px 0;font-size:22px;line-height:1.3;color:#0f172a;">${escapeHtml(title)}</h1>
              ${body}
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px 24px 28px;border-top:1px solid #e2e8f0;">
              <p style="margin:0;font-size:13px;line-height:1.5;color:#64748b;">${SCHOOL_NAME}<br/>${OPT_OUT_TEXT}</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function textLayout(paragraphs: string[]): string {
  return `${paragraphs.join("\n\n")}\n\n—\n${SCHOOL_NAME}\n${OPT_OUT_TEXT}`;
}

export function buildUpcomingReminderEmail(
  student: Student,
  payment: MonthlyPayment
): RenderedEmail {
  const subject = `Lembrete: mensalidade de ${student.name} vence em 2 dias`;
  const value = formatCents(payment.expectedValueCents);
  const dueDate = formatDueDate(payment);
  const paragraphs = [
    `Olá, ${student.guardianName}!`,
    `Passando para lembrar que a mensalidade de ${student.name}, no valor de ${value}, vence em 2 dias, no dia ${dueDate}.`,
    "Efetuando o pagamento até o vencimento, o valor com desconto de pontualidade é mantido.",
    "Qualquer dúvida, estamos à disposição!",
  ];
  return {
    subject,
    html: layout("Mensalidade vence em 2 dias", [
      `Olá, <strong>${escapeHtml(student.guardianName)}</strong>!`,
      `Passando para lembrar que a mensalidade de <strong>${escapeHtml(student.name)}</strong>, no valor de <strong>${value}</strong>, vence em 2 dias, no dia <strong>${dueDate}</strong>.`,
      "Efetuando o pagamento até o vencimento, o valor com desconto de pontualidade é mantido.",
      "Qualquer dúvida, estamos à disposição!",
    ]),
    text: textLayout(paragraphs),
  };
}

export function buildDueTodayReminderEmail(
  student: Student,
  payment: MonthlyPayment
): RenderedEmail {
  const subject = `Hoje é o vencimento da mensalidade de ${student.name}`;
  const value = formatCents(payment.expectedValueCents);
  const paragraphs = [
    `Olá, ${student.guardianName}!`,
    `Hoje é o vencimento da mensalidade de ${student.name}, no valor de ${value}.`,
    "Efetuando o pagamento até hoje, o valor com desconto de pontualidade é mantido.",
    "Qualquer dúvida, estamos à disposição!",
  ];
  return {
    subject,
    html: layout("Vencimento hoje", [
      `Olá, <strong>${escapeHtml(student.guardianName)}</strong>!`,
      `Hoje é o vencimento da mensalidade de <strong>${escapeHtml(student.name)}</strong>, no valor de <strong>${value}</strong>.`,
      "Efetuando o pagamento até hoje, o valor com desconto de pontualidade é mantido.",
      "Qualquer dúvida, estamos à disposição!",
    ]),
    text: textLayout(paragraphs),
  };
}

export function buildOverdueReminderEmail(
  student: Student,
  payment: MonthlyPayment,
  now: Date = new Date(),
  lateFee: LateFeeConfig = DEFAULT_LATE_FEE_CONFIG
): RenderedEmail {
  const subject = `Mensalidade de ${student.name} em atraso`;
  const daysLate = payment.daysLate(now);
  const amountDue = formatCents(payment.amountDueCents(now, lateFee));
  const expected = formatCents(payment.expectedValueCents);
  const dueDate = formatDueDate(payment);
  const paragraphs = [
    `Olá, ${student.guardianName}!`,
    `A mensalidade de ${student.name} está atrasada há ${daysLate} dia${daysLate === 1 ? "" : "s"} (vencimento em ${dueDate}).`,
    `O desconto de pontualidade não se aplica mais: o valor original de ${expected} foi atualizado para ${amountDue}, já com a multa por atraso.`,
    "Por favor, regularize o quanto antes. Se o pagamento já foi feito, desconsidere este aviso.",
  ];
  return {
    subject,
    html: layout("Mensalidade em atraso", [
      `Olá, <strong>${escapeHtml(student.guardianName)}</strong>!`,
      `A mensalidade de <strong>${escapeHtml(student.name)}</strong> está atrasada há <strong>${daysLate} dia${daysLate === 1 ? "" : "s"}</strong> (vencimento em ${dueDate}).`,
      `O desconto de pontualidade não se aplica mais: o valor original de ${expected} foi atualizado para <strong>${amountDue}</strong>, já com a multa por atraso.`,
      "Por favor, regularize o quanto antes. Se o pagamento já foi feito, desconsidere este aviso.",
    ]),
    text: textLayout(paragraphs),
  };
}

/**
 * Template genérico de aviso importante ao responsável (reuniões,
 * mudanças de horário, comunicados). O assunto e o corpo são livres;
 * cada linha do corpo vira um parágrafo.
 */
export function buildGuardianNoticeEmail(
  student: Student,
  notice: { subject: string; body: string }
): RenderedEmail {
  const subject = notice.subject.trim();
  const lines = notice.body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const paragraphs = [`Olá, ${student.guardianName}!`, ...lines];
  return {
    subject,
    html: layout(subject, [
      `Olá, <strong>${escapeHtml(student.guardianName)}</strong>!`,
      ...lines.map((l) => escapeHtml(l)),
    ]),
    text: textLayout(paragraphs),
  };
}
