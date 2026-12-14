/**
 * Construtores dos documentos imprimíveis do aluno.
 *
 * Cada construtor é uma função pura que monta um `DocumentModel`
 * (ver `documentTypes.ts`) a partir dos dados já cadastrados:
 * aluno, turma, configuração da escola, mensalidades e regra de
 * multa. Dados ausentes viram lacuna sublinhada (`GAP`) para
 * preenchimento manual — nenhum dado é inventado.
 *
 * Valores atualizados de mensalidades em aberto seguem a regra de
 * multa configurada quando ela existe (`lateFeeRule`); sem regra
 * configurada, vale o cálculo da entidade `MonthlyPayment`
 * (`amountDueCents` na data de referência).
 */

import {
  DocumentId,
  DocumentModel,
  DocumentSection,
  DocumentTable,
  GAP,
  SignatureBlock,
  fill,
  placeAndDate,
} from "./documentTypes";
import {
  ContractDurationMonths,
  ContractInfo,
  competenceLabel,
  contractDurationLabel,
  contractInfoOf,
  contractStatusLabel,
  dueDateForInstallment,
  installmentInfoFor,
  installmentsLabel,
  isMonthInContract,
} from "../contract/contract";
import {
  LateFeeRule,
  describeLateFee,
  lateFeeAmountCents,
  lateFeeClause,
} from "../money/lateFee";
import { amountInWords } from "../money/amountInWords";
import { formatCents, isValidCents } from "../money/money";
import {
  CivilDate,
  addDaysCivil,
  compareCivilDates,
  competenceFromKey,
  formatCivilDateBR,
  isMonthBeforeStart,
  monthKeyOf,
  parseCivilDate,
} from "../dates/civilDate";
import { StudentProps } from "../../types/entities/studentTypes";
import { SchoolSettings } from "../../types/entities/schoolSettingsTypes";
import { MonthlyPaymentProps } from "../../types/entities/monthlyPaymentTypes";
import { MonthlyPayment } from "../../domain/entities/MonthlyPayment";
import {
  PricingSettings,
  calculateTerminationSettlement,
  normalizePricingPlan,
} from "../pricing/pricing";
import {
  normalizePromoDiscounts,
  promoDiscountsForCompetence,
  promoScopeLabel,
  promoValueLabel,
} from "../pricing/promotionalDiscounts";
import {
  CANCELLATION_RULE_LABELS,
  TerminationFeeSnapshot,
  normalizeTerminationFee,
} from "../finance/cancellationFee";
import { PAYMENT_METHOD_LABELS } from "../../types/entities/monthlyPaymentTypes";

export interface DocumentContext {
  student: StudentProps;
  className?: string | null;
  school: SchoolSettings | null;
  payments: MonthlyPaymentProps[];
  lateFeeRule?: LateFeeRule | null;
  /** Tabelas de preços/cláusulas configuradas (null = lacunas). */
  pricing?: PricingSettings | null;
  today: CivilDate;
}

export interface DocumentOptions {
  authorizedPersons?: string[];
  pickupValidity?: string;
  noticeDeadlineDays?: number;
  terminationDate?: CivilDate;
  terminationReason?: string;
  paymentMethod?: string;
  receiptPaymentId?: string;
}

/**
 * Mensalidades não pagas com vencimento até hoje, da mais antiga
 * à mais recente. Com o aluno informado, valem só as cobranças
 * reais: competências anteriores ao início ou fora do período
 * do contrato não são débito (mesma interseção do financeiro).
 */
export function openPayments(
  payments: MonthlyPaymentProps[],
  today: CivilDate,
  student?: StudentProps,
  pricing?: PricingSettings | null
): MonthlyPaymentProps[] {
  return payments
    .filter(
      (payment) =>
        payment.status !== "paid" &&
        compareCivilDates(payment.dueDate, today) <= 0 &&
        (!student ||
          payment.kind === "acerto-rescisao" ||
          (!isMonthBeforeStart(student.supportStartDate, payment.month, payment.year) &&
            isMonthInContract(
              student,
              student.supportStartDate,
              payment.month,
              payment.year,
              pricing
            )))
    )
    .sort(
      (a, b) =>
        compareCivilDates(a.dueDate, b.dueDate) ||
        a.year - b.year ||
        a.month - b.month
    );
}

/** Mensalidades pagas, do pagamento mais recente ao mais antigo. */
export function receiptPayments(
  payments: MonthlyPaymentProps[]
): MonthlyPaymentProps[] {
  const paidKey = (payment: MonthlyPaymentProps) =>
    payment.paidAtDate ?? payment.dueDate;
  return payments
    .filter((payment) => payment.status === "paid")
    .sort(
      (a, b) =>
        compareCivilDates(paidKey(b), paidKey(a)) ||
        b.year - a.year ||
        b.month - a.month
    );
}

export function buildDocument(
  id: DocumentId,
  ctx: DocumentContext,
  options: DocumentOptions = {}
): DocumentModel {
  switch (id) {
    case "contrato":
      return buildContrato(ctx);
    case "matricula":
      return buildMatricula(ctx);
    case "anamnese":
      return buildAnamnese(ctx);
    case "permissao-saida":
      return buildPermissaoSaida(ctx, options);
    case "renovacao":
      return buildRenovacao(ctx);
    case "notificacao-inadimplencia":
      return buildNotificacaoInadimplencia(ctx, options);
    case "rescisao":
      return buildRescisao(ctx, options);
    case "recibo":
      return buildRecibo(ctx, options);
  }
}

// ── Utilidades compartilhadas ─────────────────────────────────────────────

const LONG_DATE: Intl.DateTimeFormatOptions = {
  day: "numeric",
  month: "long",
  year: "numeric",
};

function dateLong(date: CivilDate): string {
  return formatCivilDateBR(date, LONG_DATE);
}

