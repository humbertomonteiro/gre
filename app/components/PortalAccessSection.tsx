"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, KeyRound, Megaphone, Send, Trash2 } from "lucide-react";
import { makeAuthProvider } from "@/core/main/factories/auth/makeAuthProvider";
import { useToast } from "./feedback/Toast";
import { ListSkeleton } from "./feedback/Skeleton";
import ErrorState from "./feedback/ErrorState";
import { inputClassName } from "./ui/FormField";
import type {
  PortalAdminPublication,
  PortalAdminStatus,
} from "@/core/application/portal/portalTypes";

interface PortalAccessSectionProps {
  studentId: string;
  studentName: string;
  classId: string;
  className?: string;
}

const ACTION_LABELS: Record<string, string> = {
  link_solicitado: "Link solicitado",
  acesso: "Acesso realizado",
  visualizacao: "Visualizou o aluno",
};

/**
 * Gestão da Área do Responsável no detalhe do aluno: habilitar ou
 * desabilitar o acesso, enviar/copiar o link mágico, revogar
 * sessões, ver o último acesso e publicar comunicados/relatórios
 * (para este aluno ou para a turma dele).
 */
export default function PortalAccessSection({
  studentId,
  studentName,
  classId,
  className,
}: PortalAccessSectionProps) {
  const toast = useToast();
  const [status, setStatus] = useState<PortalAdminStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState<string | null>(null);

  const [publications, setPublications] = useState<PortalAdminPublication[]>(
    []
  );
  const [pubKind, setPubKind] = useState<"comunicado" | "relatorio">(
    "comunicado"
  );
  const [pubScope, setPubScope] = useState<"aluno" | "turma">("aluno");
  const [pubTitle, setPubTitle] = useState("");
  const [pubBody, setPubBody] = useState("");
  const [publishing, setPublishing] = useState(false);

  const adminFetch = useCallback(
    async (path: string, init?: RequestInit) => {
      const idToken = await makeAuthProvider().getIdToken();
      if (!idToken) throw new Error("Sessão expirada. Faça login novamente.");
      const response = await fetch(path, {
        ...init,
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json",
          ...(init?.headers ?? {}),
        },
      });
      const data = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        throw new Error(data?.error ?? "Não foi possível concluir a ação.");
      }
      return data;
    },
    []
  );

  const load = useCallback(async () => {
    try {
      const [statusData, pubsData] = await Promise.all([
        adminFetch(`/api/portal/admin/students/${studentId}`),
        adminFetch(`/api/portal/admin/publications`),
      ]);
      setStatus(statusData as unknown as PortalAdminStatus);
      const all = (
        pubsData as unknown as { publications: PortalAdminPublication[] }
      ).publications;
      setPublications(
        all.filter(
          (pub) => pub.studentId === studentId || pub.classId === classId
        )
      );
      setLoadError(null);
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : "Não foi possível carregar."
      );
    }
  }, [adminFetch, studentId, classId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [statusData, pubsData] = await Promise.all([
          adminFetch(`/api/portal/admin/students/${studentId}`),
          adminFetch(`/api/portal/admin/publications`),
        ]);
        if (cancelled) return;
        setStatus(statusData as unknown as PortalAdminStatus);
        const all = (
          pubsData as unknown as { publications: PortalAdminPublication[] }
        ).publications;
        setPublications(
          all.filter(
            (pub) => pub.studentId === studentId || pub.classId === classId
          )
        );
        setLoadError(null);
      } catch (error) {
        if (cancelled) return;
        setLoadError(
          error instanceof Error ? error.message : "Não foi possível carregar."
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [adminFetch, studentId, classId]);

  const runAction = async (action: string) => {
    if (busyAction) return;
    setBusyAction(action);
    try {
      const data = await adminFetch(
        `/api/portal/admin/students/${studentId}`,
        { method: "POST", body: JSON.stringify({ action }) }
      );
      if (action === "copy-link") {
        const link = (data as unknown as { link: string }).link;
        setCopiedLink(link);
        try {
          await navigator.clipboard.writeText(link);
          toast.success("Link copiado. Ele vale por 30 minutos e só pode ser usado uma vez.");
        } catch {
          toast.success("Link gerado. Copie o endereço exibido abaixo.");
        }
      } else if (action === "send-link") {
        toast.success("Link de acesso enviado por e-mail ao responsável.");
        await load();
      } else {
        setStatus(data as unknown as PortalAdminStatus);
        setCopiedLink(null);
        toast.success(
          action === "enable"
            ? "Acesso do responsável habilitado."
            : action === "disable"
              ? "Acesso desabilitado. Sessões abertas foram encerradas."
              : "Links e sessões revogados."
        );
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível concluir."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (publishing) return;
    setPublishing(true);
    try {
      await adminFetch(`/api/portal/admin/publications`, {
        method: "POST",
        body: JSON.stringify({
          kind: pubKind,
          title: pubTitle.trim(),
          body: pubBody.trim(),
          studentId: pubScope === "aluno" ? studentId : null,
          classId: pubScope === "turma" ? classId : null,
        }),
      });
      setPubTitle("");
      setPubBody("");
      toast.success(
        pubKind === "comunicado"
          ? "Comunicado publicado na Área do Responsável."
          : "Relatório publicado na Área do Responsável."
      );
      await load();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível publicar."
      );
    } finally {
      setPublishing(false);
    }
  };

  const handleDeletePublication = async (id: string) => {
    try {
      await adminFetch(`/api/portal/admin/publications/${id}`, {
        method: "DELETE",
      });
      toast.success("Publicação removida.");
      await load();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Não foi possível remover."
      );
    }
  };

  if (loadError) {
    return (
      <div className="bg-slate-50 rounded-xl p-4">
        <ErrorState
          title="Não foi possível carregar a Área do Responsável"
          message={loadError}
          onRetry={() => void load()}
        />
      </div>
    );
  }

  if (!status) {
    return (
      <div className="bg-slate-50 rounded-xl p-4">
        <ListSkeleton />
      </div>
    );
  }

  return (
    <div className="bg-slate-50 rounded-xl p-4 space-y-4">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <KeyRound className="w-4 h-4" aria-hidden="true" />
          Área do responsável
        </h3>
        <p className="mt-1 text-sm text-slate-600">
          O responsável acompanha pagamentos, relatórios e comunicados de{" "}
          {studentName} entrando por um link enviado ao e-mail cadastrado.
          O acesso é somente leitura e não mostra dados de saúde nem
          anotações internas.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
            status.enabled
              ? "bg-emerald-100 text-emerald-800"
              : "bg-slate-200 text-slate-700"
          }`}
        >
          {status.enabled ? "Acesso habilitado" : "Acesso desabilitado"}
        </span>
        <span className="text-slate-600">
          E-mail: {status.guardianEmail ?? "não cadastrado"}
        </span>
        <span className="text-slate-600">
          Último acesso:{" "}
          {status.lastAccessAt
            ? new Date(status.lastAccessAt).toLocaleString("pt-BR")
            : "nunca"}
        </span>
      </div>

      {!status.guardianEmail && (
        <p className="text-sm text-amber-800">
          Cadastre o e-mail do responsável para habilitar o acesso.
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {status.enabled ? (
          <>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void runAction("send-link")}
              className="inline-flex items-center gap-2 min-h-11 px-3 rounded-lg bg-blue-600 text-white text-sm hover:bg-blue-700 disabled:opacity-60"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              {busyAction === "send-link" ? "Enviando..." : "Enviar link por e-mail"}
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void runAction("copy-link")}
              className="inline-flex items-center gap-2 min-h-11 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              <Copy className="w-4 h-4" aria-hidden="true" />
              Copiar link
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void runAction("revoke")}
              className="inline-flex items-center gap-2 min-h-11 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Revogar links e sessões
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void runAction("disable")}
              className="inline-flex items-center gap-2 min-h-11 px-3 rounded-lg border border-red-200 bg-white text-sm text-red-700 hover:bg-red-50 disabled:opacity-60"
            >
              Desabilitar acesso
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busyAction !== null || !status.guardianEmail}
            onClick={() => void runAction("enable")}
            className="inline-flex items-center gap-2 min-h-11 px-3 rounded-lg bg-blue-600 text-white text-sm hover:bg-blue-700 disabled:opacity-60"
          >
            Habilitar acesso
          </button>
        )}
      </div>

      {copiedLink && (
        <div>
          <label
            htmlFor="portal-copied-link"
            className="block text-xs font-medium text-slate-600"
          >
            Link de acesso (vale 30 minutos, uso único) — compartilhe só com
            o responsável:
          </label>
          <input
            id="portal-copied-link"
            readOnly
            value={copiedLink}
            onFocus={(e) => e.target.select()}
            className={`${inputClassName} mt-1 text-xs`}
          />
        </div>
      )}

      {status.recentAccess.length > 0 && (
        <div>
          <p className="text-xs font-medium text-slate-600">
            Acessos recentes
          </p>
          <ul className="mt-1 space-y-1 text-sm text-slate-600">
            {status.recentAccess.map((entry, index) => (
              <li key={`${entry.at}-${index}`}>
                {ACTION_LABELS[entry.action] ?? entry.action} ·{" "}
                {new Date(entry.at).toLocaleString("pt-BR")}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="border-t border-slate-200 pt-4">
        <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <Megaphone className="w-4 h-4" aria-hidden="true" />
          Comunicados e relatórios
        </h4>
        <p className="mt-1 text-sm text-slate-600">
          Publique avisos e relatórios de acompanhamento que a família vê na
          Área do Responsável.
        </p>

        <form onSubmit={handlePublish} className="mt-3 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="pub-kind"
                className="block text-xs font-medium text-slate-600"
              >
                Tipo
              </label>
              <select
                id="pub-kind"
                value={pubKind}
                onChange={(e) =>
                  setPubKind(e.target.value as "comunicado" | "relatorio")
                }
                className={`${inputClassName} mt-1`}
              >
                <option value="comunicado">Comunicado</option>
                <option value="relatorio">Relatório</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="pub-scope"
                className="block text-xs font-medium text-slate-600"
              >
                Visível para
              </label>
              <select
                id="pub-scope"
                value={pubScope}
                onChange={(e) =>
                  setPubScope(e.target.value as "aluno" | "turma")
                }
                className={`${inputClassName} mt-1`}
              >
                <option value="aluno">Somente este aluno</option>
                <option value="turma">
                  Toda a turma{className ? ` (${className})` : ""}
                </option>
              </select>
            </div>
          </div>
          <div>
            <label
              htmlFor="pub-title"
              className="block text-xs font-medium text-slate-600"
            >
              Título
            </label>
            <input
              id="pub-title"
              value={pubTitle}
              onChange={(e) => setPubTitle(e.target.value)}
              required
              minLength={3}
              className={`${inputClassName} mt-1`}
              placeholder="Ex.: Reunião de responsáveis na sexta"
            />
          </div>
          <div>
            <label
              htmlFor="pub-body"
              className="block text-xs font-medium text-slate-600"
            >
              Texto
            </label>
            <textarea
              id="pub-body"
              value={pubBody}
              onChange={(e) => setPubBody(e.target.value)}
              required
              minLength={3}
              rows={4}
              className={`${inputClassName} mt-1`}
              placeholder="Escreva o comunicado ou o relatório de acompanhamento..."
            />
          </div>
          <button
            type="submit"
            disabled={publishing}
            className="inline-flex items-center gap-2 min-h-11 px-4 rounded-lg bg-blue-600 text-white text-sm hover:bg-blue-700 disabled:opacity-60"
          >
            {publishing ? "Publicando..." : "Publicar"}
          </button>
        </form>

        {publications.length > 0 && (
          <ul className="mt-4 space-y-2">
            {publications.map((pub) => (
              <li
                key={pub.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2"
              >
                <div>
                  <p className="text-sm font-medium text-slate-800">
                    {pub.title}
                  </p>
                  <p className="text-xs text-slate-500">
                    {pub.kind === "comunicado" ? "Comunicado" : "Relatório"}{" "}
                    · {pub.studentId ? "este aluno" : "turma"} ·{" "}
                    {new Date(pub.publishedAt).toLocaleDateString("pt-BR")}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeletePublication(pub.id)}
                  aria-label={`Remover publicação ${pub.title}`}
                  className="inline-flex items-center min-h-11 px-2 text-red-600 hover:text-red-700"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
