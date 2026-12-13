/**
 * Fila de toasts (lógica pura, sem React): adicionar, remover e
 * limitar a quantidade visível. O componente de toast consome estas
 * funções; os testes unitários cobrem o comportamento da fila.
 */

export type ToastType = "success" | "error" | "info";

export interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
}

export const MAX_TOASTS = 4;

export const TOAST_DURATION_MS: Record<ToastType, number> = {
  success: 5000,
  info: 5000,
  error: 8000,
};

let nextId = 1;

export function createToast(type: ToastType, message: string): ToastItem {
  return { id: nextId++, type, message };
}

/**
 * Adiciona um toast ao fim da fila. Mensagens idênticas consecutivas
 * não são duplicadas (ex.: duplo clique em salvar). Acima do limite,
 * os mais antigos saem primeiro.
 */
export function enqueueToast(
  queue: ToastItem[],
  toast: ToastItem
): ToastItem[] {
  const last = queue[queue.length - 1];
  if (last && last.type === toast.type && last.message === toast.message) {
    return queue;
  }
  const next = [...queue, toast];
  return next.length > MAX_TOASTS ? next.slice(next.length - MAX_TOASTS) : next;
}

export function dismissToast(queue: ToastItem[], id: number): ToastItem[] {
  return queue.filter((t) => t.id !== id);
}