function dateShort(date: CivilDate): string {
  return formatCivilDateBR(date);
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function moneyAndWords(cents: number): string {
  if (!isValidCents(cents)) return GAP;
  return `${formatCents(cents)} (${amountInWords(cents)})`;
}

function durationText(months: ContractDurationMonths): string {
  return months === null ? "prazo indeterminado" : contractDurationLabel(months);
}

function infoOf(ctx: DocumentContext): ContractInfo {
  // O calendário letivo segue a configuração atual da escola:
  // editar o fim das aulas reflete no documento sem editar o aluno.
  return contractInfoOf(
    ctx.student,
    ctx.student.supportStartDate,
    ctx.today,
    ctx.pricing
  );
}

/** Substantivo da cobrança conforme o modo do contrato. */
function chargeNouns(info: ContractInfo): {
  singular: string;
  plural: string;
  capitalizedPlural: string;
} {
  return info.billingMode === "parcelas-semestre"
    ? { singular: "parcela", plural: "parcelas", capitalizedPlural: "Parcelas" }
    : {
        singular: "mensalidade",
        plural: "mensalidades",
        capitalizedPlural: "Mensalidades",
      };
}

function cityState(school: SchoolSettings | null): string {
  const city = school?.city?.trim();
  const state = school?.state?.trim();
  if (!city) return GAP;
  return state ? `${city}/${state}` : city;
}

function listText(
  values: string[] | null | undefined,
  emptyText: string
): string {
  const items = (values ?? []).map((value) => value.trim()).filter(Boolean);
  return items.length > 0 ? items.join(", ") : emptyText;
}

function consentLabel(granted: boolean | undefined): string {
  return granted ? "Autorizado" : "Não autorizado";
}

function baseModel(
  ctx: DocumentContext,
  id: DocumentId,
  title: string
): Omit<DocumentModel, "sections" | "signatures"> {
  const schoolName = ctx.school?.schoolName?.trim();
  return {
    id,
    title,
    subtitle: schoolName ? schoolName : undefined,
    studentName: fill(ctx.student.name),
    placeAndDate: placeAndDate(ctx.school?.city, dateLong(ctx.today)),
  };
}

const GENERATED_NOTE =
  "Documento gerado a partir dos dados cadastrados no sistema. Confira as informações antes de assinar.";

function schoolSignature(ctx: DocumentContext, role: string): SignatureBlock {
  return {
    name: fill(ctx.school?.legalResponsible || ctx.school?.schoolName),
    role,
  };
}

function guardianSignature(
  ctx: DocumentContext,
  role: string
): SignatureBlock {
  return { name: fill(ctx.student.guardianName), role };
}

function partiesSections(ctx: DocumentContext): DocumentSection {
  const school = ctx.school;
  const student = ctx.student;
  return {
    heading: "Das partes",
    paragraphs: [
      `CONTRATADA: ${fill(school?.schoolName)}, representada por ${fill(school?.legalResponsible)}, inscrita sob o documento nº ${fill(school?.documentId)}, com endereço em ${fill(school?.address)}, ${cityState(school)}.`,
      `CONTRATANTE: ${fill(student.guardianName)}, responsável legal pelo(a) aluno(a) ${fill(student.name)}, telefone ${fill(student.phone)}.`,
    ],
  };
}

// ── Valores em aberto (multa e valor atualizado) ──────────────────────────

/** Meio-dia UTC da data civil, instante de referência para a entidade. */
function noonUtc(date: CivilDate): Date {
  const parts = parseCivilDate(date);
  if (!parts) return new Date();
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12));
}

/** Meses corridos de atraso (mês do vencimento = 1); 0 se ainda não venceu. */
function monthsLateOf(payment: MonthlyPaymentProps, today: CivilDate): number {
  if (compareCivilDates(payment.dueDate, today) >= 0) return 0;
  const due = parseCivilDate(payment.dueDate);
  const now = parseCivilDate(today);
  if (!due || !now) return 1;
  return Math.max(1, (now.year - due.year) * 12 + (now.month - due.month) + 1);
}

function feeAndDue(
  payment: MonthlyPaymentProps,
  ctx: DocumentContext
): { feeCents: number; dueCents: number } {
  const expected = payment.expectedValueCents;
  // O desconto promocional reduz a parcela antes da multa.
  const promo =
    payment.kind === "acerto-rescisao"
      ? { totalCents: 0, netCents: expected }
      : promoDiscountsForCompetence(
          normalizePromoDiscounts(ctx.student.promotionalDiscounts),
          payment.month,
          payment.year,
          expected
        );
  if (ctx.lateFeeRule) {
    const monthsLate = monthsLateOf(payment, ctx.today);
    const feeCents =
      monthsLate > 0
        ? (lateFeeAmountCents(ctx.lateFeeRule, promo.netCents, monthsLate) ?? 0)
        : 0;
    return { feeCents, dueCents: promo.netCents + feeCents };
  }
  const created = MonthlyPayment.create(payment);
  const dueCents =
    created.isSuccess && created.value
      ? created.value.amountDueCents(
          noonUtc(ctx.today),
          undefined,
          0,
          promo.totalCents
        )
      : promo.netCents;
  return { feeCents: Math.max(0, dueCents - promo.netCents), dueCents };
}

function openPaymentsTable(
  ctx: DocumentContext,
  withFee: boolean
): DocumentTable {
  const open = openPayments(ctx.payments, ctx.today, ctx.student, ctx.pricing);
  let totalCents = 0;
  const rows = open.map((payment) => {
    const { feeCents, dueCents } = feeAndDue(payment, ctx);
    totalCents += dueCents;
    const installment =
      payment.kind === "acerto-rescisao"
        ? null
        : installmentInfoFor(
            ctx.student,
            ctx.student.supportStartDate,
            payment.month,
            payment.year,
            ctx.pricing
          );
    const base = [
      payment.kind === "acerto-rescisao"
        ? "Acerto de rescisão"
        : installment
          ? `Parcela ${installment.index} de ${installment.total} — ${competenceLabel(payment.month, payment.year)}`
          : capitalize(competenceLabel(payment.month, payment.year)),
      dateShort(payment.dueDate),
    ];
    return withFee
      ? [
          ...base,
          formatCents(payment.expectedValueCents),
          formatCents(feeCents),
          formatCents(dueCents),
        ]
      : [...base, formatCents(dueCents)];
  });
  const isInstallments = infoOf(ctx).billingMode === "parcelas-semestre";
  return {
    headers: withFee
      ? [
          "Competência",
          "Vencimento",
          isInstallments ? "Parcela" : "Mensalidade",
          "Multa",
          "Valor atualizado",
        ]
      : ["Competência", "Vencimento", "Valor atualizado"],
    rows,
    total: { label: "Total em aberto", value: formatCents(totalCents) },
  };
}

// ── Plano de preços contratado ─────────────────────────────────────────────

/** Cronograma de parcelas do contrato (modo parcelas). */
function installmentScheduleTable(
  ctx: DocumentContext,
  info: ContractInfo
): DocumentTable | null {
  if (info.billingMode !== "parcelas-semestre") return null;
  const student = ctx.student;
  const discounts = normalizePromoDiscounts(student.promotionalDiscounts);
  const onTimeCents = ctx.pricing?.onTimeDiscountCents ?? 0;
  const rows: string[][] = [];
  for (const period of info.periods) {
    for (
      let key = monthKeyOf(period.startDate);
      key <= monthKeyOf(period.endDate);
      key++
    ) {
      const { year, month } = competenceFromKey(key);
      const installment = installmentInfoFor(
        student,
        student.supportStartDate,
        month,
        year,
        ctx.pricing
      );
      const dueDate = dueDateForInstallment(
        period,
        student.paymentDay,
        month,
        year
      );
      const promo = promoDiscountsForCompetence(
        discounts,
        month,
        year,
        student.monthlyPaymentCents
      );
      const onTimeValue =
        promo.netCents - Math.min(onTimeCents, promo.netCents);
      rows.push([
        installment
          ? `Parcela ${installment.index} de ${installment.total}`
          : capitalize(competenceLabel(month, year)),
        dueDate ? dateShort(dueDate) : GAP,
        formatCents(student.monthlyPaymentCents),
        promo.totalCents > 0 ? `− ${formatCents(promo.totalCents)}` : "—",
        formatCents(promo.netCents),
        onTimeCents > 0 ? formatCents(onTimeValue) : GAP,
      ]);
    }
  }
  if (rows.length === 0) return null;
  return {
    headers: [
      "Parcela",
      "Vencimento",
      "Valor",
      "Desconto promocional",
      "Valor líquido",
      "Pagamento em dia",
    ],
    rows,
  };
}

