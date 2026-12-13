"use client";

import { MessageCircle } from "lucide-react";
import { buildWhatsAppLink } from "@/core/application/whatsapp/whatsappLink";

/**
 * Botão de contato rápido por WhatsApp: abre o WhatsApp do usuário
 * com a conversa do responsável e a mensagem pré-preenchida
 * (link wa.me). É contato manual — não é lembrete automático, não
 * exige consentimento de lembretes e não registra envio.
 *
 * Sem telefone válido cadastrado, o botão fica desabilitado com a
 * explicação no título e no texto acessível.
 */
export default function WhatsAppButton({
  phone,
  message,
  studentName,
  variant = "icon",
}: {
  phone: string | null | undefined;
  message: string;
  studentName: string;
  variant?: "icon" | "full";
}) {
  const link = buildWhatsAppLink(phone, message);

  if (!link) {
    return (
      <button
        type="button"
        disabled
        title="Cadastre um telefone válido do responsável para usar o WhatsApp"
        aria-label={`WhatsApp indisponível para ${studentName}: telefone do responsável não cadastrado ou inválido`}
        className={
          variant === "full"
            ? "flex items-center gap-2 min-h-11 px-4 py-2 bg-slate-100 text-slate-500 rounded-lg text-sm font-medium cursor-not-allowed"
            : "flex items-center justify-center min-w-11 min-h-11 rounded-lg text-slate-400 cursor-not-allowed"
        }
      >
        <MessageCircle className="w-5 h-5" aria-hidden="true" />
        {variant === "full" && <span>WhatsApp</span>}
      </button>
    );
  }

  return (
    <a
      href={link.href}
      target="_blank"
      rel="noopener noreferrer"
      title="Conversar no WhatsApp com o responsável"
      aria-label={`Conversar no WhatsApp com o responsável de ${studentName}`}
      className={
        variant === "full"
          ? "flex items-center gap-2 min-h-11 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 text-sm font-medium transition-colors"
          : "flex items-center justify-center min-w-11 min-h-11 rounded-lg text-green-700 hover:bg-green-50 transition-colors"
      }
    >
      <MessageCircle className="w-5 h-5" aria-hidden="true" />
      {variant === "full" && <span>WhatsApp</span>}
    </a>
  );
}
