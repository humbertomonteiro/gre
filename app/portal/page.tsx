"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MailCheck } from "lucide-react";
import { PORTAL_GENERIC_LINK_MESSAGE } from "@/core/application/portal/portalTypes";

/** Tela de entrada do portal: pede o link de acesso por e-mail. */
function PortalEntryForm() {
  const searchParams = useSearchParams();
  const erro = searchParams.get("erro");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setErrorMessage(null);
    try {
      const response = await fetch("/api/portal/request-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await response.json().catch(() => null)) as {
        message?: string;
        error?: string;
      } | null;
      if (response.status === 503) {
        setErrorMessage(
          data?.error ??
            "A Área do Responsável está indisponível no momento. Tente novamente mais tarde."
        );
        return;
      }
      setSentMessage(data?.message ?? PORTAL_GENERIC_LINK_MESSAGE);
    } catch {
      setErrorMessage("Falha de conexão. Verifique sua internet e tente novamente.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-md mx-auto">
      <h1 className="text-2xl font-semibold text-slate-900">
        Área do Responsável
      </h1>
      <p className="mt-2 text-slate-600">
        Acompanhe pagamentos, relatórios e comunicados do seu filho(a) no
        reforço escolar. Para entrar, informe o e-mail cadastrado na escola
        e receba um link de acesso.
      </p>

      {erro === "link" && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          Este link de acesso não é mais válido (ele expira em 30 minutos e
          só pode ser usado uma vez). Peça um novo link abaixo.
        </div>
      )}
      {erro === "indisponivel" && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          A Área do Responsável está indisponível no momento. Tente
          novamente mais tarde ou fale com a escola.
        </div>
      )}

      {sentMessage ? (
        <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-5 text-emerald-900">
          <p className="flex items-center gap-2 font-medium">
            <MailCheck className="w-5 h-5" aria-hidden="true" />
            Pedido recebido
          </p>
          <p className="mt-2 text-sm">{sentMessage}</p>
          <button
            type="button"
            onClick={() => setSentMessage(null)}
            className="mt-3 min-h-11 px-3 text-sm text-emerald-800 underline"
          >
            Pedir outro link
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="portal-email"
              className="block text-sm font-medium text-slate-700"
            >
              E-mail do responsável
            </label>
            <input
              id="portal-email"
              type="email"
              autoComplete="email"
              inputMode="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="voce@email.com"
              className="mt-1 w-full min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          {errorMessage && (
            <p role="alert" className="text-sm text-red-700">
              {errorMessage}
            </p>
          )}
          <button
            type="submit"
            disabled={sending}
            className="w-full min-h-11 rounded-xl bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {sending ? "Enviando..." : "Receber link de acesso"}
          </button>
          <p className="text-xs text-slate-500">
            O link vale por 30 minutos e só pode ser usado uma vez. Não
            compartilhe o link com outras pessoas.
          </p>
        </form>
      )}
    </div>
  );
}

export default function PortalPage() {
  return (
    <Suspense fallback={<p className="text-slate-600">Carregando...</p>}>
      <PortalEntryForm />
    </Suspense>
  );
}
