"use client";

import { AlertCircle, Loader2, RotateCcw } from "lucide-react";

/**
 * Estado de erro de leitura: diz o que falhou em linguagem do
 * usuário e oferece "Tentar novamente" — sem tela em branco.
 */

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retrying?: boolean;
}

export default function ErrorState({
  title = "Não foi possível carregar",
  message,
  onRetry,
  retrying = false,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center text-center py-12 px-4"
    >
      <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mb-4">
        <AlertCircle className="w-8 h-8 text-red-600" aria-hidden="true" />
      </div>
      <h3 className="text-lg font-medium text-slate-800 mb-2">{title}</h3>
      <p className="text-slate-600 mb-6 max-w-md">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          aria-busy={retrying || undefined}
          className="inline-flex items-center gap-2 min-h-11 px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium disabled:opacity-50"
        >
          {retrying ? (
            <Loader2
              className="w-4 h-4 animate-spin motion-reduce:animate-none"
              aria-hidden="true"
            />
          ) : (
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
          )}
          {retrying ? "Tentando novamente…" : "Tentar novamente"}
        </button>
      )}
    </div>
  );
}
