import { NextResponse } from "next/server";
import { Student } from "@/core/domain/entities";
import { AdminMonthlyPaymentRepository } from "@/core/infra/firebase-admin/repositories/AdminMonthlyPaymentRepository";
import { makeAdminStudentRepository } from "@/core/main/factories/student/admin/makeAdminStudentRepository";
import { makeAdminEnsureMonthlyPaymentRecordsUseCase } from "@/core/main/factories/monthlyPayment/admin/makeAdminEnsureMonthlyPaymentRecordsUseCase";
import { makeAdminRecalculateOverdueStatusUseCase } from "@/core/main/factories/monthlyPayment/admin/makeAdminRecalculateOverdueStatusUseCase";
import { makeAdminSendPaymentRemindersUseCase } from "@/core/main/factories/monthlyPayment/admin/makeAdminSendPaymentRemindersUseCase";
import { parseCivilDate, previousMonth, todayCivil } from "@/core/application/dates/civilDate";

// Requer Node.js (Firebase Admin SDK não roda em Edge runtime).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Robô diário (Vercel Cron): garante o registro de mensalidade do mês
 * corrente para todo aluno, transiciona pendente→atrasado quando vence, e
 * dispara os lembretes ao responsável por WhatsApp e e-mail (2 dias
 * antes, no dia, e diariamente enquanto atrasado; cada canal com seu
 * próprio registro de envio). O e-mail exige endereço cadastrado e
 * consentimento registrado do responsável. A rota exige o header
 * `Authorization: Bearer <CRON_SECRET>` e roda com o Firebase Admin
 * SDK (somente servidor).
 */
export async function GET(request: Request) {
  // Fail-closed: sem CRON_SECRET configurado, a rota nunca executa
  // (sem isso, "Bearer undefined" passaria na comparação).
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const now = new Date();
  // Competência do mês corrente pela data civil em
  // America/Fortaleza (o servidor roda em UTC; sem isso, nas
  // primeiras horas do dia 1º o cron geraria o mês errado).
  const today = parseCivilDate(todayCivil(now))!;
  const month = today.month;
  const year = today.year;

  const studentRepo = makeAdminStudentRepository();
  const paymentRepo = new AdminMonthlyPaymentRepository();
  const ensureUseCase = makeAdminEnsureMonthlyPaymentRecordsUseCase();
  const recalculateUseCase = makeAdminRecalculateOverdueStatusUseCase();
  const sendRemindersUseCase = makeAdminSendPaymentRemindersUseCase();

  const allStudents = await studentRepo.findAll();
  const studentsByUser = new Map<string, Student[]>();
  for (const student of allStudents) {
    const list = studentsByUser.get(student.userId) ?? [];
    list.push(student);
    studentsByUser.set(student.userId, list);
  }

  let usersProcessed = 0;
  let remindersSent = 0;
  let emailRemindersSent = 0;
  let remindersSkipped = 0;
  // Motivos agregados por canal ("whatsapp:sem-consentimento" etc.)
  // e detalhe legível de cada lembrete pulado.
  const skipReasons: Record<string, number> = {};
  const skippedDetails: string[] = [];
  const errors: string[] = [];

  for (const [userId, students] of studentsByUser) {
    try {
      const studentsById = new Map(students.map((s) => [s.id, s]));

      // Garante os registros do mês corrente e do anterior (se o
      // robô ficar um mês fora do ar, o mês perdido não fica sem
      // registros). Alunos só ganham registro a partir do mês de
      // início — nunca retroativo.
      const prev = previousMonth(year, month);
      await ensureUseCase.execute(userId, students, prev.month, prev.year);
      await ensureUseCase.execute(userId, students, month, year);

      // Recalcula o atraso sobre TODOS os registros do dono (não
      // só os do mês corrente): pendentes vencidos de meses
      // anteriores também transicionam, sempre respeitando o mês
      // de início e o período do contrato de cada aluno.
      const allPayments = await paymentRepo.findAllByUser(userId);
      await recalculateUseCase.execute(allPayments, now, studentsById);

      const refreshed = await paymentRepo.findAllByUser(userId);
      const paymentsForReminders = refreshed.filter(
        (p) =>
          (p.month === month && p.year === year) || p.isOverdueAt(now)
      );

      const sendResult = await sendRemindersUseCase.execute(
        paymentsForReminders,
        studentsById,
        now
      );

      if (!sendResult.isSuccess) {
        throw new Error(sendResult.error?.message ?? "Erro ao enviar lembretes");
      }

      remindersSent += sendResult.value?.sent ?? 0;
      emailRemindersSent += sendResult.value?.emailSent ?? 0;
      for (const skip of sendResult.value?.skipped ?? []) {
        remindersSkipped++;
        const key = `${skip.channel}:${skip.reason}`;
        skipReasons[key] = (skipReasons[key] ?? 0) + 1;
        skippedDetails.push(
          `${skip.channel} payment=${skip.paymentId} student=${skip.studentId}: ${skip.reason}`
        );
      }
      usersProcessed++;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      errors.push(`userId=${userId}: ${msg}`);
    }
  }

  return NextResponse.json({
    ok: true,
    usersProcessed,
    remindersSent,
    emailRemindersSent,
    remindersSkipped,
    skipReasons,
    skippedDetails,
    errors,
  });
}
