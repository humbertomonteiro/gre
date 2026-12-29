import {
  Grade,
  GRADES,
  StudentProps,
  UpdateStudentDTO,
} from "../../types/entities";
import { AppError, Result, StudentError } from "../../errors";
import {
  dataConsentStatus,
  isDataConsentPending,
  PRIVACY_POLICY_VERSION,
  type DataConsentStatus,
} from "../../application/privacy/privacyPolicy";
import {
  centsToReais,
  isValidCents,
  normalizeMoneyToCents,
} from "../../application/money/money";
import {
  CivilDate,
  compareCivilDates,
  dueDateForStudentMonth,
  isCivilDate,
  isMonthBeforeStart,
  toCivilDate,
  todayCivil,
} from "../../application/dates/civilDate";
import {
  ContractInfo,
  InstallmentInfo,
  RenewSemesterInput,
  dueDateForInstallment,
  installmentInfoFor,
  isContractDuration,
  isMonthInContract,
  normalizeContractFields,
  periodForCompetence,
  contractPeriods,
  renewContractFields,
  terminateContractFields,
  contractInfoOf,
  ContractDurationMonths,
} from "../../application/contract/contract";
import { PaymentHistory } from "../../types/entities";
import {
  PricingSettings,
  normalizePricingPlan,
} from "../../application/pricing/pricing";
import {
  PromotionalDiscount,
  normalizePromoDiscount,
  normalizePromoDiscounts,
} from "../../application/pricing/promotionalDiscounts";
import {
  TerminationFeeSnapshot,
  normalizeTerminationFee,
} from "../../application/finance/cancellationFee";

export class Student {
  private constructor(private readonly props: StudentProps) {}

  public static create(props: StudentProps): Result<Student> {
    try {
      // Duração de contrato explicitamente inválida é erro de
      // entrada (a normalização tolerante é para documentos
      // antigos sem os campos, não para valores errados).
      if (
        props.contractDurationMonths !== undefined &&
        !isContractDuration(props.contractDurationMonths)
      ) {
        return Result.failure<Student>(
          new StudentError(
            "contractDurationMonths",
            "A duração do contrato deve ser de 1 a 24 meses ou indefinida."
          )
        );
      }

      Student.assertPromoDiscountsValid(props.promotionalDiscounts);

      const now = new Date();

      const validatedProps: StudentProps = {
        ...Student.normalizeMoneyAndDates(props),
        guardianEmail: Student.normalizeGuardianEmail(props.guardianEmail),
        createdAt: props.createdAt ?? now,
        updatedAt: props.updatedAt ?? now,
      };

      const student = new Student(validatedProps);
      const validation = student.validate();

      if (!validation.isSuccess) {
        return Result.failure<Student>(
          validation.error ??
            new AppError("Erro de validação desconhecido", 400)
        );
      }

      return Result.success(student);
    } catch (error) {
      if (error instanceof StudentError) {
        return Result.failure<Student>(error);
      }

      return Result.failure<Student>(
        error instanceof AppError
          ? error
          : new AppError(
              error instanceof Error ? error.message : String(error),
              500
            )
      );
    }
  }

