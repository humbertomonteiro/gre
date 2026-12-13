"use client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import {
  createToast,
  dismissToast,
  enqueueToast,
  ToastItem,
  ToastType,
  TOAST_DURATION_MS,
} from "@/app/lib/toastQueue";

/**
 * Sistema de feedback por toasts: sucesso (role=status), informação
 * (role=status) e erro (role=alert). Leitores de tela anunciam cada
 * aviso; o botão de fechar tem alvo de toque de 44px.
 */

interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastApi | undefined>(undefined);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}

const TYPE_STYLES: Record<
  ToastType,
  { container: string; icon: React.ReactNode }
> = {
  success: {
    container: "bg-green-50 border-green-300 text-green-800",
    icon: <CheckCircle2 className="w-5 h-5 text-green-700 shrink-0" aria-hidden="true" />,
  },
  error: {
    container: "bg-red-50 border-red-300 text-red-800",
    icon: <AlertCircle className="w-5 h-5 text-red-700 shrink-0" aria-hidden="true" />,
  },
  info: {
    container: "bg-blue-50 border-blue-300 text-blue-800",
    icon: <Info className="w-5 h-5 text-blue-700 shrink-0" aria-hidden="true" />,
  },
};

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastItem;
  onDismiss: (id: number) => void;
}) {
  const styles = TYPE_STYLES[toast.type];
  return (
    <div
      role={toast.type === "error" ? "alert" : "status"}
      className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-lg animate-toast-in ${styles.container}`}
    >
      {styles.icon}
      <p className="flex-1 text-sm font-medium leading-snug pt-0.5">
        {toast.message}
      </p>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Fechar aviso"
        className="flex items-center justify-center min-w-11 min-h-11 -my-1 -mr-2 rounded-lg hover:bg-black/5 transition-colors shrink-0"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => dismissToast(prev, id));
    const timer = timers.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const push = useCallback(
    (type: ToastType, message: string) => {
      const toast = createToast(type, message);
      setToasts((prev) => {
        const next = enqueueToast(prev, toast);
        // Se a fila descartou toasts antigos, limpa os timers deles.
        const kept = new Set(next.map((t) => t.id));
        for (const [id, timer] of timers.current) {
          if (!kept.has(id)) {
            clearTimeout(timer);
            timers.current.delete(id);
          }
        }
        return next;
      });
      const timer = setTimeout(
        () => dismiss(toast.id),
        TOAST_DURATION_MS[type]
      );
      timers.current.set(toast.id, timer);
    },
    [dismiss]
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const timer of map.values()) clearTimeout(timer);
      map.clear();
    };
  }, []);

  const api: ToastApi = {
    success: (message) => push("success", message),
    error: (message) => push("error", message),
    info: (message) => push("info", message),
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="off"
        className="pointer-events-none fixed z-[100] flex flex-col gap-2 inset-x-4 bottom-4 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-96"
      >
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