/** Seção com os descontos promocionais concedidos (descrição e escopo). */
function promoDiscountsSection(ctx: DocumentContext): DocumentSection | null {
  const discounts = normalizePromoDiscounts(
    ctx.student.promotionalDiscounts
  ).filter((discount) => discount.active);
  if (discounts.length === 0) return null;
  return {
    heading: "Descontos concedidos",
    paragraphs: [
      "Os descontos abaixo foram concedidos sobre as parcelas indicadas e reduzem o valor de cada parcela antes do desconto de pontualidade.",
    ],
    fields: discounts.map((discount) => ({
      label: discount.description,
      value: `${promoValueLabel(discount, formatCents)} · ${promoScopeLabel(discount.scope)}`,
    })),
  };
}

/** Seção com o plano de preços contratado (tabela) do aluno. */
function pricingPlanSection(ctx: DocumentContext): DocumentSection | null {
  const plan = normalizePricingPlan(ctx.student.pricingPlan);
  if (!plan) return null;
  const info = infoOf(ctx);
  const isInstallments = info.billingMode === "parcelas-semestre";
  const discountCents = ctx.pricing?.onTimeDiscountCents;
  const withDiscount =
    discountCents !== undefined && discountCents > 0
      ? plan.chargedMonthlyCents - Math.min(discountCents, plan.chargedMonthlyCents)
      : null;
  const semester = info.semester;
  return {
    heading: "Plano contratado",
    fields: [
      { label: "Semestre", value: plan.semesterName },
      ...(isInstallments && semester
        ? [
            {
              label: "Calendário letivo",
              value: `Aulas de ${dateShort(semester.startDate)} a ${dateShort(semester.endDate)}${semester.note ? ` — ${semester.note}` : ""}`,
            },
          ]
        : []),
      { label: "Nível", value: plan.level },
      {
        label: isInstallments ? "Parcelas do plano" : "Duração do plano",
        value: isInstallments
          ? installmentsLabel(plan.months)
          : `${plan.months} ${plan.months === 1 ? "mês" : "meses"}`,
      },
      {
        label: isInstallments ? "Valor da parcela" : "Mensalidade do plano",
        value: formatCents(plan.chargedMonthlyCents),
      },
      ...(withDiscount !== null
        ? [
            {
              label: "Valor com desconto de pontualidade",
              value: `${formatCents(withDiscount)} (pagamento até o vencimento)`,
            },
          ]
        : []),
      ...(plan.fromTable
        ? []
        : [
            {
              label: "Observação",
              value: `${isInstallments ? "Parcela" : "Mensalidade"} ajustada em relação à tabela (${formatCents(plan.tableMonthlyCents)}).`,
            },
          ]),
    ],
    table: {
      headers: isInstallments
        ? ["Parcelas", "Valor da parcela", "Pagamento em dia"]
        : ["Duração", "Mensalidade", "Pagamento em dia"],
      // A faixa contratada é destacada para a família enxergar o
      // plano escolhido — e para o recálculo da rescisão ser
      // explicado a partir desta mesma tabela.
      highlightRowIndex: plan.tiers.findIndex(
        (tierRow) => tierRow.months === plan.months
      ),
      rows: plan.tiers.map((tierRow) => [
        tierRow.months === plan.months
          ? `${isInstallments ? installmentsLabel(tierRow.months) : `${tierRow.months} ${tierRow.months === 1 ? "mês" : "meses"}`} (contratado)`
          : isInstallments
            ? installmentsLabel(tierRow.months)
            : `${tierRow.months} ${tierRow.months === 1 ? "mês" : "meses"}`,
        formatCents(tierRow.monthlyCents),
        discountCents !== undefined && discountCents > 0
          ? formatCents(
              tierRow.monthlyCents -
                Math.min(discountCents, tierRow.monthlyCents)
            )
          : GAP,
      ]),
    },
  };
}

/** Seções das cláusulas editáveis configuradas pela escola. */
function contractClausesSections(ctx: DocumentContext): DocumentSection[] {
  if (!ctx.pricing) {
    return [
      {
        heading: "Regras comerciais",
        paragraphs: [GAP],
      },
    ];
  }
  return ctx.pricing.contractClauses.map((clause) => ({
    heading: clause.title,
    paragraphs: clause.body
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean),
  }));
}

// ── 1. Contrato ───────────────────────────────────────────────────────────

function vigencyParagraph(info: ContractInfo): string {
  const sentences: string[] = [];
  if (info.billingMode === "parcelas-semestre" && info.semester) {
    sentences.push(
      `O presente contrato tem início em ${dateLong(info.startDate)}, com término no fim das aulas do semestre, em ${dateLong(info.semester.endDate)}, totalizando ${installmentsLabel(info.installments ?? 0)}. O contrato segue o calendário letivo do ${info.semester.name}: aulas de ${dateLong(info.semester.startDate)} a ${dateLong(info.semester.endDate)}, com as parcelas vencendo conforme o cronograma de parcelas deste contrato.${info.semester.note ? ` ${info.semester.note}` : ""}`
    );
  } else if (info.endDate) {
    sentences.push(
      `O presente contrato tem início em ${dateLong(info.startDate)}, duração de ${durationText(info.durationMonths)} e término previsto em ${dateLong(info.endDate)}.`
    );
  } else {
    sentences.push(
      `O presente contrato tem início em ${dateLong(info.startDate)} e vigência por prazo indeterminado.`
    );
  }
  if (info.status === "rescindido" && info.terminatedAt) {
    sentences.push(
      `O contrato encontra-se rescindido desde ${dateLong(info.terminatedAt)}${info.terminationReason ? `, pelo seguinte motivo registrado: ${info.terminationReason}` : ""}.`
    );
  } else if (info.status === "vencido") {
    sentences.push(
      "O término previsto já foi alcançado; a continuidade do atendimento depende de renovação registrada."
    );
  }
  if (info.notStarted) {
    sentences.push(
      `Trata-se de pré-matrícula: as aulas e as cobranças têm início na data de início acima, não havendo ${chargeNouns(info).plural} devidas antes dela.`
    );
  }
  sentences.push(
    "A renovação do contrato, quando houver, será registrada no sistema e formalizada em termo próprio."
  );
  return sentences.join(" ");
}

