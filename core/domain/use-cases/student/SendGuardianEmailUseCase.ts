import { Student } from "../../entities";
import { Result, AppError } from "../../../errors";
import { StudentRepository } from "../../../types/entities";
import { EmailProvider } from "../../../application/providers/EmailProvider";
import { buildGuardianNoticeEmail } from "../../../application/email/paymentReminderEmailTemplates";

export interface SendGuardianEmailInput {
  studentId: string;
  /** UID do professor autenticado — o aluno precisa pertencer a ele. */
  ownerId: string;
  subject: string;
  body: string;
}

export interface SendGuardianEmailOutput {
  sent: boolean;
  /** Id da mensagem no provedor, quando disponível. */
  messageId?: string;
}

/**
 * Envia um aviso avulso por e-mail ao responsável de um aluno.
 * Regras: o aluno precisa ser do professor autenticado, ter e-mail do
 * responsável cadastrado e consentimento de e-mail registrado (LGPD).
 * Aluno inexistente ou de outro dono responde 404 (não vaza existência).
 */
export class SendGuardianEmailUseCase {
  constructor(
    private readonly studentRepository: StudentRepository,
    private readonly emailProvider: EmailProvider
  ) {}

  async execute(
    input: SendGuardianEmailInput
  ): Promise<Result<SendGuardianEmailOutput>> {
    try {
      const subject = input.subject?.trim();
      const body = input.body?.trim();
      if (!subject) {
        return Result.failure(new AppError("O assunto é obrigatório.", 400));
      }
      if (!body) {
        return Result.failure(new AppError("O corpo do aviso é obrigatório.", 400));
      }

      const student = await this.studentRepository.findById(input.studentId);
      if (!student || student.userId !== input.ownerId) {
        return Result.failure(new AppError("Estudante não encontrado.", 404));
      }

      if (!student.guardianEmail || !Student.isValidEmail(student.guardianEmail)) {
        return Result.failure(
          new AppError("Este aluno não tem e-mail do responsável cadastrado.", 422)
        );
      }
      if (!student.guardianEmailConsent?.granted) {
        return Result.failure(
          new AppError(
            "O responsável ainda não autorizou receber avisos por e-mail.",
            422
          )
        );
      }

      const email = buildGuardianNoticeEmail(student, { subject, body });
      const result = await this.emailProvider.sendEmail({
        to: student.guardianEmail,
        subject: email.subject,
        html: email.html,
        text: email.text,
      });

      if (!result.success) {
        return Result.failure(
          new AppError(
            `Não foi possível enviar o e-mail: ${result.error ?? "erro desconhecido"}`,
            502
          )
        );
      }

      return Result.success({ sent: true, messageId: result.id });
    } catch (e: unknown) {
      // Preserva erros já tipados (ex.: 404 do repositório admin).
      if (e instanceof AppError) return Result.failure(e);
      const msg =
        e instanceof Error ? e.message : "Erro ao enviar aviso por e-mail";
      return Result.failure(new AppError(msg, 500));
    }
  }
}