  public update(updates: UpdateStudentDTO): Result<Student> {
    try {
      if (
        updates.contractDurationMonths !== undefined &&
        !isContractDuration(updates.contractDurationMonths)
      ) {
        return Result.failure<Student>(
          new StudentError(
            "contractDurationMonths",
            "A duração do contrato deve ser de 1 a 24 meses ou indefinida."
          )
        );
      }

      Student.assertPromoDiscountsValid(updates.promotionalDiscounts);

      const updatedProps: StudentProps = Student.normalizeMoneyAndDates({
        ...this.props,
        ...updates,
        // Centavos são a fonte da verdade: o campo novo vence; o
        // legado só é usado quando é ele que está sendo atualizado.
        monthlyPaymentCents:
          updates.monthlyPaymentCents !== undefined
            ? updates.monthlyPaymentCents
            : updates.monthlyPayment !== undefined
              ? (normalizeMoneyToCents(undefined, updates.monthlyPayment) ??
                Number.NaN)
              : this.props.monthlyPaymentCents,
        monthlyPayment: undefined,
        guardianEmail: Student.normalizeGuardianEmail(
          updates.guardianEmail !== undefined
            ? updates.guardianEmail
            : this.props.guardianEmail
        ),
        // Identidade e dono nunca mudam numa atualização.
        id: this.props.id,
        userId: this.props.userId,
        updatedAt: new Date(),
      });

      // LGPD: revogar o consentimento de tratamento apaga os dados
      // sensíveis de saúde na mesma atualização (o cadastro básico e
      // o financeiro permanecem, por execução de contrato).
      const revoking =
        updates.guardianDataConsent !== undefined &&
        updates.guardianDataConsent !== null &&
        updates.guardianDataConsent.granted === false &&
        this.props.guardianDataConsent?.granted === true;
      if (revoking) {
        updatedProps.healthProfile = null;
        updatedProps.cognitiveDifficulty = null;
        updatedProps.schoolDifficulty = null;
      }

      // Dados de saúde só podem ser gravados/alterados com
      // consentimento vigente. Edições que não tocam nos campos de
      // saúde de alunos antigos (sem consentimento registrado) não
      // são bloqueadas — eles aparecem como pendentes na interface.
      const touchesHealth =
        updates.healthProfile !== undefined ||
        updates.cognitiveDifficulty !== undefined ||
        updates.schoolDifficulty !== undefined;
      if (
        touchesHealth &&
        Student.hasHealthData(updatedProps) &&
        updatedProps.guardianDataConsent?.granted !== true
      ) {
        return Result.failure<Student>(
          new StudentError(
            "guardianDataConsent",
            "Dados de saúde só podem ser registrados com o consentimento do responsável."
          )
        );
      }

      const updatedStudent = new Student(updatedProps);
      const validation = updatedStudent.validate();

      if (!validation.isSuccess) {
        return Result.failure<Student>(
          validation.error ??
            new AppError("Erro de validação desconhecido", 400)
        );
      }

      return Result.success(updatedStudent);
    } catch (error) {
      if (error instanceof StudentError) {
        return Result.failure<Student>(error);
      }

      return Result.failure<Student>(
        error instanceof AppError
          ? error
          : new AppError(
              error instanceof Error ? error.message : String(error),
              500
            )
      );
    }
  }

  /**
   * Normaliza dinheiro e datas de um documento/DTO (novo ou legado):
   * mensalidade em centavos inteiros como fonte da verdade (com o
   * campo legado em reais sincronizado para a escrita dupla da
   * transição) e datas de nascimento/início como datas civis.
   */
  public static normalizeMoneyAndDates(props: StudentProps): StudentProps {
    const monthlyPaymentCents =
      normalizeMoneyToCents(props.monthlyPaymentCents, props.monthlyPayment) ??
      Number.NaN;

    const birthDate = toCivilDate(props.birthDate) ?? props.birthDate;
    const supportStartDate =
      toCivilDate(props.supportStartDate) ?? props.supportStartDate;

    const paymentHistory = props.paymentHistory?.map(
      (entry): PaymentHistory => {
        const valueCents =
          normalizeMoneyToCents(entry.valueCents, entry.value) ?? Number.NaN;
        return {
          ...entry,
          date: toCivilDate(entry.date) ?? entry.date,
          valueCents,
          value: isValidCents(valueCents)
            ? centsToReais(valueCents)
            : entry.value,
        };
      }
    );

    const normalized: StudentProps = {
      ...props,
      birthDate,
      supportStartDate,
      monthlyPaymentCents,
      monthlyPayment: isValidCents(monthlyPaymentCents)
        ? centsToReais(monthlyPaymentCents)
        : props.monthlyPayment,
      paymentHistory,
      // Contrato: padrões de alunos antigos (indefinido desde o
      // início do atendimento), término e status recalculados.
      ...(isCivilDate(supportStartDate)
        ? normalizeContractFields(props, supportStartDate)
        : {}),
    };

    // Plano de preços: snapshot válido ou ausência (alunos antigos).
    normalized.pricingPlan = normalizePricingPlan(props.pricingPlan);
    // Descontos promocionais: só os válidos (descrição obrigatória).
    normalized.promotionalDiscounts = normalizePromoDiscounts(
      props.promotionalDiscounts
    );
    normalized.educationLevel =
      typeof props.educationLevel === "string" && props.educationLevel.trim()
        ? props.educationLevel.trim().slice(0, 80)
        : null;
    normalized.contractGuardians = Student.normalizeContractGuardians(
      props.contractGuardians
    );

    // Sem chaves `undefined`: o Firestore (Admin SDK) rejeita a escrita.
    for (const key of Object.keys(normalized) as Array<keyof StudentProps>) {
      if (normalized[key] === undefined) delete normalized[key];
    }
    return normalized;
  }