function buildContrato(ctx: DocumentContext): DocumentModel {
  const info = infoOf(ctx);
  const student = ctx.student;
  const parties = partiesSections(ctx);
  parties.heading = "1. Das partes";
  parties.paragraphs = [
    ...(parties.paragraphs ?? []),
    "As partes acima identificadas celebram o presente contrato de prestação de serviços educacionais, regido pelas cláusulas seguintes.",
  ];

  const sections: DocumentSection[] = [
    parties,
    {
      heading: "2. Do objeto",
      paragraphs: [
        `O presente contrato tem por objeto a prestação de serviços de reforço escolar ao(à) aluno(a) ${fill(student.name)}, consistentes no acompanhamento das atividades escolares e no reforço dos conteúdos da série cursada, conforme a turma e os horários combinados entre as partes.`,
      ],
      fields: [
        { label: "Aluno(a)", value: fill(student.name) },
        { label: "Série", value: fill(student.grade) },
        { label: "Escola regular", value: fill(student.schoolName) },
        { label: "Turma de reforço", value: fill(ctx.className) },
      ],
    },
    {
      heading: "3. Da vigência",
      paragraphs: [vigencyParagraph(info)],
    },
    {
      heading: "4. Da remuneração",
      fields: [
        {
          label:
            info.billingMode === "parcelas-semestre"
              ? "Valor da parcela"
              : "Mensalidade",
          value: moneyAndWords(student.monthlyPaymentCents),
        },
        ...(info.billingMode === "parcelas-semestre"
          ? [
              {
                label: "Parcelas",
                value: `${installmentsLabel(info.installments ?? 0)} mensais, com vencimentos conforme o cronograma de parcelas`,
              },
              {
                label: "Dia de vencimento",
                value:
                  info.entryKind === "entrante"
                    ? `Primeira parcela no primeiro dia de aula; as demais no dia ${student.paymentDay} de cada mês`
                    : `Dia ${student.paymentDay} de cada mês`,
              },
            ]
          : [
              { label: "Dia de vencimento", value: `Dia ${student.paymentDay} de cada mês` },
            ]),
        ...(ctx.pricing && ctx.pricing.onTimeDiscountCents > 0
          ? [
              {
                label: "Desconto de pontualidade",
                value: `${formatCents(ctx.pricing.onTimeDiscountCents)} para pagamentos até o vencimento`,
              },
            ]
          : []),
      ],
      paragraphs: [
        info.billingMode === "parcelas-semestre"
          ? "As parcelas são devidas mensalmente dentro do período letivo do semestre contratado, inclusive no mês final de aulas parciais, conforme o cronograma deste contrato."
          : "A mensalidade é devida por competência mensal, durante todo o período de vigência do contrato.",
        lateFeeClause(
          ctx.lateFeeRule,
          info.billingMode === "parcelas-semestre" ? "parcela" : "mensalidade"
        ),
      ],
    },
    ...(pricingPlanSection(ctx) ? [pricingPlanSection(ctx)!] : []),
    ...(installmentScheduleTable(ctx, info)
      ? [
          {
            heading: "Cronograma de parcelas",
            paragraphs: [
              "As parcelas abaixo vencem nas datas indicadas. O desconto de pontualidade vale para pagamentos realizados até o vencimento de cada parcela.",
            ],
            table: installmentScheduleTable(ctx, info)!,
          },
        ]
      : []),
    ...(promoDiscountsSection(ctx) ? [promoDiscountsSection(ctx)!] : []),
    ...contractClausesSections(ctx),
    {
      heading: "5. Das obrigações da CONTRATADA",
      items: [
        "Ministrar as aulas de reforço nos dias e horários combinados, com acompanhamento do desempenho do aluno.",
        "Comunicar ao CONTRATANTE, pelos canais cadastrados, faltas, dificuldades observadas e alterações de horário.",
        "Zelar pela segurança e pelo bem-estar do aluno durante o período de atendimento.",
        `Manter registro das ${chargeNouns(info).plural} e emitir recibos dos pagamentos realizados.`,
      ],
    },
    {
      heading: "6. Das obrigações do CONTRATANTE",
      items: [
        `Efetuar o pagamento da ${chargeNouns(info).singular} até o dia de vencimento de cada mês.`,
        "Comunicar faltas, atrasos e alterações de dados de contato, endereço e saúde do aluno.",
        "Garantir a frequência do aluno às aulas e o acompanhamento das atividades propostas.",
        "Autorizar, por escrito, as pessoas que podem retirar o aluno ao término das aulas.",
      ],
    },
    {
      heading: "7. Da rescisão",
      paragraphs: [
        info.billingMode === "parcelas-semestre"
          ? "O presente contrato poderá ser rescindido por qualquer das partes, mediante aviso prévio mínimo de 15 (quinze) dias. A rescisão não exonera o CONTRATANTE do pagamento das parcelas referentes aos meses até o mês da rescisão, inclusive, bem como de eventuais valores pendentes. No cancelamento antecipado, o período efetivamente utilizado será recalculado conforme a tabela de preços do plano contratado constante neste contrato (seção \"Plano contratado\"), apurando-se o valor da parcela correspondente ao período efetivamente utilizado; a diferença em relação ao valor contratado será cobrada como acerto de rescisão."
          : "O presente contrato poderá ser rescindido por qualquer das partes, mediante aviso prévio mínimo de 15 (quinze) dias. A rescisão não exonera o CONTRATANTE do pagamento das mensalidades referentes às competências até o mês da rescisão, inclusive, bem como de eventuais valores pendentes. No cancelamento antecipado, o período efetivamente utilizado será recalculado conforme a tabela de preços do plano contratado constante neste contrato (seção \"Plano contratado\"), apurando-se a mensalidade correspondente à duração efetivamente utilizada; a diferença em relação ao valor contratado será cobrada como acerto de rescisão.",
      ],
    },
    {
      heading: "8. Disposições gerais",
      paragraphs: [
        "Os dados pessoais do aluno e do responsável serão tratados exclusivamente para a execução deste contrato e para o cuidado e a segurança do aluno, conforme o consentimento registrado e a Política de Privacidade da escola, nos termos da Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018).",
        "Alterações a este contrato somente terão validade quando registradas por escrito e aceitas por ambas as partes.",
      ],
    },
    {
      heading: "9. Do foro",
      paragraphs: [
        `Fica eleito o foro da comarca de ${cityState(ctx.school)} para dirimir quaisquer dúvidas ou controvérsias decorrentes do presente contrato.`,
      ],
    },
  ];

  return {
    ...baseModel(ctx, "contrato", "Contrato de Prestação de Serviços Educacionais"),
    sections,
    signatures: [
      schoolSignature(ctx, "CONTRATADA"),
      guardianSignature(ctx, "CONTRATANTE — responsável pelo aluno"),
      { name: GAP, role: "Testemunha" },
    ],
    footerNote: `Emitido em duas vias de igual teor, uma para cada parte. ${GENERATED_NOTE}`,
  };
}

// ── 2. Ficha de matrícula ─────────────────────────────────────────────────

