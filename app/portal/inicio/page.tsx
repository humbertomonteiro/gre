"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, LogOut } from "lucide-react";
import type { PortalSessionView } from "@/core/application/portal/portalTypes";
import { formatDateBR } from "../lib";
import { usePortalData } from "../usePortalData";

/** Início do portal: alunos vinculados ao responsável. */
export default function PortalInicioPage() {
  const router = useRouter();
  const {
    data: session,
    error,
    reload: load,
  } = usePortalData<PortalSessionView>("/api/portal/me");

  const handleLogout = async () => {
    await fetch("/api/portal/logout", { method: "POST" }).catch(() => null);
    router.replace("/portal");
  };

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-5 text-red-800">
        <p className="font-medium">Não foi possível carregar.</p>
        <p className="mt-1 text-sm">{error}</p>
        <button
          type="button"
          onClick={load}
          className="mt-3 min-h-11 px-3 text-sm underline"
        >
          Tentar novamente
        </button>
      </div>
    );
  }

  if (!session) {
    return <p className="text-slate-600">Carregando seus alunos...</p>;
  }

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Olá!</h1>
          <p className="mt-1 text-sm text-slate-600">
            Acesso de {session.guardianEmail}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="inline-flex items-center gap-2 min-h-11 px-3 rounded-xl border border-slate-300 bg-white text-sm text-slate-700 hover:bg-slate-50"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          Sair
        </button>
      </div>

      <h2 className="mt-6 text-lg font-medium text-slate-900">
        {session.students.length === 1 ? "Aluno" : "Alunos vinculados"}
      </h2>
      <ul className="mt-3 space-y-3">
        {session.students.map((student) => (
          <li key={student.id}>
            <Link
              href={`/portal/aluno/${student.id}`}
              className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-4 hover:border-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <span>
                <span className="block font-medium text-slate-900">
                  {student.name}
                </span>
                <span className="mt-0.5 block text-sm text-slate-600">
                  {student.grade}
                  {student.className ? ` · Turma ${student.className}` : ""}
                  {student.classTime ? ` · ${student.classTime}` : ""}
                </span>
                {student.notStarted && (
                  <span className="mt-1.5 inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                    Pré-matrícula · inicia em{" "}
                    {formatDateBR(student.supportStartDate)}
                  </span>
                )}
              </span>
              <ChevronRight
                className="w-5 h-5 shrink-0 text-slate-400"
                aria-hidden="true"
              />
            </Link>
          </li>
        ))}
      </ul>

      {session.students.length === 0 && (
        <div className="mt-4 rounded-2xl border border-slate-200 bg-white px-4 py-5 text-slate-600">
          Nenhum aluno vinculado a este acesso no momento. Fale com a escola
          para verificar o cadastro.
        </div>
      )}
    </div>
  );
}