  private validate(): Result<void> {
    try {
      this.validateName(this.props.name);
      this.validateMonthlyPayment(this.props.monthlyPaymentCents);
      // this.validateAge(this.props.age);
      this.validatePaymentDay(this.props.paymentDay);
      this.validateGrade(this.props.grade);
      this.validatePhone(this.props.phone);
      this.validateDates();
      this.validateHealthProfile();
      this.validateGuardian();
      this.validateContractGuardians();
      this.validateGuardianEmail();
      this.validateGuardianEmailConsent();
      this.validateWhatsappConsent();
      this.validateDataConsent();
      this.validateSchool();
      this.validateAddress();
      this.validateCognitiveDifficulty();
      this.validateContract();
      this.validatePricingPlan();
      this.validatePromoDiscounts();
      this.validateUserId();

      return Result.success<void>(undefined);
    } catch (error) {
      if (error instanceof StudentError) {
        return Result.failure<void>(error);
      }

      return Result.failure<void>(
        error instanceof AppError
          ? error
          : new AppError(
              error instanceof Error ? error.message : String(error),
              400
            )
      );
    }
  }

  private validateName(name: string): void {
    if (!name?.trim()) {
      throw new StudentError("name", "O nome do estudante é obrigatório.");
    }

    if (name.trim().length < 2) {
      throw new StudentError(
        "name",
        "O nome do estudante deve ter pelo menos 2 caracteres."
      );
    }
  }

  private validateMonthlyPayment(valueCents: number): void {
    if (!isValidCents(valueCents) || valueCents <= 0)
      throw new StudentError(
        "monthlyPayment",
        "A mensalidade deve ser maior que zero."
      );
  }

  private validateAge(age: number): void {
    if (age < 0 || age > 120)
      throw new StudentError("age", "A idade deve estar entre 0 e 120 anos.");
  }

  private validatePaymentDay(day: number): void {
    if (day < 1 || day > 31)
      throw new StudentError(
        "paymentDay",
        "O dia de pagamento deve estar entre 1 e 31."
      );
  }

  private validateGrade(grade: string): void {
    if (!GRADES.includes(grade as Grade))
      throw new StudentError("grade", "A série/ano fornecida é inválida.");
  }

