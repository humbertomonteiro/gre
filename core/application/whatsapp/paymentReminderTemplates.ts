import { MonthlyPayment, Student } from "../../domain/entities";

function currency(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

function formatDueDate(payment: MonthlyPayment): string {
  return new Date(payment.year, payment.month - 1, payment.dueDay).toLocaleDateString(
    "pt-BR",
    { day: "2-digit", month: "long" }
  );
}

export function buildUpcomingReminderMessage(
  student: Student,
  payment: MonthlyPayment
): string {
  return (
    `Olá, ${student.guardianName}! Passando para lembrar que a mensalidade de ` +
    `${student.name} no valor de ${currency(payment.expectedValue)} vence em ` +
    `2 dias, no dia ${formatDueDate(payment)}. Qualquer dúvida, estamos à disposição!`
  );
}

export function buildDueTodayReminderMessage(
  student: Student,
  payment: MonthlyPayment
): string {
  return (
    `Olá, ${student.guardianName}! Hoje é o vencimento da mensalidade de ` +
    `${student.name}, no valor de ${currency(payment.expectedValue)}. ` +
    `Efetuando o pagamento até hoje o valor com desconto de pontualidade é mantido.`
  );
}

export function buildOverdueReminderMessage(
  student: Student,
  payment: MonthlyPayment,
  now: Date = new Date()
): string {
  const daysLate = payment.daysLate(now);
  const amountDue = payment.amountDue(now);
  return (
    `Olá, ${student.guardianName}, a mensalidade de ${student.name} está atrasada ` +
    `há ${daysLate} dia${daysLate === 1 ? "" : "s"}. O desconto de pontualidade não ` +
    `se aplica mais e o valor atual é de ${currency(amountDue)}. Por favor, regularize ` +
    `o quanto antes.`
  );
}
