// app/(pages)/students/page.tsx
"use client";

import { useMemo, useState } from "react";
import {
  Plus,
  Search,
  Users,
  Calendar,
  School,
} from "lucide-react";
import { useStudent } from "@/app/contexts/StudentsContext";
import Link from "next/link";
import StudentCard from "@/app/components/StudentCard";
import { CardGridSkeleton } from "@/app/components/feedback/Skeleton";
import EmptyState from "@/app/components/feedback/EmptyState";
import ErrorState from "@/app/components/feedback/ErrorState";
import { compareCivilDates, todayCivil } from "@/core/application/dates/civilDate";

type StatusFilter = "all" | "active" | "pre-enrollment";

export default function StudentsPage() {
  const { students, isLoading, loadError, refresh } = useStudent();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [retrying, setRetrying] = useState(false);

  const isActive = (supportStartDate: string) =>
    compareCivilDates(supportStartDate, todayCivil()) <= 0;

  const filteredStudents = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return students.filter((s) => {
      const matchesSearch =
        !term ||
        s.name.toLowerCase().includes(term) ||
        s.guardianName.toLowerCase().includes(term);
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && isActive(s.supportStartDate)) ||
        (statusFilter === "pre-enrollment" && !isActive(s.supportStartDate));
      return matchesSearch && matchesStatus;
    });
  }, [students, searchTerm, statusFilter]);

  const stats = {
    total: students.length,
    active: students.filter((s) => isActive(s.supportStartDate)).length,
    preEnrollment: students.filter((s) => !isActive(s.supportStartDate)).length,
  };

  const hasFilters = searchTerm.trim() !== "" || statusFilter !== "all";

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await refresh();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Meus Estudantes</h1>
          <p className="text-slate-600 mt-1">
            Gerencie todos os seus estudantes e informações
          </p>
        </div>
        <Link
          href="/dashboard/student/new-student"
          className="flex items-center gap-2 min-h-11 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors mt-4 sm:mt-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Novo Estudante</span>
        </Link>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-600">
                Total de Estudantes
              </p>
              <h3 className="text-3xl font-bold text-slate-800 mt-2">
                {stats.total}
              </h3>
            </div>
            <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center">
              <Users className="w-6 h-6 text-blue-600" aria-hidden="true" />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-600">Ativos</p>
              <h3 className="text-3xl font-bold text-slate-800 mt-2">
                {stats.active}
              </h3>
            </div>
            <div className="w-12 h-12 bg-green-100 rounded-xl flex items-center justify-center">
              <Calendar className="w-6 h-6 text-green-700" aria-hidden="true" />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-600">
                Pré-matrículas
              </p>
              <h3 className="text-3xl font-bold text-slate-800 mt-2">
                {stats.preEnrollment}
              </h3>
            </div>
            <div className="w-12 h-12 bg-yellow-100 rounded-xl flex items-center justify-center">
              <School className="w-6 h-6 text-yellow-700" aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex-1 relative">
            <label htmlFor="students-search" className="sr-only">
              Buscar estudantes
            </label>
            <Search
              className="w-5 h-5 text-slate-500 absolute left-3 top-1/2 transform -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              id="students-search"
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar estudantes..."
              className="w-full min-h-11 pl-10 pr-4 py-2 text-gray-700 border border-slate-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition"
            />
          </div>
          <div>
            <label htmlFor="students-status-filter" className="sr-only">
              Filtrar por situação
            </label>
            <select
              id="students-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="w-full sm:w-auto min-h-11 px-4 py-2 border text-gray-700 border-slate-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition"
            >
              <option value="all">Todos os estudantes</option>
              <option value="active">Em atendimento</option>
              <option value="pre-enrollment">Pré-matrículas</option>
            </select>
          </div>
        </div>
      </div>

      {/* Conteúdo: carregando / erro / vazio / lista */}
      {isLoading ? (
        <CardGridSkeleton />
      ) : loadError ? (
        <ErrorState message={loadError} onRetry={handleRetry} retrying={retrying} />
      ) : students.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Nenhum estudante cadastrado"
          description="Comece cadastrando seu primeiro estudante para acompanhar atendimentos e mensalidades."
          action={{
            label: "Cadastrar primeiro estudante",
            href: "/dashboard/student/new-student",
          }}
        />
      ) : filteredStudents.length === 0 ? (
        <EmptyState
          icon={Search}
          title="Nenhum estudante encontrado"
          description="Nenhum estudante corresponde à busca ou ao filtro selecionado. Tente ajustar os critérios."
          action={{
            label: "Limpar busca e filtros",
            onClick: () => {
              setSearchTerm("");
              setStatusFilter("all");
            },
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredStudents.map((student) => (
            <StudentCard key={student.id} student={student} />
          ))}

          {/* Card para novo estudante */}
          <Link
            href="/dashboard/student/new-student"
            className="border-2 border-dashed border-slate-300 rounded-2xl p-6 hover:border-blue-600 hover:bg-blue-50 transition-all group flex flex-col items-center justify-center min-h-[200px] text-slate-600 hover:text-blue-700"
          >
            <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center mb-3 group-hover:bg-blue-200 transition-colors">
              <Plus className="w-6 h-6" aria-hidden="true" />
            </div>
            <span className="font-medium">Adicionar novo estudante</span>
            <p className="text-sm text-center mt-2">
              Cadastre um novo estudante no sistema
            </p>
          </Link>
        </div>
      )}

      {hasFilters && !isLoading && !loadError && students.length > 0 && (
        <p className="text-sm text-slate-500 mt-4" role="status">
          {filteredStudents.length}{" "}
          {filteredStudents.length === 1
            ? "estudante encontrado"
            : "estudantes encontrados"}{" "}
          com os filtros atuais.
        </p>
      )}
    </div>
  );
}
