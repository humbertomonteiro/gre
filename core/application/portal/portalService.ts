import { MonthlyPayment } from "@/core/domain/entities";
import { AppError } from "@/core/errors";
import type { EmailProvider } from "@/core/application/providers/EmailProvider";
import { formatCents } from "@/core/application/money/money";
import type { CivilDate } from "@/core/application/dates/civilDate";
import {
  compareCivilDates,
  competenceFromKey,
  dueDateForStudentMonth,
  isCivilDate,
  isMonthBeforeStart,
  monthKey,
  monthKeyOf,
  monthShortLabel,
  parseCivilDate,
  todayCivil,
} from "@/core/application/dates/civilDate";
import {
  contractInfoOf,
  dueDateForInstallment,
  installmentInfoFor,
  isContractDuration,
  isContractEntryKind,
  isMonthInContract,
  normalizeSemesterSnapshot,
  periodForCompetence,
  type ContractFields,
} from "@/core/application/contract/contract";
import {
  normalizePromoDiscounts,
  promoDiscountsForCompetence,
  promoScopeLabel,
  promoValueLabel,
} from "@/core/application/pricing/promotionalDiscounts";
import type { PricingSettingsReader } from "@/core/infra/firebase-admin/repositories/AdminPricingSettingsRepository";
import type { PricingSettings } from "@/core/application/pricing/pricing";
import type {
  LateFeeConfig,
  LateFeeConfigReader,
} from "@/core/application/finance/financeSettings";
import {
  PORTAL_TOKEN_TTL_MS,
  type PortalAdminPublication,
  type PortalAdminStatus,
  type PortalPaymentView,
  type PortalSessionView,
  type PortalStudentDetail,
  type PortalStudentSummary,
} from "./portalTypes";
import {
  filterAccessibleStudentIds,
  generatePortalToken,
  hashPortalToken,
  signPortalSession,
  verifyPortalSession,
  type PortalSessionPayload,
} from "./portalSecurity";
import type {
  PortalPublicationRecord,
  PortalRepository,
  PortalSettingsRecord,
  PortalStudentRecord,
} from "./portalRepository";

/**
 * Serviço da Área do Responsável (somente servidor).
 *
 * Princípios:
 * - O cliente do portal nunca lê o Firestore: toda leitura passa
 *   por aqui, com a sessão validada e o aluno conferido contra a
 *   lista de vínculos da sessão.
 * - O pedido de link responde sempre de forma genérica.
 * - Somente leitura para a família; gestão (habilitar, revogar,
 *   publicar) exige o professor dono do aluno.
 */

export interface PortalSessionContext {
  email: string;
  /** Alunos ainda acessíveis (habilitados e versão de sessão válida). */
  studentIds: string[];
}

const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

export function monthLabel(month: number, year: number): string {
  return `${MONTH_NAMES[month - 1] ?? month} de ${year}`;
}

export class PortalService {
  constructor(
    private readonly repo: PortalRepository,
    private readonly emailProvider: EmailProvider,
    private readonly secret: string | null,
    private readonly lateFeeReader: LateFeeConfigReader,
    private readonly pricingReader?: PricingSettingsReader,
    private readonly now: () => number = () => Date.now()
  ) {}

