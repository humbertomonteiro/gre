import { StudentPaymentView } from "./monthlyPaymentView";

/**
 * Busca, filtros, ordenação e resumo da tela Financeiro —
 * funções puras sobre as visões do mês, testáveis sem UI.
 */

export type FinanceStatusFilter =
  | "all"
  | "pending"
  | "overdue"
  | "paid"
  | "future"
  | "acerto";

export type FinanceSort = "vencimento" | "nome" | "valor";

export interface FinanceListFilters {
  /** Texto de busca (nome do aluno; ignora acentos e caixa). */
  query: string;
  status: FinanceStatusFilter;
  /** Id da turma, "sem-turma" ou null (todas). */
  classId: string | null;
  sort: FinanceSort;
}

export const NO_CLASS_FILTER = "sem-turma";

/** Normaliza texto para busca: minúsculas, sem acentos, espaços simples. */
export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** A busca casa com o nome do aluno? (todos os termos precisam aparecer) */
export function matchesStudentSearch(
  studentName: string,
  query: string
): boolean {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return true;
  const normalizedName = normalizeSearchText(studentName);
  return normalizedQuery
    .split(" ")
    .every((term) => normalizedName.includes(term));
}

function matchesStatus(
  view: StudentPaymentView,
  status: FinanceStatusFilter
): boolean {
  if (status === "all") return true;
  if (status === "acerto") return view.isSettlementCharge;
  return view.computedStatus === status;
}

function matchesClass(view: StudentPaymentView, classId: string | null): boolean {
  if (classId === null) return true;
  if (classId === NO_CLASS_FILTER) return !view.student.classId;
  return view.student.classId === classId;
}

function compareViews(sort: FinanceSort) {
  return (a: StudentPaymentView, b: StudentPaymentView): number => {
    if (sort === "nome") {
      return (
        normalizeSearchText(a.student.name).localeCompare(
          normalizeSearchText(b.student.name),
          "pt-BR"
        ) || Number(a.isSettlementCharge) - Number(b.isSettlementCharge)
      );
    }
    if (sort === "valor") {
      return (
        b.amountDueCents - a.amountDueCents ||
        normalizeSearchText(a.student.name).localeCompare(
          normalizeSearchText(b.student.name),
          "pt-BR"
        )
      );
    }
    // Vencimento: mais próximo primeiro; acerto depois da
    // mensalidade do mesmo aluno no mesmo dia.
    return (
      a.dueDate.localeCompare(b.dueDate) ||
      normalizeSearchText(a.student.name).localeCompare(
        normalizeSearchText(b.student.name),
        "pt-BR"
      ) ||
      Number(a.isSettlementCharge) - Number(b.isSettlementCharge)
    );
  };
}

/** Aplica busca + filtros + ordenação às visões do mês. */
export function filterFinanceViews(
  views: StudentPaymentView[],
  filters: FinanceListFilters
): StudentPaymentView[] {
  return views
    .filter(
      (view) =>
        matchesStudentSearch(view.student.name, filters.query) &&
        matchesStatus(view, filters.status) &&
        matchesClass(view, filters.classId)
    )
    .sort(compareViews(filters.sort));
}

export interface FinanceMonthSummary {
  /** Soma dos valores esperados das cobranças do mês (dentro do contrato). */
  previstoCents: number;
  /** Soma do que foi efetivamente pago. */
  recebidoCents: number;
  /** Em aberto em dia (já com o desconto de pontualidade). */
  abertoCents: number;
  /** Em atraso (já com a multa). */
  atrasadoCents: number;
  /** Descontos de pontualidade concedidos nos pagamentos do mês. */
  descontosCents: number;
  /** Quantidade de cobranças atrasadas. */
  atrasadosCount: number;
}

/**
 * Resumo do mês a partir das visões dentro do contrato (o acerto
 * de rescisão conta como cobrança devida). Valores previstos de
 * meses futuros entram em `previstoCents`/`abertoCents`.
 */
export function summarizeFinanceMonth(
  views: StudentPaymentView[]
): FinanceMonthSummary {
  const inContract = views.filter((view) => view.inContract);
  let previstoCents = 0;
  let recebidoCents = 0;
  let abertoCents = 0;
  let atrasadoCents = 0;
  let descontosCents = 0;
  let atrasadosCount = 0;

  for (const view of inContract) {
    previstoCents += view.expectedValueCents;
    if (view.computedStatus === "paid") {
      recebidoCents += view.payment?.paidValueCents ?? view.expectedValueCents;
      // Descontos concedidos: pontualidade + promocionais.
      descontosCents +=
        (view.payment?.discountCents ?? 0) +
        (view.payment?.promoDiscountCents ?? 0);
    } else if (view.computedStatus === "overdue") {
      atrasadoCents += view.amountDueCents;
      atrasadosCount += 1;
    } else if (
      view.computedStatus === "pending" ||
      view.computedStatus === "future"
    ) {
      abertoCents += view.amountDueCents;
    }
  }

  return {
    previstoCents,
    recebidoCents,
    abertoCents,
    atrasadoCents,
    descontosCents,
    atrasadosCount,
  };
}

/** Contagens por filtro de status (para os chips da tela). */
export function financeStatusCounts(
  views: StudentPaymentView[]
): Record<FinanceStatusFilter, number> {
  const inContract = views.filter((view) => view.inContract);
  return {
    all: inContract.length,
    pending: inContract.filter((v) => v.computedStatus === "pending").length,
    overdue: inContract.filter((v) => v.computedStatus === "overdue").length,
    paid: inContract.filter((v) => v.computedStatus === "paid").length,
    future: inContract.filter((v) => v.computedStatus === "future").length,
    acerto: inContract.filter((v) => v.isSettlementCharge).length,
  };
}
