import { MonthlyPayment, Student } from "../../domain/entities";
import { ReminderType } from "../../types/entities";
import { WhatsAppMessage } from "../providers/WhatsAppProvider";
import { formatCents } from "../money/money";
import { formatCivilDateBR } from "../dates/civilDate";
import {
  DEFAULT_LATE_FEE_CONFIG,
  LateFeeConfig,
} from "../finance/financeSettings";

/**
 * Templates de utilidade dos lembretes de mensalidade (Meta WhatsApp
 * Cloud API). Os textos abaixo são exatamente os que devem ser
 * submetidos para aprovação na Meta — o corpo legível da mensagem é
 * montado a partir deles, para o provedor de console mostrar o mesmo
 * texto que o responsável recebe.
 *
 * Variáveis posicionais (na ordem dos parâmetros):
 * - lembrete_vencimento_2dias: {{1}} responsável, {{2}} aluno,
 *   {{3}} valor, {{4}} data de vencimento.
 * - lembrete_vencimento_hoje: {{1}} responsável, {{2}} aluno, {{3}} valor.
 * - lembrete_atraso: {{1}} responsável, {{2}} aluno, {{3}} dias de
 *   atraso, {{4}} valor atual (com multa, quando houver).
 */
export const REMINDER_TEMPLATE_TEXTS: Record<ReminderType, string> = {
  upcoming:
    "Olá, {{1}}! Passando para lembrar que a mensalidade de {{2}}, no valor de {{3}}, vence em 2 dias, no dia {{4}}. Qualquer dúvida, estamos à disposição!",
  dueToday:
    "Olá, {{1}}! Hoje é o vencimento da mensalidade de {{2}}, no valor de {{3}}. Efetuando o pagamento até hoje, o valor com desconto de pontualidade é mantido.",
  overdue:
    "Olá, {{1}}! A mensalidade de {{2}} está atrasada há {{3}} dia(s). O desconto de pontualidade não se aplica mais e o valor atual é de {{4}}. Por favor, regularize o quanto antes.",
};

export interface ReminderTemplateNames {
  upcoming: string;
  dueToday: string;
  overdue: string;
}

export const DEFAULT_REMINDER_TEMPLATE_NAMES: ReminderTemplateNames = {
  upcoming: "lembrete_vencimento_2dias",
  dueToday: "lembrete_vencimento_hoje",
  overdue: "lembrete_atraso",
};

function formatDueDate(payment: MonthlyPayment): string {
  return formatCivilDateBR(payment.dueDate, {
    day: "2-digit",
    month: "long",
  });
}

function reminderParameters(
  type: ReminderType,
  student: Student,
  payment: MonthlyPayment,
  now: Date,
  lateFee: LateFeeConfig = DEFAULT_LATE_FEE_CONFIG
): string[] {
  switch (type) {
    case "upcoming":
      return [
        student.guardianName,
        student.name,
        formatCents(payment.expectedValueCents),
        formatDueDate(payment),
      ];
    case "dueToday":
      return [
        student.guardianName,
        student.name,
        formatCents(payment.expectedValueCents),
      ];
    case "overdue":
      return [
        student.guardianName,
        student.name,
        String(payment.daysLate(now)),
        formatCents(payment.amountDueCents(now, lateFee)),
      ];
  }
}

function renderTemplate(text: string, parameters: string[]): string {
  return text.replace(/\{\{(\d+)\}\}/g, (_, index: string) => {
    return parameters[Number(index) - 1] ?? "";
  });
}

/**
 * Monta a mensagem de lembrete completa: texto legível (renderização
 * do template) + template com parâmetros para provedores que enviam
 * via template aprovado (Meta).
 */
export function buildReminderMessage(
  type: ReminderType,
  student: Student,
  payment: MonthlyPayment,
  templateNames: ReminderTemplateNames = DEFAULT_REMINDER_TEMPLATE_NAMES,
  now: Date = new Date(),
  lateFee: LateFeeConfig = DEFAULT_LATE_FEE_CONFIG
): Omit<WhatsAppMessage, "to"> {
  const parameters = reminderParameters(type, student, payment, now, lateFee);
  return {
    body: renderTemplate(REMINDER_TEMPLATE_TEXTS[type], parameters),
    template: {
      name: templateNames[type],
      languageCode: "pt_BR",
      parameters,
    },
  };
}

export function buildUpcomingReminderMessage(
  student: Student,
  payment: MonthlyPayment
): string {
  return buildReminderMessage("upcoming", student, payment).body;
}

export function buildDueTodayReminderMessage(
  student: Student,
  payment: MonthlyPayment
): string {
  return buildReminderMessage("dueToday", student, payment).body;
}

export function buildOverdueReminderMessage(
  student: Student,
  payment: MonthlyPayment,
  now: Date = new Date(),
  lateFee: LateFeeConfig = DEFAULT_LATE_FEE_CONFIG
): string {
  return buildReminderMessage("overdue", student, payment, undefined, now, lateFee).body;
}
