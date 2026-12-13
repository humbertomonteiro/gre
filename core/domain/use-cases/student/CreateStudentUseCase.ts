import { Student } from "../../entities";
import { StudentRepository, StudentProps } from "../../../types/entities";
import { Result, StudentError, toAppError } from "../../../errors";
import { PRIVACY_POLICY_VERSION } from "../../../application/privacy/privacyPolicy";

export class CreateStudentUseCase {
  constructor(private readonly studentRepository: StudentRepository) {}

  async execute(data: StudentProps): Promise<Result<Student>> {
    // LGPD: aluno novo só é cadastrado com o consentimento de
    // tratamento do responsável registrado na versão vigente da
    // Política de Privacidade (decisão: obrigatório para qualquer
    // aluno novo, não só quando há dados de saúde — mais simples e
    // juridicamente limpo). Alunos antigos sem consentimento não são
    // afetados: aparecem como pendentes até o reconsentimento.
    const consent = data.guardianDataConsent;
    if (!consent?.granted) {
      return Result.failure(
        new StudentError(
          "guardianDataConsent",
          "É necessário o consentimento do responsável para cadastrar o aluno."
        )
      );
    }
    if (consent.policyVersion !== PRIVACY_POLICY_VERSION) {
      return Result.failure(
        new StudentError(
          "guardianDataConsent",
          "O consentimento precisa ser coletado na versão atual da Política de Privacidade."
        )
      );
    }

    const studentOrError = Student.create(data);

    if (!studentOrError.isSuccess || !studentOrError.value) {
      return studentOrError;
    }

    try {
      await this.studentRepository.save(studentOrError.value);
      return Result.success(studentOrError.value);
    } catch (error) {
      return Result.failure(toAppError(error, "Erro ao salvar estudante"));
    }
  }
}