function buildMatricula(ctx: DocumentContext): DocumentModel {
  const info = infoOf(ctx);
  const student = ctx.student;
  const sections: DocumentSection[] = [
    {
      heading: "Dados do aluno",
      fields: [
        { label: "Nome completo", value: fill(student.name) },
        { label: "Data de nascimento", value: dateShort(student.birthDate) },
        { label: "Série", value: fill(student.grade) },
        { label: "Escola regular", value: fill(student.schoolName) },
        { label: "Turma de reforço", value: fill(ctx.className) },
        { label: "Endereço", value: fill(student.address) },
        { label: "Início do atendimento", value: dateShort(student.supportStartDate) },
      ],
    },
    {
      heading: "Dados do responsável",
      fields: [
        { label: "Nome completo", value: fill(student.guardianName) },
        { label: "Telefone", value: fill(student.phone) },
        { label: "E-mail", value: fill(student.guardianEmail) },
      ],
    },
    {
      heading: "Dados do contrato",
      fields: [
        { label: "Início do contrato", value: dateShort(info.startDate) },
        { label: "Duração", value: capitalize(durationText(info.durationMonths)) },
        {
          label: "Término previsto",
          value: info.endDate ? dateShort(info.endDate) : "Prazo indeterminado",
        },
        { label: "Situação do contrato", value: contractStatusLabel(info.status) },
        {
          label:
            info.billingMode === "parcelas-semestre"
              ? "Valor da parcela"
              : "Mensalidade",
          value: formatCents(student.monthlyPaymentCents),
        },
        { label: "Dia de vencimento", value: `Dia ${student.paymentDay} de cada mês` },
        ...(info.billingMode === "parcelas-semestre" && info.semester
          ? [
              {
                label: "Calendário letivo",
                value: `${info.semester.name} — aulas de ${dateShort(info.semester.startDate)} a ${dateShort(info.semester.endDate)} · ${installmentsLabel(info.installments ?? 0)}`,
              },
            ]
          : []),
        ...(normalizePricingPlan(student.pricingPlan)
          ? [
              {
                label: "Plano contratado",
                value: `${normalizePricingPlan(student.pricingPlan)!.semesterName} · ${normalizePricingPlan(student.pricingPlan)!.level} · ${info.billingMode === "parcelas-semestre" ? installmentsLabel(normalizePricingPlan(student.pricingPlan)!.months) : `${normalizePricingPlan(student.pricingPlan)!.months} ${normalizePricingPlan(student.pricingPlan)!.months === 1 ? "mês" : "meses"}`}`,
              },
            ]
          : []),
        ...normalizePromoDiscounts(student.promotionalDiscounts)
          .filter((discount) => discount.active)
          .map((discount) => ({
            label: `Desconto — ${discount.description}`,
            value: `${promoValueLabel(discount, formatCents)} · ${promoScopeLabel(discount.scope)}`,
          })),
        ...(student.educationLevel
          ? [{ label: "Nível de ensino", value: student.educationLevel }]
          : []),
      ],
    },
    {
      heading: "Saúde (resumo)",
      fields: [
        {
          label: "Alergias",
          value: listText(student.healthProfile?.allergies, "Nenhuma informação registrada"),
        },
        {
          label: "Medicamentos em uso",
          value: listText(student.healthProfile?.medications, "Nenhuma informação registrada"),
        },
      ],
    },
    {
      heading: "Autorizações",
      fields: [
        {
          label: "Tratamento de dados do aluno (LGPD)",
          value: consentLabel(student.guardianDataConsent?.granted),
        },
        {
          label: "Lembretes por WhatsApp",
          value: consentLabel(student.guardianWhatsappConsent?.granted),
        },
        {
          label: "Avisos por e-mail",
          value: consentLabel(student.guardianEmailConsent?.granted),
        },
      ],
    },
    {
      paragraphs: [
        "Declaro, para os devidos fins, que as informações constantes nesta ficha são verdadeiras e comprometo-me a comunicar à escola qualquer alteração de dados de contato, endereço ou saúde do aluno.",
      ],
    },
  ];

  return {
    ...baseModel(ctx, "matricula", "Ficha de Matrícula"),
    sections,
    signatures: [
      guardianSignature(ctx, "Responsável pelo aluno"),
      schoolSignature(ctx, "Escola"),
    ],
    footerNote: GENERATED_NOTE,
  };
}

// ── 3. Ficha de anamnese ──────────────────────────────────────────────────

function buildAnamnese(ctx: DocumentContext): DocumentModel {
  const student = ctx.student;
  const sections: DocumentSection[] = [
    {
      heading: "Identificação",
      fields: [
        { label: "Aluno(a)", value: fill(student.name) },
        { label: "Data de nascimento", value: dateShort(student.birthDate) },
        { label: "Série", value: fill(student.grade) },
        { label: "Escola regular", value: fill(student.schoolName) },
        { label: "Responsável", value: fill(student.guardianName) },
        { label: "Telefone do responsável", value: fill(student.phone) },
      ],
    },
    {
      heading: "Perfil de saúde",
      fields: [
        {
          label: "Alergias",
          value: listText(student.healthProfile?.allergies, "Nenhum(a) registrado(a)"),
        },
        {
          label: "Medicamentos em uso",
          value: listText(student.healthProfile?.medications, "Nenhum(a) registrado(a)"),
        },
      ],
    },
    {
      heading: "Dificuldades e aprendizagem",
      fields: [
        {
          label: "Dificuldade cognitiva",
          value: student.cognitiveDifficulty?.trim()
            ? student.cognitiveDifficulty.trim()
            : "Nenhum(a) registrado(a)",
        },
        {
          label: "Dificuldades escolares",
          value: listText(student.schoolDifficulty, "Nenhum(a) registrado(a)"),
        },
      ],
    },
    {
      heading: "Observações",
      paragraphs: [GAP, GAP],
    },
    {
      heading: "Uso das informações",
      paragraphs: [
        "Os dados acima reproduzem as informações já cadastradas no sistema com o consentimento do responsável, para fins de cuidado, segurança e acompanhamento do aluno, conforme a Política de Privacidade da escola e a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018).",
      ],
    },
  ];

  return {
    ...baseModel(ctx, "anamnese", "Ficha de Anamnese"),
    sections,
    signatures: [guardianSignature(ctx, "Responsável pelo aluno")],
    footerNote: GENERATED_NOTE,
  };
}

// ── 4. Permissão de saída ─────────────────────────────────────────────────

