"use client";

/**
 * Skeletons de carregamento: ocupam o lugar do conteúdo enquanto os
 * dados chegam, com role=status para leitores de tela. Animação
 * respeita prefers-reduced-motion.
 */

export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse motion-reduce:animate-none bg-slate-200 rounded-lg ${className}`}
    />
  );
}

function LoadingRegion({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div role="status" aria-label={label}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Grade de cartões (alunos/turmas) em carregamento. */
export function CardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <LoadingRegion label="Carregando lista…">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {Array.from({ length: count }).map((_, i) => (
          <div
            key={i}
            className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4"
          >
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-4 w-3/5" />
            <div className="flex gap-2 pt-2">
              <Skeleton className="h-11 flex-1" />
              <Skeleton className="h-11 flex-1" />
            </div>
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

/** Linhas de lista (financeiro) em carregamento. */
export function RowsSkeleton({ count = 5 }: { count?: number }) {
  return (
    <LoadingRegion label="Carregando lista…">
      <div className="divide-y divide-slate-100 px-2 py-2">
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 p-4">
            <Skeleton className="w-9 h-9 rounded-xl shrink-0" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3 w-1/5" />
            </div>
            <Skeleton className="h-6 w-20 rounded-full shrink-0" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

/** Blocos de texto (anotações/histórico) em carregamento. */
export function ListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <LoadingRegion label="Carregando…">
      <div className="space-y-3">
        {Array.from({ length: count }).map((_, i) => (
          <div
            key={i}
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-2"
          >
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/4" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}

/** Cartões de estatística em carregamento. */
export function StatCardsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <LoadingRegion label="Carregando resumo…">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: count }).map((_, i) => (
          <div
            key={i}
            className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
          >
            <Skeleton className="w-10 h-10 rounded-xl" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-7 w-2/3" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}
