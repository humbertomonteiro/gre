/**
 * Tipos compartilhados da Área do Responsável (portal).
 *
 * Este arquivo é importado tanto pelo servidor quanto pelas páginas
 * do portal — por isso contém apenas tipos e constantes simples,
 * sem nenhuma dependência de Node ou do Firebase.
 */

/** Nome do cookie de sessão do portal (httpOnly, assinado no servidor). */
export const PORTAL_SESSION_COOKIE = "gre-portal-session";

/** Validade do link mágico enviado por e-mail. */
export const PORTAL_TOKEN_TTL_MS = 30 * 60 * 1000;

/** Validade da sessão do portal após abrir o link. */
export const PORTAL_SESSION_TTL_MS = 2 * 60 * 60 * 1000;

/** Limite de pedidos de link por janela (por e-mail e por IP). */
export const PORTAL_LINK_RATE_LIMIT = 5;
export const PORTAL_LINK_RATE_WINDOW_MS = 15 * 60 * 1000;

/** Resposta genérica do pedido de link — nunca revela se o e-mail existe. */
export const PORTAL_GENERIC_LINK_MESSAGE =
  "Se o e-mail estiver cadastrado, você receberá um link de acesso em alguns instantes. Verifique também a caixa de spam.";

export interface PortalStudentSummary {
  id: string;
  name: string;
  grade: string;
  className: string | null;
  classTime: string | null;
  /** Início do atendimento (data civil). */
  supportStartDate: string;
  /** Pré-matrícula: o atendimento ainda não começou. */
  notStarted: boolean;
}

/** Tabela de preços do plano contratado, para a família conferir. */
export interface PortalPricingPlanView {
  semesterName: string;
  level: string;
  /** Duração contratada (meses) — a faixa destacada na tabela. */
  months: number;
  /** Mensalidade cobrada do aluno (centavos). */
  chargedMonthlyCents: number;
  /** Mensalidade da tabela para a duração contratada (centavos). */
  tableMonthlyCents: number;
  /** A mensalidade cobrada veio da tabela (sem ajuste manual). */
  fromTable: boolean;
  /** Desconto de pontualidade vigente (centavos). */
  onTimeDiscountCents: number;
  /** Tabela completa do nível/semestre do aluno. */
  tiers: Array<{ months: number; monthlyCents: number; onTimeCents: number }>;
}

export interface PortalContractView {
  /** Início do atendimento/contrato (data civil). */
  startDate: string;
  /** Término do contrato quando houver duração definida; null = vigente/indefinido. */
  endDate: string | null;
  /** Status legível: "Vigente", "Vencido", "Rescindido" ou "Inicia em jan/2027". */
  statusLabel: string;
  /** Pré-matrícula: o contrato ainda não começou. */
  notStarted: boolean;
  monthlyPaymentCents: number;
  paymentDay: number;
  /** Plano de preços contratado (tabela), quando houver. */
  pricingPlan: PortalPricingPlanView | null;
  /** Cobrança por parcelas do semestre letivo. */
  isInstallments: boolean;
  /** Calendário letivo do semestre (modo parcelas). */
  semester: {
    name: string;
    startDate: string;
    endDate: string;
    note: string;
  } | null;
  /** Nº de parcelas do período vigente (modo parcelas). */
  installments: number | null;
  /** Descontos promocionais concedidos, com descrição e escopo. */
  promoDiscounts: Array<{ description: string; valueLabel: string; scopeLabel: string }>;
}

export interface PortalPaymentView {
  id: string;
  month: number;
  year: number;
  dueDate: string;
  expectedValueCents: number;
  /** Valor devido hoje (com multa, quando atrasado). */
  amountDueCents: number;
  paidValueCents: number | null;
  paidAtDate: string | null;
  status: "paid" | "pending" | "overdue" | "scheduled";
  statusLabel: string;
  daysLate: number;
  /** Desconto de pontualidade disponível enquanto em dia (centavos). */
  onTimeDiscountCents: number;
  /** Desconto de pontualidade concedido no pagamento (centavos). */
  discountCents: number;
  /** "Parcela 3 de 7" no modo parcelas (null em mensalidades). */
  installmentLabel: string | null;
  /** Descontos promocionais da parcela, com descrição. */
  promoDiscounts: Array<{ description: string; amountCents: number }>;
  /** Total dos descontos promocionais (centavos). */
  promoDiscountCents: number;
  /** Valor líquido após os descontos promocionais (centavos). */
  netValueCents: number;
  /** Cobrança de acerto de rescisão. */
  isSettlementCharge: boolean;
  /** Rótulo da cobrança (ex.: "Acerto de rescisão"). */
  label: string | null;
}

export interface PortalPublicationView {
  id: string;
  kind: "comunicado" | "relatorio";
  title: string;
  body: string;
  publishedAt: string;
  scopeLabel: string;
}

export interface PortalStudentDetail {
  student: PortalStudentSummary;
  guardianName: string;
  schoolName: string;
  contract: PortalContractView;
  payments: PortalPaymentView[];
  publications: PortalPublicationView[];
  /** Totais para o resumo financeiro da família. */
  totals: {
    openCents: number;
    overdueCents: number;
    paidCents: number;
  };
}

export interface PortalSessionView {
  guardianEmail: string;
  students: PortalStudentSummary[];
}

export interface PortalAdminStatus {
  enabled: boolean;
  guardianEmail: string | null;
  lastAccessAt: string | null;
  recentAccess: Array<{ action: string; at: string }>;
}

export interface PortalAdminPublication {
  id: string;
  kind: "comunicado" | "relatorio";
  title: string;
  body: string;
  publishedAt: string;
  studentId: string | null;
  classId: string | null;
}