function buildPermissaoSaida(
  ctx: DocumentContext,
  options: DocumentOptions
): DocumentModel {
  const student = ctx.student;
  const provided = (options.authorizedPersons ?? [])
    .map((person) => person.trim())
    .filter(Boolean);
  const items =
    options.authorizedPersons === undefined
      ? [`1. ${fill(student.guardianName)}`]
      : provided.length > 0
        ? provided.map((person, index) => `${index + 1}. ${person}`)
        : [GAP];

  const sections: DocumentSection[] = [
    {
      heading: "Autorização",
      paragraphs: [
        `Eu, ${fill(student.guardianName)}, responsável legal pelo(a) aluno(a) ${fill(student.name)}, autorizo a escola ${fill(ctx.school?.schoolName)} a entregar o aluno, ao término das aulas, às seguintes pessoas:`,
      ],
      items,
    },
    {
      heading: "Validade e compromisso",
      fields: [
        { label: "Validade da autorização", value: fill(options.pickupValidity) },
      ],
      paragraphs: [
        "Comprometo-me a comunicar imediatamente à escola qualquer alteração nesta autorização. A escola não entregará o aluno a pessoa não relacionada acima sem a minha confirmação prévia.",
      ],
    },
  ];

  return {
    ...baseModel(ctx, "permissao-saida", "Permissão de Saída do Aluno"),
    sections,
    signatures: [
      guardianSignature(ctx, "Responsável pelo aluno — autorizante"),
      schoolSignature(ctx, "Escola — ciência"),
    ],
    footerNote: GENERATED_NOTE,
  };
}

// ── 5. Renovação contratual ───────────────────────────────────────────────

function buildRenovacao(ctx: DocumentContext): DocumentModel {
  const info = infoOf(ctx);
  const student = ctx.student;
  const lastRenewal = info.renewals[info.renewals.length - 1];

  const isInstallments = info.billingMode === "parcelas-semestre";
  const renewalSection: DocumentSection = lastRenewal
    ? {
        heading: "Renovação registrada",
        paragraphs: [
          isInstallments
            ? `As partes registram a renovação do contrato acima identificado, realizada em ${dateLong(lastRenewal.renewedAt)}, com o novo período de ${installmentsLabel(lastRenewal.installments ?? lastRenewal.durationMonths ?? 0)}${lastRenewal.semester ? ` no calendário letivo do ${lastRenewal.semester.name} (aulas de ${dateLong(lastRenewal.semester.startDate)} a ${dateLong(lastRenewal.semester.endDate)})` : ""}.`
            : `As partes registram a renovação do contrato acima identificado, realizada em ${dateLong(lastRenewal.renewedAt)}, com acréscimo de ${durationText(lastRenewal.durationMonths)}.`,
        ],
        fields: [
          { label: "Data da renovação", value: dateShort(lastRenewal.renewedAt) },
          {
            label: isInstallments ? "Parcelas do novo período" : "Período acrescentado",
            value: isInstallments
              ? installmentsLabel(
                  lastRenewal.installments ?? lastRenewal.durationMonths ?? 0
                )
              : capitalize(durationText(lastRenewal.durationMonths)),
          },
          {
            label: "Término anterior",
            value: lastRenewal.previousEndDate
              ? dateShort(lastRenewal.previousEndDate)
              : "Prazo indeterminado",
          },
          {
            label: "Novo término",
            value: lastRenewal.newEndDate
              ? dateShort(lastRenewal.newEndDate)
              : "Prazo indeterminado",
          },
        ],
      }
    : {
        heading: "Renovação registrada",
        paragraphs: [
          "Não há renovação registrada para este contrato. Para formalizar a renovação, registre-a na tela do aluno no sistema e gere este documento novamente.",
        ],
      };

  const sections: DocumentSection[] = [
    {
      heading: "Contrato original",
      fields: [
        { label: "Aluno(a)", value: fill(student.name) },
        { label: "Início do contrato", value: dateShort(info.startDate) },
        {
          label: isInstallments ? "Parcelas do período" : "Duração inicial",
          value: isInstallments
            ? installmentsLabel(info.installments ?? 0)
            : capitalize(durationText(info.durationMonths)),
        },
        {
          label: "Término atual",
          value: info.endDate ? dateShort(info.endDate) : "Prazo indeterminado",
        },
        { label: "Situação do contrato", value: contractStatusLabel(info.status) },
      ],
    },
    renewalSection,
    {
      heading: isInstallments ? "Parcela vigente" : "Mensalidade vigente",
      fields: [
        {
          label: isInstallments ? "Valor da parcela" : "Mensalidade",
          value: moneyAndWords(student.monthlyPaymentCents),
        },
        { label: "Dia de vencimento", value: `Dia ${student.paymentDay} de cada mês` },
      ],
      paragraphs: [
        "Permanecem inalteradas as demais cláusulas do contrato original.",
      ],
    },
  ];

  return {
    ...baseModel(ctx, "renovacao", "Renovação Contratual"),
    sections,
    signatures: [
      schoolSignature(ctx, "CONTRATADA"),
      guardianSignature(ctx, "CONTRATANTE — responsável pelo aluno"),
    ],
    footerNote: GENERATED_NOTE,
  };
}

// ── 6. Notificação de inadimplência ───────────────────────────────────────

function buildNotificacaoInadimplencia(
  ctx: DocumentContext,
  options: DocumentOptions
): DocumentModel {
  const student = ctx.student;
  const nouns = chargeNouns(infoOf(ctx));
  const open = openPayments(ctx.payments, ctx.today, ctx.student, ctx.pricing);
  const contactSection: DocumentSection = {
    heading: "Contato para regularização",
    fields: [
      { label: "Telefone da escola", value: fill(ctx.school?.phone) },
      { label: "E-mail da escola", value: fill(ctx.school?.email) },
    ],
  };

  let sections: DocumentSection[];
  if (open.length === 0) {
    sections = [
      {
        paragraphs: [
          `Prezado(a) ${fill(student.guardianName)}, responsável pelo(a) aluno(a) ${fill(student.name)}: na data de emissão deste documento, não há ${nouns.plural} em aberto referentes ao aluno em nosso controle financeiro.`,
          "Agradecemos a pontualidade e permanecemos à disposição para qualquer esclarecimento.",
        ],
      },
      contactSection,
    ];
  } else {
    const requestedDays = options.noticeDeadlineDays;
    const deadlineDays =
      requestedDays !== undefined &&
      Number.isInteger(requestedDays) &&
      requestedDays > 0
        ? requestedDays
        : 10;
    const deadlineDate = addDaysCivil(ctx.today, deadlineDays);
    sections = [
      {
        paragraphs: [
          `Prezado(a) ${fill(student.guardianName)}, responsável pelo(a) aluno(a) ${fill(student.name)}: em nosso controle financeiro constam em aberto as ${nouns.plural} relacionadas abaixo. Solicitamos, respeitosamente, a regularização dos valores, a fim de manter a continuidade do atendimento.`,
        ],
      },
      {
        heading: `${nouns.capitalizedPlural} em aberto`,
        table: openPaymentsTable(ctx, true),
      },
      {
        paragraphs: [
          `Conforme o contrato de prestação de serviços, sobre as ${nouns.plural} pagas após o vencimento incide ${describeLateFee(ctx.lateFeeRule, nouns.singular === "parcela" ? "parcela" : "mensalidade")}. Os valores atualizados acima já consideram a multa aplicável até a data de emissão desta notificação.`,
          `Solicitamos que a regularização seja realizada no prazo de ${deadlineDays} dias, contados da emissão desta notificação, ou seja, até ${dateLong(deadlineDate)}. Caso haja qualquer divergência nos valores, pedimos que entre em contato para conferência.`,
        ],
      },
      contactSection,
      {
        paragraphs: [
          "Se o pagamento já tiver sido realizado, por favor desconsidere esta notificação e, se possível, envie o comprovante para baixa em nosso controle.",
          "Agradecemos a compreensão e permanecemos à disposição.",
        ],
      },
    ];
  }

  return {
    ...baseModel(ctx, "notificacao-inadimplencia", "Notificação de Inadimplência"),
    sections,
    signatures: [
      schoolSignature(ctx, ctx.school?.schoolName?.trim() || "Escola"),
    ],
    footerNote: GENERATED_NOTE,
  };
}

