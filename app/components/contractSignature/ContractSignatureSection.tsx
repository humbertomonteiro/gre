"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileSignature,
  MessageCircle,
  RefreshCw,
  Send,
  XCircle,
} from "lucide-react";
import { makeAuthProvider } from "@/core/main/factories/auth/makeAuthProvider";
import { useToast } from "../feedback/Toast";
import { ListSkeleton } from "../feedback/Skeleton";
import ErrorState from "../feedback/ErrorState";
import { inputClassName } from "../ui/FormField";
import {
  CONTRACT_SIGNATURE_STATUS_LABELS,
  ContractGuardianRole,
  ContractSignatureAdminRoleStatus,
  ContractSignatureAdminStatus,
} from "@/core/application/contractSignature/contractSignature";

interface SendResult {
  envelopeId: string;
  link: string;
  shareUrl: string | null;
  deliveryMode: "meta" | "manual_whatsapp";
  deliveryState: "preparado" | "enviado" | "falhou";
  deliveryError: string | null;
}

function dateTimeLabel(iso: string | null): string | null {
  if (!iso) return null;
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Fortaleza",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export default function ContractSignatureSection({
  studentId,
  studentName,
}: {
  studentId: string;
  studentName: string;
}) {
  const toast = useToast();
  const [status, setStatus] = useState<ContractSignatureAdminStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [forms, setForms] = useState<
    Record<ContractGuardianRole, { name: string; phone: string }>
  >({
    mother: { name: "", phone: "" },
    father: { name: "", phone: "" },
  });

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
      const data = (await adminFetch(
        `/api/contract-signatures/students/${studentId}`
      )) as unknown as ContractSignatureAdminStatus;
      setStatus(data);
      setForms({
        mother: {
          name: data.roles.find((r) => r.role === "mother")?.guardianName ?? "",
          phone: data.roles.find((r) => r.role === "mother")?.guardianPhone ?? "",
        },
        father: {
          name: data.roles.find((r) => r.role === "father")?.guardianName ?? "",
          phone: data.roles.find((r) => r.role === "father")?.guardianPhone ?? "",
        },
      });
      setLoadError(null);
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : "Não foi possível carregar."
      );
    }
  }, [adminFetch, studentId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = (await adminFetch(
          `/api/contract-signatures/students/${studentId}`
        )) as unknown as ContractSignatureAdminStatus;
        if (cancelled) return;
        setStatus(data);
        setForms({
          mother: {
            name: data.roles.find((r) => r.role === "mother")?.guardianName ?? "",
            phone: data.roles.find((r) => r.role === "mother")?.guardianPhone ?? "",
          },
          father: {
            name: data.roles.find((r) => r.role === "father")?.guardianName ?? "",
            phone: data.roles.find((r) => r.role === "father")?.guardianPhone ?? "",
          },
        });
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "Não foi possível carregar."
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [adminFetch, studentId]);

  const postAction = async (payload: Record<string, unknown>) =>
    adminFetch(`/api/contract-signatures/students/${studentId}`, {
      method: "POST",
      body: JSON.stringify(payload),
    });

  const send = async (role: ContractGuardianRole) => {
    if (busy) return;
    // Abre a aba já no clique para o navegador não bloquear o WhatsApp.
    const popup = window.open("", "_blank");
    setBusy(`send-${role}`);
    try {
      const result = (await postAction({
        action: "send",
        role,
        guardianName: forms[role].name,
        guardianPhone: forms[role].phone,
      })) as unknown as SendResult;
      if (result.shareUrl) {
        if (popup) popup.location.href = result.shareUrl;
        else window.open(result.shareUrl, "_blank", "noopener,noreferrer");
        await postAction({ action: "mark-sent", envelopeId: result.envelopeId });
        toast.success("WhatsApp aberto com o link do contrato para enviar.");
      } else {
        popup?.close();
        toast.success("Link do contrato enviado pelo WhatsApp oficial.");
      }
      await load();
    } catch (error) {
      popup?.close();
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar.");
    } finally {
      setBusy(null);
    }
  };

  const resendCopy = async (roleStatus: ContractSignatureAdminRoleStatus) => {
    if (busy || !roleStatus.envelopeId) return;
    const popup = window.open("", "_blank");
    setBusy(`copy-${roleStatus.role}`);
    try {
      const result = (await postAction({
        action: "resend-copy",
        envelopeId: roleStatus.envelopeId,
      })) as unknown as SendResult;
      if (result.shareUrl) {
        if (popup) popup.location.href = result.shareUrl;
        else window.open(result.shareUrl, "_blank", "noopener,noreferrer");
        await postAction({
          action: "mark-copy-sent",
          envelopeId: result.envelopeId,
        });
        toast.success("WhatsApp aberto com resumo e cópia do contrato.");
      } else {
        popup?.close();
        toast.success("Cópia enviada pelo WhatsApp oficial.");
      }
      await load();
    } catch (error) {
      popup?.close();
      toast.error(error instanceof Error ? error.message : "Não foi possível reenviar.");
    } finally {
      setBusy(null);
    }
  };

  const revoke = async (roleStatus: ContractSignatureAdminRoleStatus) => {
    if (busy || !roleStatus.envelopeId) return;
    setBusy(`revoke-${roleStatus.role}`);
    try {
      await postAction({ action: "revoke", envelopeId: roleStatus.envelopeId });
      toast.success("Link revogado.");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível revogar.");
    } finally {
      setBusy(null);
    }
  };

  const downloadPdf = async (roleStatus: ContractSignatureAdminRoleStatus) => {
    if (busy || !roleStatus.envelopeId) return;
    setBusy(`pdf-${roleStatus.role}`);
    try {
      const idToken = await makeAuthProvider().getIdToken();
      if (!idToken) throw new Error("Sessão expirada. Faça login novamente.");
      const response = await fetch(
        `/api/contract-signatures/${roleStatus.envelopeId}/pdf`,
        { headers: { Authorization: `Bearer ${idToken}` } }
      );
      if (!response.ok) throw new Error("Não foi possível baixar o PDF.");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `contrato-assinado-${studentName}.pdf`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível baixar.");
    } finally {
      setBusy(null);
    }
  };

  if (loadError) {
    return (
      <div className="bg-slate-50 rounded-xl p-4">
        <ErrorState
          title="Assinatura do contrato"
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
    <section className="bg-slate-50 rounded-xl p-4 space-y-4" aria-label="Assinatura do contrato">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <FileSignature className="w-4 h-4" aria-hidden="true" />
          Assinatura do contrato
        </h3>
        <p className="mt-1 text-sm text-slate-600">
          Cada responsável recebe um link único no WhatsApp, lê até o final e
          assina pelo celular, sem login. Contrato assinado não muda: se o
          contrato for alterado, gere uma nova versão e um novo link.
        </p>
      </div>

      {status.roles.map((roleStatus) => {
        const signed = roleStatus.status === "assinado";
        const canRevoke =
          roleStatus.envelopeId &&
          !signed &&
          roleStatus.status !== "revogado" &&
          roleStatus.status !== "substituido" &&
          roleStatus.status !== "nao_enviado";
        return (
          <article
            key={roleStatus.role}
            className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-semibold text-slate-800">{roleStatus.label}</h4>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  signed
                    ? "bg-emerald-100 text-emerald-800"
                    : roleStatus.status === "visualizado"
                      ? "bg-blue-100 text-blue-800"
                      : roleStatus.status === "enviado" ||
                          roleStatus.status === "link_gerado"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-slate-200 text-slate-700"
                }`}
              >
                {signed && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                {CONTRACT_SIGNATURE_STATUS_LABELS[roleStatus.status]}
                {roleStatus.version ? ` · v${roleStatus.version}` : ""}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm text-slate-700">
                Nome completo
                <input
                  value={forms[roleStatus.role].name}
                  onChange={(event) =>
                    setForms((prev) => ({
                      ...prev,
                      [roleStatus.role]: {
                        ...prev[roleStatus.role],
                        name: event.target.value,
                      },
                    }))
                  }
                  className={inputClassName(false, "mt-1 text-sm")}
                  placeholder={`Nome d${roleStatus.role === "mother" ? "a mãe" : "o pai"}`}
                  autoComplete="name"
                />
              </label>
              <label className="text-sm text-slate-700">
                WhatsApp
                <input
                  value={forms[roleStatus.role].phone}
                  onChange={(event) =>
                    setForms((prev) => ({
                      ...prev,
                      [roleStatus.role]: {
                        ...prev[roleStatus.role],
                        phone: event.target.value,
                      },
                    }))
                  }
                  className={inputClassName(false, "mt-1 text-sm")}
                  placeholder="(85) 99999-9999"
                  inputMode="tel"
                  autoComplete="tel"
                />
              </label>
            </div>

            <dl className="grid gap-1 text-sm text-slate-600 sm:grid-cols-3">
              <div>
                <dt className="font-medium text-slate-500">Enviado</dt>
                <dd>{dateTimeLabel(roleStatus.sentAt) ?? "—"}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-500">Visualizado</dt>
                <dd>{dateTimeLabel(roleStatus.viewedAt) ?? "—"}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-500">Assinado</dt>
                <dd>
                  {dateTimeLabel(roleStatus.signedAt) ?? "—"}
                  {roleStatus.signerName ? ` · ${roleStatus.signerName}` : ""}
                </dd>
              </div>
            </dl>

            {roleStatus.contractChangedSinceSignature && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert">
                O contrato mudou depois da assinatura. A versão assinada continua
                guardada; envie uma nova versão para assinatura.
              </p>
            )}
            {signed && !roleStatus.contractChangedSinceSignature && (
              <p className="text-sm text-emerald-700">
                Versão assinada guardada com PDF e assinatura.
                {roleStatus.copySentAt
                  ? ` Cópia enviada em ${dateTimeLabel(roleStatus.copySentAt)}.`
                  : ""}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              {(!signed || roleStatus.contractChangedSinceSignature) && (
                <button
                  type="button"
                  onClick={() => void send(roleStatus.role)}
                  disabled={busy !== null}
                  className="flex min-h-11 items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  {busy === `send-${roleStatus.role}`
                    ? "Gerando link..."
                    : roleStatus.contractChangedSinceSignature
                      ? "Enviar nova versão"
                      : "Enviar pelo WhatsApp"}
                </button>
              )}
              {signed && (
                <>
                  <button
                    type="button"
                    onClick={() => void downloadPdf(roleStatus)}
                    disabled={busy !== null}
                    className="flex min-h-11 items-center gap-2 rounded-lg border border-blue-600 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Baixar PDF assinado
                  </button>
                  <button
                    type="button"
                    onClick={() => void resendCopy(roleStatus)}
                    disabled={busy !== null}
                    className="flex min-h-11 items-center gap-2 rounded-lg border border-emerald-600 px-4 py-2 text-sm font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    Reenviar cópia
                  </button>
                </>
              )}
              {canRevoke && (
                <button
                  type="button"
                  onClick={() => void revoke(roleStatus)}
                  disabled={busy !== null}
                  className="flex min-h-11 items-center gap-2 rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Revogar link
                </button>
              )}
              <button
                type="button"
                onClick={() => void load()}
                disabled={busy !== null}
                className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                aria-label={`Atualizar status d${roleStatus.role === "mother" ? "a mãe" : "o pai"}`}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Atualizar
              </button>
            </div>
          </article>
        );
      })}
    </section>
  );
}
