"use client";

import { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";

/**
 * Botão de ação com estado de envio: desabilitado + indicador
 * girando + aria-busy enquanto salva, alvo de toque ≥ 44px.
 * Previne duplo envio.
 */

type Variant = "primary" | "danger" | "secondary";

const VARIANT_CLASSES: Record<Variant, string> = {
  primary: "bg-blue-600 text-white hover:bg-blue-700",
  danger: "bg-red-600 text-white hover:bg-red-700",
  secondary:
    "bg-white border border-slate-500 text-slate-700 hover:bg-slate-50",
};

interface SubmitButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  loading?: boolean;
  loadingLabel?: string;
  variant?: Variant;
  children: ReactNode;
}

export default function SubmitButton({
  loading = false,
  loadingLabel = "Salvando...",
  variant = "primary",
  disabled,
  className = "",
  children,
  ...rest
}: SubmitButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 rounded-lg text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {loading ? (
        <>
          <Loader2
            className="w-4 h-4 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
          {loadingLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
}