// ── 7. Termo de rescisão ──────────────────────────────────────────────────

/**
 * Seção da taxa de cancelamento do termo de rescisão: registra a
 * regra aplicada e o demonstrativo gravados na rescisão
 * (`contractTerminationFee`). Rescisões antigas, sem o
 * demonstrativo, caem para o recálculo pela tabela.
 */
function terminationFeeSection(
  ctx: DocumentContext,
  terminationDate: CivilDate,
  settlementCharge: MonthlyPaymentProps | undefined
): DocumentSection | null {
  const student = ctx.student;
  const info = infoOf(ctx);
  const fee: TerminationFeeSnapshot | null = normalizeTerminationFee(
    student.contractTerminationFee
  );

  const chargeFields: DocumentSection["fields"] = settlementCharge
    ? [
        {
          label: "Vencimento da taxa",
          value: dateShort(settlementCharge.dueDate),
        },
        {
          label: "Situação da taxa",
          value: settlementCharge.status === "paid" ? "Paga" : "Em aberto",
        },
      ]
    : [{ label: "Vencimento da taxa", value: GAP }];

  if (!fee) {
    // Rescisão anterior ao demonstrativo: recálculo pela tabela.
    const settlement = calculateTerminationSettlement({
      plan: normalizePricingPlan(student.pricingPlan),
      contractStartDate: info.startDate,
      contractEndDate: info.endDate,
      terminatedAt: terminationDate,
      chargedMonthlyCents: student.monthlyPaymentCents,
    });
    if (!settlement) return null;
    return {
      heading: "Recálculo do período utilizado (acerto de rescisão)",
      paragraphs: [
        "Conforme as regras comerciais do plano contratado, o cancelamento antecipado recalcula o período efetivamente utilizado pela tabela de preços:",
      ],
      table: {
        headers: ["Item", "Valor"],
        rows: [
          ["Período contratado", info.billingMode === "parcelas-semestre" ? installmentsLabel(settlement.contractedMonths) : `${settlement.contractedMonths} ${settlement.contractedMonths === 1 ? "mês" : "meses"}`],
          ["Período utilizado", info.billingMode === "parcelas-semestre" ? installmentsLabel(settlement.usedMonths) : `${settlement.usedMonths} ${settlement.usedMonths === 1 ? "mês" : "meses"}`],
          [info.billingMode === "parcelas-semestre" ? "Parcela cobrada no contrato" : "Mensalidade cobrada no contrato", formatCents(settlement.chargedMonthlyCents)],
          [info.billingMode === "parcelas-semestre" ? "Parcela do período utilizado (tabela)" : "Mensalidade do período utilizado (tabela)", formatCents(settlement.usedMonthlyCents)],
          [info.billingMode === "parcelas-semestre" ? "Diferença por parcela" : "Diferença mensal", formatCents(settlement.monthlyDifferenceCents)],
        ],
        total: {
          label: `Acerto (${settlement.usedMonths} × ${formatCents(settlement.monthlyDifferenceCents)})`,
          value: formatCents(settlement.amountCents),
        },
      },
      fields: chargeFields,
    };
  }

  const isInstallments = info.billingMode === "parcelas-semestre";
  const monthsLabel = (months: number) =>
    isInstallments
      ? installmentsLabel(months)
      : `${months} ${months === 1 ? "mês" : "meses"}`;

  if (fee.rule === "sem-taxa" || fee.amountCents <= 0) {
    return {
      heading: "Taxa de cancelamento",
      paragraphs: [
        fee.rule === "sem-taxa"
          ? "Conforme a regra de cancelamento aplicada nesta rescisão (sem taxa de cancelamento), nenhum valor é devido a título de taxa de cancelamento."
          : "Não é devida taxa de cancelamento nesta rescisão, conforme o demonstrativo abaixo.",
      ],
      fields: [
        {
          label: "Regra aplicada",
          value: CANCELLATION_RULE_LABELS[fee.rule],
        },
        { label: "Período utilizado", value: monthsLabel(fee.usedMonths) },
        { label: "Taxa de cancelamento", value: formatCents(0) },
      ],
    };
  }

  const rows: string[][] = [
    ["Regra aplicada", CANCELLATION_RULE_LABELS[fee.rule]],
    ["Período utilizado", monthsLabel(fee.usedMonths)],
  ];
  if (fee.contractedMonths !== null) {
    rows.push(["Período contratado", monthsLabel(fee.contractedMonths)]);
  }
  if (fee.rule === "tabela") {
    rows.push(
      [isInstallments ? "Parcela cobrada no contrato" : "Mensalidade cobrada no contrato", formatCents(fee.chargedMonthlyCents)],
      [
        isInstallments
          ? "Parcela do período utilizado (tabela)"
          : "Mensalidade do período utilizado (tabela)",
        formatCents(fee.usedMonthlyCents ?? 0),
      ],
      [isInstallments ? "Diferença por parcela" : "Diferença mensal", formatCents(fee.monthlyDifferenceCents ?? 0)]
    );
  } else if (fee.rule === "percentual-restante") {
    rows.push(
      [isInstallments ? "Parcelas restantes" : "Meses restantes", monthsLabel(fee.remainingMonths ?? 0)],
      [
        "Valor restante do contrato",
        formatCents(fee.remainingValueCents ?? 0),
      ],
      [
        "Percentual aplicado",
        `${((fee.percentBps ?? 0) / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`,
      ]
    );
  } else if (fee.rule === "fixa") {
    rows.push(["Taxa fixa", formatCents(fee.fixedCents ?? fee.amountCents)]);
  } else if (fee.rule === "manual") {
    rows.push([
      "Valor definido na rescisão",
      formatCents(fee.manualCents ?? fee.amountCents),
    ]);
  }

  return {
    heading: "Taxa de cancelamento",
    paragraphs: [
      "O cancelamento antecipado observa a regra de cancelamento aplicada nesta rescisão, demonstrada a seguir. O valor é devido como cobrança própria no controle financeiro da escola:",
    ],
    table: {
      headers: ["Item", "Valor"],
      rows,
      total: {
        label: "Taxa de cancelamento",
        value: formatCents(fee.amountCents),
      },
    },
    fields: chargeFields,
  };
}