  private validatePhone(phone?: string): void {
    if (!phone?.trim()) return;

    const phoneRegex = /^[\d\s\-\(\)\+]+$/;
    if (!phoneRegex.test(phone))
      throw new StudentError(
        "phone",
        "O telefone contém caracteres inválidos."
      );

    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10)
      throw new StudentError(
        "phone",
        "O telefone deve ter pelo menos 10 dígitos."
      );
  }

  private validateDates(): void {
    const { supportStartDate, birthDate } = this.props;
    const today = todayCivil();

    if (!isCivilDate(supportStartDate))
      throw new StudentError(
        "supportStartDate",
        "A data de início do suporte é inválida."
      );
    // Início futuro é permitido: é a pré-matrícula (alunos do
    // próximo ano cadastrados com antecedência). Antes do mês de
    // início não existe mensalidade, atraso nem lembrete — os
    // limites do financeiro e do contrato cuidam disso.
    if (compareCivilDates(supportStartDate, "2000-01-01") < 0)
      throw new StudentError(
        "dates",
        "A data de início do suporte não pode ser anterior a 2000."
      );

    if (!isCivilDate(birthDate))
      throw new StudentError("birthDate", "A data de nascimento é inválida.");
    if (compareCivilDates(birthDate, today) > 0)
      throw new StudentError(
        "dates",
        "A data de nascimento não pode ser futura."
      );
    if (compareCivilDates(birthDate, "1900-01-01") < 0)
      throw new StudentError(
        "dates",
        "A data de nascimento não pode ser anterior a 1900."
      );
  }

  private validateHealthProfile(): void {
    const { healthProfile } = this.props;
    if (!healthProfile) return;

    if (typeof healthProfile !== "object" || healthProfile === null)
      throw new StudentError(
        "healthProfile",
        "O perfil de saúde deve ser um objeto válido."
      );

    const { allergies, medications } = healthProfile;

    if (!Array.isArray(allergies))
      throw new StudentError(
        "healthProfile",
        "As alergias devem ser um array."
      );

    if (!Array.isArray(medications))
      throw new StudentError(
        "healthProfile",
        "Os medicamentos devem ser um array."
      );

    [...allergies, ...medications].forEach((item, i) => {
      if (typeof item !== "string" || !item.trim()) {
        throw new StudentError(
          "healthProfile",
          `Item inválido no perfil de saúde (posição ${i}).`
        );
      }
    });
  }

  private validateGuardian(): void {
    const { guardianName } = this.props;
    if (!guardianName?.trim())
      throw new StudentError(
        "guardianName",
        "O nome do responsável é obrigatório."
      );
    if (guardianName.trim().length < 2)
      throw new StudentError(
        "guardianName",
        "O nome do responsável deve ter pelo menos 2 caracteres."
      );
  }

  private static normalizeContractGuardians(
    input: StudentProps["contractGuardians"]
  ): StudentProps["contractGuardians"] {
    if (!input || typeof input !== "object") return null;
    const one = (value: unknown) => {
      if (!value || typeof value !== "object") return null;
      const data = value as Record<string, unknown>;
      const name = typeof data.name === "string" ? data.name.trim().slice(0, 160) : "";
      const phone = typeof data.phone === "string" ? data.phone.trim().slice(0, 30) : "";
      return name || phone ? { name, phone } : null;
    };
    const mother = one(input.mother);
    const father = one(input.father);
    return mother || father ? { mother, father } : null;
  }

  private validateContractGuardians(): void {
    const guardians = this.props.contractGuardians;
    if (!guardians) return;
    for (const [role, label] of [["mother", "mãe"], ["father", "pai"]] as const) {
      const guardian = guardians[role];
      if (!guardian) continue;
      if (guardian.name.trim().length < 2)
        throw new StudentError(
          "contractGuardians",
          `Informe o nome completo d${label === "mãe" ? "a" : "o"} ${label} para assinatura.`
        );
      const digits = guardian.phone.replace(/\D/g, "");
      if (digits.length < 10 || digits.length > 13)
        throw new StudentError(
          "contractGuardians",
          `Informe um WhatsApp válido d${label === "mãe" ? "a" : "o"} ${label}.`
        );
    }
  }

  /** E-mail do responsável é opcional; quando informado, o formato é validado. */
  private validateGuardianEmail(): void {
    const { guardianEmail } = this.props;
    if (!guardianEmail?.trim()) return;

    if (!Student.isValidEmail(guardianEmail))
      throw new StudentError(
        "guardianEmail",
        "O e-mail do responsável é inválido."
      );
  }

  private validateGuardianEmailConsent(): void {
    const { guardianEmailConsent } = this.props;
    if (!guardianEmailConsent) return;

    if (typeof guardianEmailConsent.granted !== "boolean")
      throw new StudentError(
        "guardianEmailConsent",
        "O consentimento de e-mail deve indicar se foi concedido."
      );

    const { at } = guardianEmailConsent;
    if (at !== undefined && !(at instanceof Date) && Number.isNaN(Date.parse(String(at))))
      throw new StudentError(
        "guardianEmailConsent",
        "A data do consentimento de e-mail é inválida."
      );
  }

  /** Validação de formato de e-mail (suficiente para cadastro; a entrega é confirmada no envio). */
  public static isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  }

  private static normalizeGuardianEmail(
    email?: string | null
  ): string | null {
    if (!email?.trim()) return null;
    return email.trim().toLowerCase();
  }

  /**
   * O responsável pode receber avisos/cobranças por e-mail? Exige
   * e-mail válido cadastrado E consentimento registrado (LGPD).
   */
  public canReceiveGuardianEmail(): boolean {
    return Boolean(
      this.props.guardianEmail &&
        Student.isValidEmail(this.props.guardianEmail) &&
        this.props.guardianEmailConsent?.granted
    );
  }

  /** LGPD: o responsável autorizou receber e-mails? (sem exigir e-mail cadastrado) */
  public hasEmailConsent(): boolean {
    return this.props.guardianEmailConsent?.granted === true;
  }

  private validateWhatsappConsent(): void {
    const { guardianWhatsappConsent } = this.props;
    if (guardianWhatsappConsent == null) return;

    if (typeof guardianWhatsappConsent !== "object")
      throw new StudentError(
        "guardianWhatsappConsent",
        "O consentimento de WhatsApp deve ser um objeto válido."
      );

    if (typeof guardianWhatsappConsent.granted !== "boolean")
      throw new StudentError(
        "guardianWhatsappConsent",
        "O consentimento de WhatsApp deve indicar se foi concedido."
      );

    if (
      guardianWhatsappConsent.at !== undefined &&
      Number.isNaN(Date.parse(guardianWhatsappConsent.at))
    )
      throw new StudentError(
        "guardianWhatsappConsent",
        "A data do consentimento de WhatsApp é inválida."
      );
  }

  /** LGPD: valida o formato do consentimento de tratamento (a exigência de consentimento no cadastro é do caso de uso). */
  private validateDataConsent(): void {
    const { guardianDataConsent } = this.props;
    if (guardianDataConsent == null) return;

    if (typeof guardianDataConsent !== "object")
      throw new StudentError(
        "guardianDataConsent",
        "O consentimento de tratamento deve ser um objeto válido."
      );

    if (typeof guardianDataConsent.granted !== "boolean")
      throw new StudentError(
        "guardianDataConsent",
        "O consentimento de tratamento deve indicar se foi concedido."
      );

    if (
      guardianDataConsent.at !== undefined &&
      Number.isNaN(Date.parse(guardianDataConsent.at))
    )
      throw new StudentError(
        "guardianDataConsent",
        "A data do consentimento de tratamento é inválida."
      );

    if (
      guardianDataConsent.policyVersion !== undefined &&
      typeof guardianDataConsent.policyVersion !== "string"
    )
      throw new StudentError(
        "guardianDataConsent",
        "A versão da política do consentimento é inválida."
      );
  }

  /** Há dados sensíveis de saúde preenchidos? (perfil de saúde, dificuldade cognitiva/escolar) */
  public static hasHealthData(
    props: Pick<
      StudentProps,
      "healthProfile" | "cognitiveDifficulty" | "schoolDifficulty"
    >
  ): boolean {
    const profile = props.healthProfile;
    const hasProfile =
      !!profile &&
      (profile.allergies.length > 0 || profile.medications.length > 0);
    const hasCognitive = !!props.cognitiveDifficulty?.trim();
    const hasSchool = (props.schoolDifficulty?.length ?? 0) > 0;
    return hasProfile || hasCognitive || hasSchool;
  }

  public hasHealthData(): boolean {
    return Student.hasHealthData(this.props);
  }

  /** LGPD: estado do consentimento de tratamento na versão vigente da política. */
  public dataConsentStatus(): DataConsentStatus {
    return dataConsentStatus(this.props.guardianDataConsent);
  }

  /** LGPD: consentimento ausente ou de versão antiga da política (reconsentimento pendente). */
  public isDataConsentPending(): boolean {
    return isDataConsentPending(this.props.guardianDataConsent);
  }

  /**
   * LGPD: revoga o consentimento de tratamento e apaga os dados
   * sensíveis de saúde (alergias, medicamentos, dificuldades). O
   * cadastro básico e o financeiro permanecem (execução de contrato).
   */
  public revokeDataConsent(source: string): Result<Student> {
    return this.update({
      guardianDataConsent: {
        granted: false,
        at: new Date().toISOString(),
        source,
        policyVersion: PRIVACY_POLICY_VERSION,
      },
    });
  }

  private validateSchool(): void {
    const { schoolName } = this.props;
    if (!schoolName?.trim())
      throw new StudentError("schoolName", "O nome da escola é obrigatório.");
    if (schoolName.trim().length < 2)
      throw new StudentError(
        "schoolName",
        "O nome da escola deve ter pelo menos 2 caracteres."
      );
  }

  private validateAddress(): void {
    const { address } = this.props;
    if (address && address.trim().length < 10)
      throw new StudentError(
        "address",
        "O endereço deve ter pelo menos 10 caracteres."
      );
  }

  private validateCognitiveDifficulty(): void {
    const { cognitiveDifficulty } = this.props;
    if (cognitiveDifficulty && cognitiveDifficulty.trim().length < 5)
      throw new StudentError(
        "cognitiveDifficulty",
        "A descrição da dificuldade cognitiva deve ter pelo menos 5 caracteres."
      );
  }

  private validateContract(): void {
    const {
      contractDurationMonths,
      contractStartDate,
      contractEndDate,
      contractTerminatedAt,
      contractRenewals,
    } = this.props;

    if (
      contractDurationMonths !== undefined &&
      !isContractDuration(contractDurationMonths)
    )
      throw new StudentError(
        "contractDurationMonths",
        "A duração do contrato deve ser de 1 a 24 meses ou indefinida."
      );

    if (contractStartDate !== undefined && !isCivilDate(contractStartDate))
      throw new StudentError(
        "contractStartDate",
        "A data de início do contrato é inválida."
      );

    if (
      contractEndDate !== undefined &&
      contractEndDate !== null &&
      !isCivilDate(contractEndDate)
    )
      throw new StudentError(
        "contractEndDate",
        "A data de término do contrato é inválida."
      );

    if (
      contractTerminatedAt !== undefined &&
      contractTerminatedAt !== null &&
      !isCivilDate(contractTerminatedAt)
    )
      throw new StudentError(
        "contractTerminatedAt",
        "A data de rescisão do contrato é inválida."
      );

    if (
      isCivilDate(contractStartDate) &&
      contractEndDate &&
      compareCivilDates(contractEndDate, contractStartDate) < 0
    )
      throw new StudentError(
        "contractEndDate",
        "O término do contrato não pode ser anterior ao início."
      );

    if (contractRenewals !== undefined && !Array.isArray(contractRenewals))
      throw new StudentError(
        "contractRenewals",
        "O histórico de renovações do contrato é inválido."
      );

    const { contractTerminationFee } = this.props;
    if (
      contractTerminationFee !== undefined &&
      contractTerminationFee !== null &&
      normalizeTerminationFee(contractTerminationFee) === null
    )
      throw new StudentError(
        "contractTerminationFee",
        "O demonstrativo da taxa de cancelamento é inválido."
      );

    // Modo parcelas: semestre letivo e nº de parcelas coerentes.
    if (this.props.contractBillingMode === "parcelas-semestre") {
      const info = this.contractInfo();
      if (!info.semester)
        throw new StudentError(
          "contractSemester",
          "Contrato por parcelas exige o semestre letivo (início e fim das aulas)."
        );
      if (
        info.installments === null ||
        info.installments < 1 ||
        info.installments > 24
      )
        throw new StudentError(
          "contractInstallments",
          "O número de parcelas deve ser de 1 a 24."
        );
      if (
        isCivilDate(contractStartDate) &&
        compareCivilDates(contractStartDate, info.semester.endDate) > 0
      )
        throw new StudentError(
          "contractStartDate",
          "O início do contrato não pode ser posterior ao fim das aulas do semestre."
        );
    }
  }

  private validatePricingPlan(): void {
    const { educationLevel, pricingPlan } = this.props;
    if (
      educationLevel !== undefined &&
      educationLevel !== null &&
      (typeof educationLevel !== "string" || educationLevel.length > 80)
    )
      throw new StudentError(
        "educationLevel",
        "O nível de ensino do plano é inválido."
      );
    if (
      pricingPlan !== undefined &&
      pricingPlan !== null &&
      normalizePricingPlan(pricingPlan) === null
    )
      throw new StudentError(
        "pricingPlan",
        "O plano de preços contratado é inválido."
      );
  }

  private validatePromoDiscounts(): void {
    const { promotionalDiscounts } = this.props;
    if (promotionalDiscounts === undefined) return;
    if (!Array.isArray(promotionalDiscounts))
      throw new StudentError(
        "promotionalDiscounts",
        "Os descontos promocionais devem ser uma lista."
      );
    // A normalização já descartou inválidos; aqui só o limite.
    if (promotionalDiscounts.length > 20)
      throw new StudentError(
        "promotionalDiscounts",
        "São permitidos no máximo 20 descontos promocionais."
      );
  }

  /**
   * Descontos promocionais explicitamente inválidos são erro de
   * entrada (a normalização tolerante é para documentos antigos).
   */
  private static assertPromoDiscountsValid(
    discounts: PromotionalDiscount[] | undefined
  ): void {
    if (discounts === undefined) return;
    if (!Array.isArray(discounts) || discounts.length > 20) {
      throw new StudentError(
        "promotionalDiscounts",
        "Os descontos promocionais devem ser uma lista de até 20 itens."
      );
    }
    for (const discount of discounts) {
      if (normalizePromoDiscount(discount) === null) {
        throw new StudentError(
          "promotionalDiscounts",
          "Desconto promocional inválido: informe uma descrição breve, um valor fixo ou percentual válido e o escopo."
        );
      }
    }
  }

  private validateUserId(): void {
    if (!this.props.userId?.trim())
      throw new StudentError("userId", "O userId é obrigatório.");
  }

  get id() {
    return this.props.id;
  }
  get userId() {
    return this.props.userId;
  }
  get classId() {
    return this.props.classId;
  }
  get name() {
    return this.props.name;
  }
  get birthDate() {
    return this.props.birthDate;
  }
  // get age() {
  //   return this.props.age;
  // }
  get grade() {
    return this.props.grade;
  }
  get schoolName() {
    return this.props.schoolName;
  }
  get guardianName() {
    return this.props.guardianName;
  }
  get phone() {
    return this.props.phone;
  }
  get contractGuardians() {
    return this.props.contractGuardians ?? null;
  }
  get guardianEmail() {
    return this.props.guardianEmail;
  }
  get guardianEmailConsent() {
    return this.props.guardianEmailConsent;
  }
  get guardianWhatsappConsent() {
    return this.props.guardianWhatsappConsent;
  }
  get guardianDataConsent() {
    return this.props.guardianDataConsent;
  }

  /** LGPD: lembretes por WhatsApp só vão para responsáveis que autorizaram. */
  public hasWhatsappConsent(): boolean {
    return this.props.guardianWhatsappConsent?.granted === true;
  }
  get address() {
    return this.props.address;
  }
  get cognitiveDifficulty() {
    return this.props.cognitiveDifficulty;
  }
  get reportHistory() {
    return this.props.reportHistory;
  }
  get healthProfile() {
    return this.props.healthProfile;
  }
  get supportStartDate() {
    return this.props.supportStartDate;
  }
  get contractDurationMonths() {
    return this.props.contractDurationMonths ?? null;
  }
  get contractStartDate() {
    return this.props.contractStartDate ?? this.props.supportStartDate;
  }
  get contractEndDate() {
    return this.props.contractEndDate ?? null;
  }
  get contractStatus() {
    return this.contractInfo().status;
  }
  get contractTerminatedAt() {
    return this.props.contractTerminatedAt ?? null;
  }
  get contractTerminationReason() {
    return this.props.contractTerminationReason ?? null;
  }
  get contractTerminationFee() {
    return this.props.contractTerminationFee ?? null;
  }
  get contractRenewals() {
    return this.props.contractRenewals ?? [];
  }
  get educationLevel() {
    return this.props.educationLevel ?? null;
  }
  get pricingPlan() {
    return this.props.pricingPlan ?? null;
  }
  get contractBillingMode() {
    return this.contractInfo().billingMode;
  }
  get contractSemester() {
    return this.contractInfo().semester;
  }
  get contractInstallments() {
    return this.contractInfo().installments;
  }
  get contractEntryKind() {
    return this.contractInfo().entryKind;
  }
  get promotionalDiscounts() {
    return this.props.promotionalDiscounts ?? [];
  }

  /**
   * Visão completa do contrato (status derivado das datas). Com
   * `pricing`, o calendário letivo segue a configuração atual da
   * escola (término e parcelas refletem o fim das aulas vigente).
   */
  public contractInfo(
    today?: Parameters<typeof contractInfoOf>[2],
    pricing?: PricingSettings | null
  ): ContractInfo {
    return contractInfoOf(this.props, this.props.supportStartDate, today, pricing);
  }

  /**
   * A competência está dentro do período do contrato? Fora dele não
   * existe mensalidade (nem atraso): a cobrança é baseada no
   * contrato.
   */
  public isMonthInContract(
    month: number,
    year: number,
    pricing?: PricingSettings | null
  ): boolean {
    return isMonthInContract(
      this.props,
      this.props.supportStartDate,
      month,
      year,
      pricing
    );
  }

  /** O aluno já havia começado na competência (mês/ano)? */
  public hasStartedByMonth(month: number, year: number): boolean {
    return !isMonthBeforeStart(this.props.supportStartDate, month, year);
  }

  /**
   * Pré-matrícula: o início do atendimento ainda está no futuro.
   * Antes do mês de início o aluno não é cobrado nem lembrado.
   */
  public isPreEnrollment(today: CivilDate = todayCivil()): boolean {
    return compareCivilDates(this.props.supportStartDate, today) > 0;
  }

  /**
   * Vencimento da mensalidade do aluno na competência, ou `null`
   * se o mês é anterior ao início do aluno (sem mensalidade).
   * No mês de início, quem começa depois do dia de vencimento
   * vence no próprio dia de início — nunca nasce atrasado.
   *
   * No modo parcelas o vencimento segue o período letivo:
   * entrante vence a primeira parcela no primeiro dia de aula;
   * antigo vence no dia de vencimento (no primeiro mês, nunca
   * antes do início das aulas). Competência fora de período não
   * tem parcela.
   */
  public dueDateInMonth(
    month: number,
    year: number,
    pricing?: PricingSettings | null
  ): CivilDate | null {
    if (this.props.contractBillingMode === "parcelas-semestre") {
      if (!this.hasStartedByMonth(month, year)) return null;
      const periods = contractPeriods(
        this.props,
        this.props.supportStartDate,
        pricing
      );
      const period = periodForCompetence(periods, month, year);
      if (!period) return null;
      return dueDateForInstallment(period, this.props.paymentDay, month, year);
    }
    return dueDateForStudentMonth(
      this.props.supportStartDate,
      this.props.paymentDay,
      month,
      year
    );
  }

  /** Parcela da competência ("parcela X de N") no modo parcelas. */
  public installmentInfo(
    month: number,
    year: number,
    pricing?: PricingSettings | null
  ): InstallmentInfo | null {
    return installmentInfoFor(
      this.props,
      this.props.supportStartDate,
      month,
      year,
      pricing
    );
  }

  /** Renova o contrato pelo período escolhido (reativa se rescindido). */
  public renewContract(
    durationMonths: ContractDurationMonths,
    semesterInput?: RenewSemesterInput,
    pricing?: PricingSettings | null
  ): Result<Student> {
    return this.update(
      renewContractFields(
        this.props,
        this.props.supportStartDate,
        durationMonths,
        undefined,
        semesterInput,
        pricing
      )
    );
  }

  /**
   * Rescinde o contrato na data informada (cobrança até esse mês),
   * registrando o demonstrativo da taxa de cancelamento aplicada.
   */
  public terminateContract(
    terminatedAt: string,
    reason?: string | null,
    terminationFee?: TerminationFeeSnapshot | null,
    pricing?: PricingSettings | null
  ): Result<Student> {
    if (!isCivilDate(terminatedAt)) {
      return Result.failure<Student>(
        new StudentError(
          "contractTerminatedAt",
          "A data de rescisão do contrato é inválida."
        )
      );
    }
    return this.update(
      terminateContractFields(
        this.props,
        this.props.supportStartDate,
        terminatedAt,
        reason,
        undefined,
        terminationFee,
        pricing
      )
    );
  }
  get monthlyPaymentCents() {
    return this.props.monthlyPaymentCents;
  }
  /** @deprecated Mensalidade em reais decimais derivada dos centavos (transição). */
  get monthlyPayment() {
    return centsToReais(this.props.monthlyPaymentCents);
  }
  get paymentDay() {
    return this.props.paymentDay;
  }
  get paymentHistory() {
    return this.props.paymentHistory;
  }
  get createdAt() {
    return this.props.createdAt;
  }
  get updatedAt() {
    return this.props.updatedAt;
  }

  public toDTO(): Readonly<StudentProps> {
    return structuredClone(this.props);
  }
}
