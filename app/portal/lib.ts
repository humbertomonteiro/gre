/**
 * Utilitários de cliente do portal: chamadas às rotas de API
 * (o navegador nunca lê o Firestore diretamente) e formatações.
 */

export async function portalFetch<T>(path: string): Promise<T> {
  const response = await fetch(path, { credentials: "same-origin" });
  const data = (await response.json().catch(() => null)) as
    | (T & { error?: string })
    | null;
  if (!response.ok) {
    const error = new Error(
      data?.error ?? "Não foi possível carregar. Tente novamente."
    ) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return data as T;
}

export function formatDateBR(civil: string | null | undefined): string {
  if (!civil) return "—";
  const [year, month, day] = civil.slice(0, 10).split("-");
  if (!year || !month || !day) return civil;
  return `${day}/${month}/${year}`;
}

export function formatDateTimeBR(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export const MONTH_LABELS = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

export function competenceLabel(month: number, year: number): string {
  return `${MONTH_LABELS[month - 1] ?? month}/${year}`;
}