  private requireSecret(): string {
    if (!this.secret) {
      throw new AppError(
        "A Área do Responsável está indisponível no momento. Tente novamente mais tarde.",
        503
      );
    }
    return this.secret;
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  /**
   * Pedido de link mágico. Retorna sempre sucesso genérico: e-mail
   * inexistente, sem alunos habilitados ou formato inválido não
   * geram token nem revelam nada. O limite de pedidos é aplicado
   * por e-mail e por IP antes de qualquer envio.
   */
  async requestLink(
    rawEmail: string,
    ip: string,
    appOrigin: string
  ): Promise<{ rateLimited: boolean }> {
    this.requireSecret();
    const email = this.normalizeEmail(rawEmail ?? "");
    const now = this.now();

    const byEmail = await this.repo.checkRateLimit(`email:${email}`, now);
    const byIp = await this.repo.checkRateLimit(`ip:${ip || "unknown"}`, now);
    if (!byEmail.allowed || !byIp.allowed) {
      return { rateLimited: true };
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return { rateLimited: false };
    }

    const students = await this.repo.findStudentsByGuardianEmail(email);
    const enabledIds: string[] = [];
    for (const student of students) {
      const settings = await this.repo.getSettings(student.id);
      if (settings?.enabled) enabledIds.push(student.id);
    }
    if (enabledIds.length === 0) return { rateLimited: false };

    const link = await this.createLink(email, enabledIds, appOrigin);
    await this.emailProvider.sendEmail({
      to: email,
      subject: "Seu link de acesso à Área do Responsável — Seu GRE",
      html: `<p>Olá!</p><p>Você pediu acesso à Área do Responsável do Seu GRE. Use o link abaixo para entrar — ele vale por 30 minutos e só pode ser usado uma vez. Na página que abrir, toque em Entrar para concluir o acesso:</p><p><a href="${link}">Acessar a Área do Responsável</a></p><p>Se você não pediu este acesso, ignore esta mensagem.</p>`,
      text: `Olá!\n\nVocê pediu acesso à Área do Responsável do Seu GRE. Use o link abaixo para entrar — ele vale por 30 minutos e só pode ser usado uma vez. Na página que abrir, toque em Entrar para concluir o acesso:\n\n${link}\n\nSe você não pediu este acesso, ignore esta mensagem.`,
    });
    await this.repo.logAccess({
      studentIds: enabledIds,
      guardianEmail: email,
      action: "link_solicitado",
      at: new Date(now).toISOString(),
    });
    return { rateLimited: false };
  }

  private async createLink(
    email: string,
    studentIds: string[],
    appOrigin: string
  ): Promise<string> {
    const token = generatePortalToken();
    const now = this.now();
    await this.repo.createToken({
      id: hashPortalToken(token).slice(0, 32),
      tokenHash: hashPortalToken(token),
      guardianEmail: email,
      studentIds,
      expiresAt: now + PORTAL_TOKEN_TTL_MS,
      usedAt: null,
      revokedAt: null,
      createdAt: now,
    });
    const origin = appOrigin.replace(/\/$/, "");
    return `${origin}/portal/acesso?token=${encodeURIComponent(token)}`;
  }

  /**
   * Troca o token do link por uma sessão assinada. Token inválido,
   * expirado, revogado ou já usado → null (a página mostra uma
   * mensagem genérica pedindo um novo link).
   */
  async exchangeToken(
    token: string
  ): Promise<{ cookieValue: string; studentIds: string[] } | null> {
    const secret = this.requireSecret();
    if (!token) return null;
    const now = this.now();
    const record = await this.repo.findTokenByHash(hashPortalToken(token));
    if (!record) return null;
    if (record.revokedAt !== null || record.usedAt !== null) return null;
    if (record.expiresAt <= now) return null;

    const consumed = await this.repo.consumeToken(record.id, now);
    if (!consumed) return null;

    // Confere de novo quais alunos continuam habilitados e captura
    // a versão de sessão vigente de cada um.
    const versions: Record<string, number> = {};
    const studentIds: string[] = [];
    for (const studentId of record.studentIds) {
      const settings = await this.repo.getSettings(studentId);
      if (settings?.enabled) {
        studentIds.push(studentId);
        versions[studentId] = settings.sessionVersion;
        await this.repo.upsertSettings({
          ...settings,
          lastAccessAt: new Date(now).toISOString(),
        });
      }
    }
    if (studentIds.length === 0) return null;

    const cookieValue = signPortalSession(
      { email: record.guardianEmail, studentIds, versions },
      secret,
      now
    );
    await this.repo.logAccess({
      studentIds,
      guardianEmail: record.guardianEmail,
      action: "acesso",
      at: new Date(now).toISOString(),
    });
    return { cookieValue, studentIds };
  }

  /** Valida o cookie e devolve o contexto com os alunos ainda acessíveis. */
  async getSessionContext(
    cookieValue: string | null | undefined
  ): Promise<PortalSessionContext | null> {
    const secret = this.requireSecret();
    const payload = verifyPortalSession(cookieValue, secret, this.now());
    if (!payload) return null;

    const settingsMap = new Map<
      string,
      { enabled: boolean; sessionVersion: number } | null
    >();
    for (const studentId of payload.studentIds) {
      const settings = await this.repo.getSettings(studentId);
      settingsMap.set(
        studentId,
        settings
          ? { enabled: settings.enabled, sessionVersion: settings.sessionVersion }
          : null
      );
    }
    const studentIds = filterAccessibleStudentIds(payload, settingsMap);
    if (studentIds.length === 0) return null;
    return { email: payload.email, studentIds };
  }

  private async requireStudentAccess(
    context: PortalSessionContext,
    studentId: string
  ): Promise<PortalStudentRecord> {
    if (!context.studentIds.includes(studentId)) {
      throw new AppError("Aluno não vinculado a este acesso.", 403);
    }
    const student = await this.repo.findStudentById(studentId);
    if (!student) throw new AppError("Aluno não encontrado.", 404);
    // Defesa em profundidade: o e-mail da sessão precisa ser o do aluno.
    if (this.normalizeEmail(student.guardianEmail ?? "") !== context.email) {
      throw new AppError("Aluno não vinculado a este acesso.", 403);
    }
    return student;
  }

  private async toSummary(
    student: PortalStudentRecord
  ): Promise<PortalStudentSummary> {
    const cls = student.classId
      ? await this.repo.findClassById(student.classId)
      : null;
    return {
      id: student.id,
      name: student.name,
      grade: student.grade,
      className: cls?.name ?? null,
      classTime: cls?.time ?? null,
      supportStartDate: student.supportStartDate,
      notStarted:
        isCivilDate(student.supportStartDate) &&
        compareCivilDates(
          student.supportStartDate,
          todayCivil(new Date(this.now()))
        ) > 0,
    };
  }

  async getSessionView(
    context: PortalSessionContext
  ): Promise<PortalSessionView> {
    const students: PortalStudentSummary[] = [];
    for (const studentId of context.studentIds) {
      const student = await this.repo.findStudentById(studentId);
      if (student) students.push(await this.toSummary(student));
    }
    return { guardianEmail: context.email, students };
  }

  /** Campos de contrato do registro, no formato do módulo de contratos. */
  private contractFields(student: PortalStudentRecord): ContractFields {
    return {
      contractDurationMonths: isContractDuration(
        student.contractDurationMonths
      )
        ? student.contractDurationMonths
        : null,
      contractStartDate: isCivilDate(student.contractStartDate ?? "")
        ? (student.contractStartDate as CivilDate)
        : undefined,
      contractEndDate: isCivilDate(student.contractEndDate ?? "")
        ? (student.contractEndDate as CivilDate)
        : null,
      contractStatus:
        student.contractStatus === "vigente" ||
        student.contractStatus === "vencido" ||
        student.contractStatus === "rescindido"
          ? student.contractStatus
          : undefined,
      contractTerminatedAt: isCivilDate(student.contractTerminatedAt ?? "")
        ? (student.contractTerminatedAt as CivilDate)
        : null,
      contractBillingMode:
        student.contractBillingMode === "parcelas-semestre"
          ? "parcelas-semestre"
          : "mensalidades",
      contractSemester: normalizeSemesterSnapshot(student.contractSemester),
      contractInstallments: student.contractInstallments ?? null,
      contractEntryKind: isContractEntryKind(student.contractEntryKind)
        ? student.contractEntryKind
        : undefined,
      contractRenewals: student.contractRenewals ?? [],
    };
  }

  /** Parcela e descontos promocionais de uma competência do aluno. */
  private installmentAndPromo(
    student: PortalStudentRecord,
    month: number,
    year: number,
    grossCents: number,
    isSettlementCharge: boolean,
    pricing?: PricingSettings | null
  ) {
    const fields = this.contractFields(student);
    const installment = isSettlementCharge
      ? null
      : installmentInfoFor(
          fields,
          student.supportStartDate,
          month,
          year,
          pricing
        );
    const promo = isSettlementCharge
      ? { items: [], totalCents: 0, netCents: grossCents }
      : promoDiscountsForCompetence(
          normalizePromoDiscounts(student.promotionalDiscounts),
          month,
          year,
          grossCents
        );
    return { installment, promo };
  }

  /**
   * Mensalidades exibíveis à família: a mesma interseção do
   * financeiro — competências anteriores ao mês de início do
   * aluno ou fora do período do contrato não existiam como
   * cobrança e ficam fora da lista, dos totais e dos recibos.
   */
  private validPayments(
    student: PortalStudentRecord,
    payments: Awaited<ReturnType<PortalRepository["findPaymentsByStudentId"]>>,
    pricing?: PricingSettings | null
  ) {
    if (!isCivilDate(student.supportStartDate)) return payments;
    const start = student.supportStartDate;
    const fields = this.contractFields(student);
    return payments.filter(
      (p) =>
        p.kind === "acerto-rescisao" ||
        (!isMonthBeforeStart(start, p.month, p.year) &&
          isMonthInContract(fields, start, p.month, p.year, pricing))
    );
  }

  /**
   * Parcelas previstas do cronograma: competências do contrato a
   * partir do mês corrente que ainda não têm registro. Contrato
   * com término: até o mês do término (ou da rescisão); indefinido:
   * os próximos 12 meses. São previsão para a família — não são
   * cobrança, não geram atraso e não entram nos totais.
   */
  private scheduledPayments(
    student: PortalStudentRecord,
    recorded: PortalPaymentView[],
    onTimeDiscountCents: number,
    pricing?: PricingSettings | null
  ): PortalPaymentView[] {
    if (!isCivilDate(student.supportStartDate)) return [];
    const start = student.supportStartDate;
    const fields = this.contractFields(student);
    const info = contractInfoOf(
      fields,
      start,
      todayCivil(new Date(this.now())),
      pricing
    );
    if (info.status === "rescindido") return [];

    const recordedKeys = new Set(
      recorded
        .filter((p) => !p.isSettlementCharge)
        .map((p) => monthKey(p.year, p.month))
    );
    const todayParts = parseCivilDate(todayCivil(new Date(this.now())))!;
    const currentKey = monthKey(todayParts.year, todayParts.month);
    const startKey = monthKeyOf(info.startDate);
    const lastDate = info.terminatedAt ?? info.endDate;
    const endKey = lastDate ? monthKeyOf(lastDate) : currentKey + 11;

    const scheduled: PortalPaymentView[] = [];
    for (
      let key = Math.max(startKey, currentKey);
      key <= endKey;
      key++
    ) {
      if (recordedKeys.has(key)) continue;
      const { year, month } = competenceFromKey(key);
      if (!isMonthInContract(fields, start, month, year, pricing)) continue;
      const period =
        info.billingMode === "parcelas-semestre"
          ? periodForCompetence(info.periods, month, year)
          : null;
      const dueDate = period
        ? dueDateForInstallment(period, student.paymentDay, month, year)
        : dueDateForStudentMonth(start, student.paymentDay, month, year);
      if (!dueDate) continue;
      const { installment, promo } = this.installmentAndPromo(
        student,
        month,
        year,
        student.monthlyPaymentCents,
        false,
        pricing
      );
      const discount = Math.min(onTimeDiscountCents, promo.netCents);
      scheduled.push({
        id: `scheduled-${year}-${String(month).padStart(2, "0")}`,
        month,
        year,
        dueDate,
        expectedValueCents: student.monthlyPaymentCents,
        amountDueCents: promo.netCents - discount,
        paidValueCents: null,
        paidAtDate: null,
        status: "scheduled",
        statusLabel: "Prevista",
        daysLate: 0,
        onTimeDiscountCents: discount,
        discountCents: 0,
        installmentLabel: installment
          ? `Parcela ${installment.index} de ${installment.total}`
          : null,
        promoDiscounts: promo.items,
        promoDiscountCents: promo.totalCents,
        netValueCents: promo.netCents,
        isSettlementCharge: false,
        label: null,
      });
    }
    return scheduled;
  }

  private toPaymentView(
    student: PortalStudentRecord,
    payment: Awaited<ReturnType<PortalRepository["findPaymentsByStudentId"]>>[number],
    lateFee: LateFeeConfig,
    onTimeDiscountCents = 0,
    pricing?: PricingSettings | null
  ): PortalPaymentView {
    const isSettlementCharge = payment.kind === "acerto-rescisao";
    const { installment, promo } = this.installmentAndPromo(
      student,
      payment.month,
      payment.year,
      payment.expectedValueCents,
      isSettlementCharge,
      pricing
    );
    // Parcela paga: vale o demonstrativo gravado no pagamento.
    const promoDiscounts =
      payment.status === "paid"
        ? (payment.promoDiscountsApplied ?? [])
        : promo.items;
    const promoDiscountCents =
      payment.status === "paid"
        ? (payment.promoDiscountCents ?? 0)
        : promo.totalCents;
    const netValueCents = Math.max(
      0,
      payment.expectedValueCents - promoDiscountCents
    );
    const entity = MonthlyPayment.create({
      id: payment.id,
      studentId: payment.studentId,
      userId: payment.userId,
      month: payment.month,
      year: payment.year,
      dueDay: payment.dueDay,
      dueDate: payment.dueDate as CivilDate,
      expectedValueCents: payment.expectedValueCents,
      paidValueCents: payment.paidValueCents,
      discountCents: payment.discountCents,
      promoDiscountCents: payment.promoDiscountCents,
      promoDiscountsApplied: payment.promoDiscountsApplied,
      installmentIndex: payment.installmentIndex,
      installmentTotal: payment.installmentTotal,
      kind: isSettlementCharge ? "acerto-rescisao" : undefined,
      label: payment.label,
      status: payment.status,
      paidAtDate: payment.paidAtDate as CivilDate | undefined,
      overdueSinceDate: payment.overdueSinceDate as CivilDate | undefined,
      createdAt: new Date(this.now()),
    });
    const now = new Date(this.now());
    const amountDueCents = entity.isSuccess
      ? entity.value!.amountDueCents(
          now,
          lateFee,
          onTimeDiscountCents,
          promoDiscountCents
        )
      : payment.expectedValueCents;
    const daysLate = entity.isSuccess ? entity.value!.daysLate(now) : 0;
    // Status efetivo (regra do financeiro): pendente vencido conta
    // como atrasado mesmo antes de o robô diário transicionar.
    const status = entity.isSuccess
      ? entity.value!.effectiveStatus(now)
      : payment.status;
    const statusLabel =
      status === "paid"
        ? "Pago"
        : status === "overdue"
          ? "Atrasado"
          : "Em aberto";
    const installmentIndex = payment.installmentIndex ?? installment?.index;
    const installmentTotal = payment.installmentTotal ?? installment?.total;
    return {
      id: payment.id,
      month: payment.month,
      year: payment.year,
      dueDate: payment.dueDate,
      expectedValueCents: payment.expectedValueCents,
      amountDueCents,
      paidValueCents: payment.paidValueCents ?? null,
      paidAtDate: payment.paidAtDate ?? null,
      status,
      statusLabel,
      daysLate,
      onTimeDiscountCents:
        !isSettlementCharge && status === "pending"
          ? Math.min(onTimeDiscountCents, netValueCents)
          : 0,
      discountCents: payment.discountCents ?? 0,
      installmentLabel:
        installmentIndex && installmentTotal
          ? `Parcela ${installmentIndex} de ${installmentTotal}`
          : null,
      promoDiscounts,
      promoDiscountCents,
      netValueCents,
      isSettlementCharge,
      label: payment.label ?? (isSettlementCharge ? "Acerto de rescisão" : null),
    };
  }

  async getStudentDetail(
    context: PortalSessionContext,
    studentId: string
  ): Promise<PortalStudentDetail> {
    const student = await this.requireStudentAccess(context, studentId);
    const summary = await this.toSummary(student);
    // Multa conforme a configuração do dono (financeSettings):
    // percentual ou fixo; sem configuração, o padrão histórico.
    const lateFee = await this.lateFeeReader.findLateFeeConfig(student.userId);
    const pricing = this.pricingReader
      ? await this.pricingReader.findPricingSettings(student.userId)
      : null;
    const onTimeDiscountCents = pricing?.onTimeDiscountCents ?? 0;
    const paymentsRaw = await this.repo.findPaymentsByStudentId(studentId);
    const recorded = this.validPayments(student, paymentsRaw, pricing).map(
      (p) => this.toPaymentView(student, p, lateFee, onTimeDiscountCents, pricing)
    );
    // Cronograma: competências do contrato ainda sem registro
    // aparecem como parcelas previstas (a família da pré-matrícula
    // enxerga os vencimentos futuros; nada aqui é cobrança vencida).
    const payments = [
      ...recorded,
      ...this.scheduledPayments(student, recorded, onTimeDiscountCents, pricing),
    ].sort((a, b) => a.year - b.year || a.month - b.month);

    const totals = payments.reduce(
      (acc, p) => {
        if (p.status === "paid") acc.paidCents += p.paidValueCents ?? p.expectedValueCents;
        else if (p.status === "overdue") acc.overdueCents += p.amountDueCents;
        else if (p.status === "pending") acc.openCents += p.amountDueCents;
        // "scheduled" é previsão futura: não entra em aberto nem atrasado.
        return acc;
      },
      { openCents: 0, overdueCents: 0, paidCents: 0 }
    );

    const publicationsRaw = await this.repo.listPublicationsForStudent(
      studentId,
      student.classId
    );
    const publications = publicationsRaw
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .map((pub) => ({
        id: pub.id,
        kind: pub.kind,
        title: pub.title,
        body: pub.body,
        publishedAt: pub.publishedAt,
        scopeLabel: pub.studentId ? "Para este aluno" : "Para a turma",
      }));

    // Status derivado dos campos reais do contrato (o status
    // gravado pode estar defasado; a derivação é a fonte única).
    const contractInfo = isCivilDate(student.supportStartDate)
      ? contractInfoOf(
          this.contractFields(student),
          student.supportStartDate,
          todayCivil(new Date(this.now())),
          pricing
        )
      : null;
    const notStarted = contractInfo?.notStarted ?? summary.notStarted;
    const statusLabel =
      contractInfo?.status === "rescindido"
        ? "Rescindido"
        : contractInfo?.status === "vencido"
          ? "Vencido"
          : notStarted
            ? `Inicia em ${monthShortLabel(
                parseCivilDate(contractInfo?.startDate ?? student.supportStartDate)?.year ?? 0,
                parseCivilDate(contractInfo?.startDate ?? student.supportStartDate)?.month ?? 1
              )}`
            : contractInfo?.endDate
              ? "Vigente"
              : "Vigente (sem prazo definido)";

    await this.repo.logAccess({
      studentIds: [studentId],
      guardianEmail: context.email,
      action: "visualizacao",
      at: new Date(this.now()).toISOString(),
    });

    return {
      student: summary,
      guardianName: student.guardianName,
      schoolName: student.schoolName,
      contract: {
        startDate: contractInfo?.startDate ?? student.supportStartDate,
        endDate: contractInfo?.endDate ?? null,
        statusLabel,
        notStarted,
        monthlyPaymentCents: student.monthlyPaymentCents,
        paymentDay: student.paymentDay,
        isInstallments: contractInfo?.billingMode === "parcelas-semestre",
        semester: contractInfo?.semester
          ? {
              name: contractInfo.semester.name,
              startDate: contractInfo.semester.startDate,
              endDate: contractInfo.semester.endDate,
              note: contractInfo.semester.note ?? "",
            }
          : null,
        installments: contractInfo?.installments ?? null,
        promoDiscounts: normalizePromoDiscounts(student.promotionalDiscounts)
          .filter((discount) => discount.active)
          .map((discount) => ({
            description: discount.description,
            valueLabel: promoValueLabel(discount, formatCents),
            scopeLabel: promoScopeLabel(discount.scope),
          })),
        pricingPlan: student.pricingPlan
          ? {
              semesterName: student.pricingPlan.semesterName,
              level: student.pricingPlan.level,
              months: student.pricingPlan.months,
              chargedMonthlyCents: student.pricingPlan.chargedMonthlyCents,
              tableMonthlyCents: student.pricingPlan.tableMonthlyCents,
              fromTable: student.pricingPlan.fromTable,
              onTimeDiscountCents,
              tiers: student.pricingPlan.tiers.map((tier) => ({
                months: tier.months,
                monthlyCents: tier.monthlyCents,
                onTimeCents:
                  tier.monthlyCents -
                  Math.min(onTimeDiscountCents, tier.monthlyCents),
              })),
            }
          : null,
      },
      payments,
      publications,
      totals,
    };
  }

  /** Recibo de uma mensalidade paga (somente do aluno vinculado). */
  async getReceipt(
    context: PortalSessionContext,
    studentId: string,
    paymentId: string
  ): Promise<{
    studentName: string;
    guardianName: string;
    schoolName: string;
    competenceLabel: string;
    amountCents: number;
    amountLabel: string;
    paidAtDate: string;
    dueDate: string;
    expectedValueCents: number;
    discountCents: number;
    promoDiscounts: Array<{ description: string; amountCents: number }>;
    promoDiscountCents: number;
    installmentLabel: string | null;
    isSettlementCharge: boolean;
  }> {
    const student = await this.requireStudentAccess(context, studentId);
    const pricing = this.pricingReader
      ? await this.pricingReader.findPricingSettings(student.userId)
      : null;
    const payments = this.validPayments(
      student,
      await this.repo.findPaymentsByStudentId(studentId),
      pricing
    );
    const payment = payments.find((p) => p.id === paymentId);
    if (!payment || payment.status !== "paid") {
      throw new AppError("Recibo não encontrado.", 404);
    }
    const amountCents = payment.paidValueCents ?? payment.expectedValueCents;
    const isSettlementCharge = payment.kind === "acerto-rescisao";
    const { installment } = this.installmentAndPromo(
      student,
      payment.month,
      payment.year,
      payment.expectedValueCents,
      isSettlementCharge,
      pricing
    );
    const installmentIndex = payment.installmentIndex ?? installment?.index;
    const installmentTotal = payment.installmentTotal ?? installment?.total;
    const installmentLabel =
      installmentIndex && installmentTotal
        ? `Parcela ${installmentIndex} de ${installmentTotal}`
        : null;
    return {
      studentName: student.name,
      guardianName: student.guardianName,
      schoolName: student.schoolName,
      competenceLabel: isSettlementCharge
        ? (payment.label ?? "Acerto de rescisão")
        : installmentLabel
          ? `${installmentLabel} — ${monthLabel(payment.month, payment.year)}`
          : monthLabel(payment.month, payment.year),
      amountCents,
      amountLabel: formatCents(amountCents),
      paidAtDate: payment.paidAtDate ?? payment.dueDate,
      dueDate: payment.dueDate,
      expectedValueCents: payment.expectedValueCents,
      discountCents: payment.discountCents ?? 0,
      promoDiscounts: payment.promoDiscountsApplied ?? [],
      promoDiscountCents: payment.promoDiscountCents ?? 0,
      installmentLabel,
      isSettlementCharge,
    };
  }

  // ── Gestão pela escola (professor dono) ─────────────────────────────

  private async requireOwnedStudent(
    ownerId: string,
    studentId: string
  ): Promise<PortalStudentRecord> {
    const student = await this.repo.findStudentById(studentId);
    if (!student || student.userId !== ownerId) {
      throw new AppError("Aluno não encontrado.", 404);
    }
    return student;
  }

  private async getOrCreateSettings(
    student: PortalStudentRecord
  ): Promise<PortalSettingsRecord> {
    const existing = await this.repo.getSettings(student.id);
    if (existing) return existing;
    const created: PortalSettingsRecord = {
      studentId: student.id,
      userId: student.userId,
      enabled: false,
      sessionVersion: 1,
      lastAccessAt: null,
    };
    await this.repo.upsertSettings(created);
    return created;
  }

  async getAdminStatus(
    ownerId: string,
    studentId: string
  ): Promise<PortalAdminStatus> {
    const student = await this.requireOwnedStudent(ownerId, studentId);
    const settings = await this.repo.getSettings(studentId);
    const log = await this.repo.listAccessLog(studentId, 5);
    return {
      enabled: settings?.enabled ?? false,
      guardianEmail: student.guardianEmail,
      lastAccessAt: settings?.lastAccessAt ?? null,
      recentAccess: log.map((entry) => ({
        action: entry.action,
        at: entry.at,
      })),
    };
  }

  async setEnabled(
    ownerId: string,
    studentId: string,
    enabled: boolean
  ): Promise<PortalAdminStatus> {
    const student = await this.requireOwnedStudent(ownerId, studentId);
    if (enabled && !student.guardianEmail) {
      throw new AppError(
        "Cadastre o e-mail do responsável antes de habilitar o acesso.",
        400
      );
    }
    const settings = await this.getOrCreateSettings(student);
    await this.repo.upsertSettings({
      ...settings,
      enabled,
      // Desabilitar também invalida sessões abertas.
      sessionVersion: enabled
        ? settings.sessionVersion
        : settings.sessionVersion + 1,
    });
    if (!enabled) {
      await this.repo.revokeTokensForStudents([studentId], this.now());
    }
    return this.getAdminStatus(ownerId, studentId);
  }

  /** Revoga links pendentes e sessões abertas do aluno. */
  async revokeAccess(
    ownerId: string,
    studentId: string
  ): Promise<PortalAdminStatus> {
    const student = await this.requireOwnedStudent(ownerId, studentId);
    const settings = await this.getOrCreateSettings(student);
    await this.repo.upsertSettings({
      ...settings,
      sessionVersion: settings.sessionVersion + 1,
    });
    await this.repo.revokeTokensForStudents([studentId], this.now());
    return this.getAdminStatus(ownerId, studentId);
  }

  private async enabledStudentIdsForEmail(
    email: string,
    focusStudentId: string
  ): Promise<string[]> {
    const students = await this.repo.findStudentsByGuardianEmail(email);
    const ids: string[] = [];
    for (const student of students) {
      const settings = await this.repo.getSettings(student.id);
      if (settings?.enabled) ids.push(student.id);
    }
    return ids.includes(focusStudentId) ? ids : [focusStudentId, ...ids];
  }

  /** Envia o link por e-mail (provedor real quando configurado). */
  async sendLink(
    ownerId: string,
    studentId: string,
    appOrigin: string
  ): Promise<void> {
    this.requireSecret();
    const student = await this.requireOwnedStudent(ownerId, studentId);
    const settings = await this.getOrCreateSettings(student);
    if (!settings.enabled) {
      throw new AppError("Habilite o acesso antes de enviar o link.", 400);
    }
    if (!student.guardianEmail) {
      throw new AppError("O aluno não tem e-mail do responsável cadastrado.", 400);
    }
    const email = this.normalizeEmail(student.guardianEmail);
    const ids = await this.enabledStudentIdsForEmail(email, studentId);
    const link = await this.createLink(email, ids, appOrigin);
    const result = await this.emailProvider.sendEmail({
      to: email,
      subject: "Acesso à Área do Responsável — Seu GRE",
      html: `<p>Olá, ${student.guardianName}!</p><p>A escola liberou seu acesso à Área do Responsável do Seu GRE, onde você acompanha pagamentos, relatórios e comunicados de ${student.name}.</p><p><a href="${link}">Acessar a Área do Responsável</a></p><p>Na página que abrir, toque em Entrar para concluir o acesso. O link vale por 30 minutos e só pode ser usado uma vez. Depois, você pode pedir um novo link na tela de entrada.</p>`,
      text: `Olá, ${student.guardianName}!\n\nA escola liberou seu acesso à Área do Responsável do Seu GRE, onde você acompanha pagamentos, relatórios e comunicados de ${student.name}.\n\nAcesse: ${link}\n\nNa página que abrir, toque em Entrar para concluir o acesso. O link vale por 30 minutos e só pode ser usado uma vez. Depois, você pode pedir um novo link na tela de entrada.`,
    });
    if (!result.success) {
      throw new AppError(
        "Não foi possível enviar o e-mail. Use a opção de copiar o link.",
        502
      );
    }
  }

  /** Gera um link para a escola compartilhar manualmente (interino sem e-mail real). */
  async createShareableLink(
    ownerId: string,
    studentId: string,
    appOrigin: string
  ): Promise<{ link: string; expiresInMinutes: number }> {
    this.requireSecret();
    const student = await this.requireOwnedStudent(ownerId, studentId);
    const settings = await this.getOrCreateSettings(student);
    if (!settings.enabled) {
      throw new AppError("Habilite o acesso antes de gerar o link.", 400);
    }
    if (!student.guardianEmail) {
      throw new AppError("O aluno não tem e-mail do responsável cadastrado.", 400);
    }
    const email = this.normalizeEmail(student.guardianEmail);
    const ids = await this.enabledStudentIdsForEmail(email, studentId);
    const link = await this.createLink(email, ids, appOrigin);
    return { link, expiresInMinutes: PORTAL_TOKEN_TTL_MS / 60000 };
  }

  // ── Publicações (comunicados e relatórios) ──────────────────────────

  async listAdminPublications(
    ownerId: string
  ): Promise<PortalAdminPublication[]> {
    const pubs = await this.repo.listPublicationsByOwner(ownerId);
    return pubs
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .map((pub) => ({
        id: pub.id,
        kind: pub.kind,
        title: pub.title,
        body: pub.body,
        publishedAt: pub.publishedAt,
        studentId: pub.studentId,
        classId: pub.classId,
      }));
  }

  async createPublication(
    ownerId: string,
    input: {
      kind: "comunicado" | "relatorio";
      title: string;
      body: string;
      studentId?: string | null;
      classId?: string | null;
    }
  ): Promise<PortalAdminPublication> {
    const title = input.title?.trim() ?? "";
    const body = input.body?.trim() ?? "";
    if (title.length < 3) {
      throw new AppError("O título deve ter pelo menos 3 caracteres.", 400);
    }
    if (body.length < 3) {
      throw new AppError("O texto deve ter pelo menos 3 caracteres.", 400);
    }
    if (input.kind !== "comunicado" && input.kind !== "relatorio") {
      throw new AppError("Tipo de publicação inválido.", 400);
    }
    const studentId = input.studentId ?? null;
    const classId = input.classId ?? null;
    if (!studentId && !classId) {
      throw new AppError("Escolha um aluno ou uma turma para a publicação.", 400);
    }
    if (studentId) await this.requireOwnedStudent(ownerId, studentId);
    if (classId) {
      const cls = await this.repo.findClassById(classId);
      if (!cls) throw new AppError("Turma não encontrada.", 404);
    }
    const pub: PortalPublicationRecord = {
      id: `pub-${this.now()}-${Math.random().toString(36).slice(2, 10)}`,
      userId: ownerId,
      studentId,
      classId,
      kind: input.kind,
      title,
      body,
      publishedAt: new Date(this.now()).toISOString(),
    };
    await this.repo.createPublication(pub);
    return {
      id: pub.id,
      kind: pub.kind,
      title: pub.title,
      body: pub.body,
      publishedAt: pub.publishedAt,
      studentId: pub.studentId,
      classId: pub.classId,
    };
  }

  async deletePublication(ownerId: string, id: string): Promise<void> {
    const pub = await this.repo.findPublicationById(id);
    if (!pub || pub.userId !== ownerId) {
      throw new AppError("Publicação não encontrada.", 404);
    }
    await this.repo.deletePublication(id);
  }
}

export type { PortalSessionPayload };