function buildRescisao(
  ctx: DocumentContext,
  options: DocumentOptions
): DocumentModel {
  const info = infoOf(ctx);
  const student = ctx.student;
  const terminationDate = options.terminationDate ?? info.terminatedAt ?? ctx.today;
  const reason = options.terminationReason ?? info.terminationReason;
  const open = openPayments(ctx.payments, ctx.today, ctx.student, ctx.pricing);
  const termParts = parseCivilDate(terminationDate);
  const termCompetence = termParts
    ? competenceLabel(termParts.month, termParts.year)
    : GAP;

  const nouns = chargeNouns(info);
  const financialSection: DocumentSection =
    open.length > 0
      ? {
          heading: "Situação financeira",
          paragraphs: [
            `Na data da rescisão, constam em aberto as seguintes ${nouns.plural}, que permanecem devidas:`,
          ],
          table: openPaymentsTable(ctx, false),
        }
      : {
          heading: "Situação financeira",
          paragraphs: [
            `Não constam ${nouns.plural} em aberto no controle financeiro referentes ao aluno. As partes declaram quitadas as obrigações financeiras decorrentes do contrato até a data da rescisão.`,
          ],
        };

  const settlementCharge = ctx.payments.find(
    (payment) =>
      payment.kind === "acerto-rescisao" &&
      payment.settlement?.terminationDate === terminationDate
  );
  const feeSection = terminationFeeSection(
    ctx,
    terminationDate,
    settlementCharge
  );

  const sections: DocumentSection[] = [
    partiesSections(ctx),
    {
      heading: "Da rescisão",
      fields: [
        { label: "Data da rescisão", value: dateLong(terminationDate) },
        { label: "Motivo", value: fill(reason) },
        { label: "Contrato iniciado em", value: dateShort(info.startDate) },
      ],
      paragraphs: [
        `Pelo presente termo, fica rescindido o contrato de prestação de serviços educacionais referente ao(à) aluno(a) ${fill(student.name)}, a partir da data acima indicada.`,
      ],
    },
    ...(feeSection ? [feeSection] : []),
    financialSection,
    {
      heading: "Efeitos",
      paragraphs: [
        `A cobrança de ${nouns.plural} encerra-se no mês da rescisão (${termCompetence}), não sendo devidas ${nouns.plural} de competências posteriores. Permanecem devidos apenas os valores referentes às competências até o mês da rescisão, inclusive.`,
      ],
    },
  ];

  return {
    ...baseModel(ctx, "rescisao", "Termo de Rescisão"),
    sections,
    signatures: [
      schoolSignature(ctx, "CONTRATADA"),
      guardianSignature(ctx, "CONTRATANTE — responsável pelo aluno"),
    ],
    footerNote: GENERATED_NOTE,
  };
}

// ── 8. Recibo de pagamento ────────────────────────────────────────────────

function buildRecibo(
  ctx: DocumentContext,
  options: DocumentOptions
): DocumentModel {
  const student = ctx.student;
  const paid = receiptPayments(ctx.payments);
  const selected = options.receiptPaymentId
    ? paid.find((payment) => payment.id === options.receiptPaymentId)
    : paid[0];

  let sections: DocumentSection[];
  if (!selected) {
    sections = [
      {
        paragraphs: [
          options.receiptPaymentId
            ? "O pagamento indicado não foi localizado entre os pagamentos registrados para este aluno."
            : `Não há pagamentos registrados para o(a) aluno(a) ${fill(student.name)} até a data de emissão deste documento.`,
        ],
      },
    ];
  } else {
    const paidCents = selected.paidValueCents ?? selected.expectedValueCents;
    const isSettlement = selected.kind === "acerto-rescisao";
    const installment = isSettlement
      ? null
      : installmentInfoFor(
          student,
          student.supportStartDate,
          selected.month,
          selected.year,
          ctx.pricing
        );
    const installmentText =
      selected.installmentIndex && selected.installmentTotal
        ? `parcela ${selected.installmentIndex} de ${selected.installmentTotal}`
        : installment
          ? `parcela ${installment.index} de ${installment.total}`
          : null;
    const promoApplied = selected.promoDiscountsApplied ?? [];
    const reference = isSettlement
      ? "ao acerto de rescisão do contrato de reforço escolar"
      : installmentText
        ? `à ${installmentText} (${competenceLabel(selected.month, selected.year)}) do contrato de reforço escolar`
        : `à mensalidade de ${competenceLabel(selected.month, selected.year)} do contrato de reforço escolar`;
    sections = [
      {
        heading: "Recebimento",
        paragraphs: [
          `Recebemos de ${fill(student.guardianName)}, responsável pelo(a) aluno(a) ${fill(student.name)}, a importância de ${moneyAndWords(paidCents)}, referente ${reference}.`,
        ],
        fields: [
          {
            label: "Competência",
            value: isSettlement
              ? "Acerto de rescisão"
              : installmentText
                ? `${capitalize(installmentText)} — ${competenceLabel(selected.month, selected.year)}`
                : capitalize(competenceLabel(selected.month, selected.year)),
          },
          ...((selected.discountCents && selected.discountCents > 0) ||
          promoApplied.length > 0
            ? [
                {
                  label: installmentText ? "Valor da parcela" : "Mensalidade",
                  value: formatCents(selected.expectedValueCents),
                },
                ...promoApplied.map((item) => ({
                  label: `Desconto — ${item.description}`,
                  value: `− ${formatCents(item.amountCents)}`,
                })),
                ...(selected.discountCents && selected.discountCents > 0
                  ? [
                      {
                        label: "Desconto de pontualidade",
                        value: `− ${formatCents(selected.discountCents)}`,
                      },
                    ]
                  : []),
              ]
            : []),
          { label: "Valor recebido", value: formatCents(paidCents) },
          {
            label: "Valor por extenso",
            value: isValidCents(paidCents) ? amountInWords(paidCents) : GAP,
          },
          {
            label: "Data do pagamento",
            value: selected.paidAtDate ? dateLong(selected.paidAtDate) : GAP,
          },
          {
            label: "Forma de pagamento",
            value: selected.paymentMethod
              ? PAYMENT_METHOD_LABELS[selected.paymentMethod]
              : fill(options.paymentMethod ?? selected.notes),
          },
          { label: "Recebido por", value: schoolSignature(ctx, "").name },
        ],
      },
      {
        paragraphs: [
          isSettlement
            ? "Damos plena e geral quitação do acerto de rescisão acima indicado."
            : "Damos plena e geral quitação da mensalidade referente à competência acima indicada.",
        ],
      },
    ];
  }

  return {
    ...baseModel(ctx, "recibo", "Recibo de Pagamento"),
    sections,
    signatures: [schoolSignature(ctx, "Recebido por")],
    footerNote: GENERATED_NOTE,
  };
}
