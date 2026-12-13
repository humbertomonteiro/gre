import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Área do Responsável — Seu GRE",
  description:
    "Acompanhe pagamentos, relatórios e comunicados do aluno no Seu GRE.",
};

/**
 * Layout da Área do Responsável: ambiente separado do painel da
 * escola, mobile-first e somente leitura. A autenticação é o
 * cookie de sessão do portal, validado nas rotas de API.
 */
export default function PortalLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 print:hidden">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <Link
            href="/portal/inicio"
            className="font-semibold text-slate-800 min-h-11 inline-flex items-center"
          >
            Seu GRE · Área do Responsável
          </Link>
          <Link
            href="/portal"
            className="text-sm text-blue-700 hover:underline min-h-11 inline-flex items-center px-2"
          >
            Entrar
          </Link>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 py-6 print:p-0 print:max-w-none">
        {children}
      </main>
      <footer className="max-w-3xl mx-auto px-4 pb-8 text-xs text-slate-500 print:hidden">
        Área de acompanhamento para responsáveis. Em caso de dúvida sobre
        valores ou informações, fale diretamente com a escola.
      </footer>
    </div>
  );
}
