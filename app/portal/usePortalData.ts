"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { portalFetch } from "./lib";

interface PortalDataState<T> {
  data: T | null;
  error: string | null;
  /** 403 vira mensagem própria de vínculo; 401 redireciona ao login. */
  forbidden: boolean;
  reload: () => void;
}

/**
 * Carrega dados de uma rota do portal no padrão da casa (efeito
 * assíncrono com cancelamento). Sessão expirada (401) volta para a
 * tela de entrada pedindo um novo link.
 */
export function usePortalData<T>(path: string): PortalDataState<T> {
  const router = useRouter();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [nonce, setNonce] = useState(0);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await portalFetch<T>(path);
        if (cancelled) return;
        setData(result);
        setError(null);
        setForbidden(false);
      } catch (err) {
        if (cancelled) return;
        const status = (err as Error & { status?: number }).status;
        if (status === 401) {
          router.replace("/portal?erro=link");
          return;
        }
        setForbidden(status === 403);
        setError(
          err instanceof Error ? err.message : "Não foi possível carregar."
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [path, nonce, router]);

  return { data, error, forbidden, reload };
}
