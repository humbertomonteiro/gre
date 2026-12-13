"use client";

import { Plus, Search, Users, Clock, Calendar } from "lucide-react";
import { useClasse } from "@/app/contexts/ClassesContext";
import Link from "next/link";
import ClassCard from "@/app/components/ClassCard";
import { useState, useMemo } from "react";
import { CardGridSkeleton } from "@/app/components/feedback/Skeleton";
import EmptyState from "@/app/components/feedback/EmptyState";
import ErrorState from "@/app/components/feedback/ErrorState";

export default function ClassesPage() {
  const { classes, isLoading, loadError, refresh } = useClasse();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [retrying, setRetrying] = useState(false);

  // Filtro combinado
  const filteredClasses = useMemo(() => {
    return classes?.filter((classItem) => {
      const matchesSearch = classItem.name
        .toLowerCase()
        .includes(searchTerm.toLowerCase());

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && classItem.isActive) ||
        (statusFilter === "inactive" && !classItem.isActive);

      return matchesSearch && matchesStatus;
    });
  }, [classes, searchTerm, statusFilter]);

  const stats = {
    total: classes?.length,
    active: classes?.filter((c) => c.isActive).length,
    inactive: classes?.filter((c) => !c.isActive).length,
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
          <h1 className="text-2xl font-bold text-slate-800">Minhas Turmas</h1>
          <p className="text-slate-600 mt-1">
            Gerencie todas as suas turmas e horários
          </p>
        </div>
        <Link
          href="/dashboard/classes/new-class"
          className="flex items-center gap-2 min-h-11 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors mt-4 sm:mt-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Nova Turma</span>
        </Link>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-600">
                Total de Turmas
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
              <p className="text-sm font-medium text-slate-600">
                Turmas Ativas
              </p>
              <h3 className="text-3xl font-bold text-slate-800 mt-2">
                {stats.active}
              </h3>
            </div>
            <div className="w-12 h-12 bg-green-100 rounded-xl flex items-center justify-center">
              <Clock className="w-6 h-6 text-green-700" aria-hidden="true" />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-slate-600">
                Turmas Inativas
              </p>
              <h3 className="text-3xl font-bold text-slate-800 mt-2">
                {stats.inactive}
              </h3>
            </div>
            <div className="w-12 h-12 bg-slate-100 rounded-xl flex items-center justify-center">
              <Calendar className="w-6 h-6 text-slate-600" aria-hidden="true" />
            </div>
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="flex-1 relative">
            <label htmlFor="classes-search" className="sr-only">
              Buscar turmas
            </label>
            <Search
              className="w-5 h-5 text-slate-500 absolute left-3 top-1/2 transform -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              id="classes-search"
              type="search"
              placeholder="Buscar turmas..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full min-h-11 pl-10 pr-4 py-2 text-gray-700 border border-slate-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition"
            />
          </div>
          <div>
            <label htmlFor="classes-status-filter" className="sr-only">
              Filtrar por situação
            </label>
            <select
              id="classes-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full sm:w-auto min-h-11 px-4 py-2 border text-gray-700 border-slate-500 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition"
            >
              <option value="all">Todas as turmas</option>
              <option value="active">Ativas</option>
              <option value="inactive">Inativas</option>
            </select>
          </div>
        </div>
      </div>

      {/* Conteúdo: carregando / erro / vazio / lista */}
      {isLoading ? (
        <CardGridSkeleton />
      ) : loadError ? (
        <ErrorState message={loadError} onRetry={handleRetry} retrying={retrying} />
      ) : classes.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Nenhuma turma criada"
          description="Comece criando sua primeira turma para organizar seus alunos e horários."
          action={{ label: "Criar primeira turma", href: "/dashboard/classes/new-class" }}
        />
      ) : filteredClasses.length === 0 ? (
        <EmptyState
          icon={Search}
          title="Nenhuma turma encontrada"
          description="Nenhuma turma corresponde à busca ou ao filtro selecionado. Tente ajustar os critérios."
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
          {filteredClasses.map((classItem, index) => (
            <ClassCard key={classItem.id} index={index} classItem={classItem} />
          ))}

          {/* Card para nova turma */}
          <Link
            href="/dashboard/classes/new-class"
            className="border-2 border-dashed border-slate-300 rounded-2xl p-6 hover:border-blue-600 hover:bg-blue-50 transition-all group flex flex-col items-center justify-center min-h-[200px] text-slate-600 hover:text-blue-700"
          >
            <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center mb-3 group-hover:bg-blue-200 transition-colors">
              <Plus className="w-6 h-6" aria-hidden="true" />
            </div>
            <span className="font-medium">Adicionar nova turma</span>
            <p className="text-sm text-center mt-2">
              Crie uma nova turma e organize seus horários
            </p>
          </Link>
        </div>
      )}

      {hasFilters && !isLoading && !loadError && classes.length > 0 && (
        <p className="text-sm text-slate-500 mt-4" role="status">
          {filteredClasses.length}{" "}
          {filteredClasses.length === 1
            ? "turma encontrada"
            : "turmas encontradas"}{" "}
          com os filtros atuais.
        </p>
      )}
    </div>
  );
}
