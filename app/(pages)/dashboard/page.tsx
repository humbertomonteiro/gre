"use client";

import Link from "next/link";
import {
  Users,
  BookOpen,
  TrendingUp,
  Wallet,
  AlertCircle,
  Plus,
  ArrowRight,
  Cake,
  CalendarClock,
  CheckCircle,
  Clock,
  ShieldAlert,
} from "lucide-react";
import { useUser } from "@/app/contexts/UserContext";
import { useStudent } from "@/app/contexts/StudentsContext";
import { usePricingSettings } from "@/app/contexts/PricingSettingsContext";
import { useClasse } from "@/app/contexts/ClassesContext";
import { useTransactions } from "@/app/contexts/TransactionContext";
import {
  ListSkeleton,
  StatCardsSkeleton,
} from "@/app/components/feedback/Skeleton";
import ErrorState from "@/app/components/feedback/ErrorState";
import { formatCents } from "@/core/application/money/money";
import { formatCivilDateBR, parseCivilDate, todayCivil } from "@/core/application/dates/civilDate";

// ─── helpers ────────────────────────────────────────────────────────────────

function currency(cents: number) {
  return formatCents(cents);
}

function sameMonth(civilDate: string, ref: { year: number; month: number }) {
  const parts = parseCivilDate(civilDate);
  return !!parts && parts.year === ref.year && parts.month === ref.month;
}

// ─── sub-components ─────────────────────────────────────────────────────────

function StatCard({
  icon,
  label,
  value,
  sub,
  color,
  href,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  color: "blue" | "green" | "amber" | "rose";
  href?: string;
}) {
  const palette = {
    blue: {
      bg: "bg-blue-50",
      ring: "ring-blue-100",
      icon: "bg-blue-600",
      text: "text-blue-700",
    },
    green: {
      bg: "bg-green-50",
      ring: "ring-green-100",
      icon: "bg-green-600",
      text: "text-green-700",
    },
    amber: {
      bg: "bg-amber-50",
      ring: "ring-amber-100",
      icon: "bg-amber-500",
      text: "text-amber-700",
    },
    rose: {
      bg: "bg-rose-50",
      ring: "ring-rose-100",
      icon: "bg-rose-600",
      text: "text-rose-700",
    },
  }[color];

  const inner = (
    <div
      className={`${palette.bg} rounded-2xl p-5 ring-1 ${palette.ring} hover:shadow-md transition-shadow h-full flex flex-col justify-between`}
    >
      <div className="flex items-start justify-between mb-4">
        <div
          className={`w-10 h-10 ${palette.icon} rounded-xl flex items-center justify-center text-white`}
        >
          {icon}
        </div>
        {href && (
          <ArrowRight
            className={`w-4 h-4 ${palette.text} opacity-40 group-hover:opacity-100 transition-opacity`}
          />
        )}
      </div>
      <div>
        <p className="text-sm font-medium text-slate-500 mb-1">{label}</p>
        <p className="text-2xl font-bold text-slate-800">{value}</p>
        {sub && (
          <p className={`text-xs font-medium mt-1 ${palette.text}`}>{sub}</p>
        )}
      </div>
    </div>
  );

  if (href)
    return (
      <Link href={href} className="group block h-full">
        {inner}
      </Link>
    );

  return inner;
}

// ─── page ────────────────────────────────────────────────────────────────────

export default function DashboardPage() {
  const { user } = useUser();
  const {
    students,
    upcomingBirthdays,
    isLoading: studentsLoading,
    loadError: studentsError,
    refresh: refreshStudents,
  } = useStudent();
  const { settings: pricingSettings } = usePricingSettings();
  const {
    classes,
    isLoading: classesLoading,
    loadError: classesError,
    refresh: refreshClasses,
  } = useClasse();
  const {
    transactions,
    isLoading: transactionsLoading,
    loadError: transactionsError,
    reload: reloadTransactions,
  } = useTransactions();

  const isLoading = studentsLoading || classesLoading || transactionsLoading;
  const loadError = studentsError || classesError || transactionsError;

  const handleRetry = () => {
    void refreshStudents();
    void refreshClasses();
    void reloadTransactions();
  };

  const now = new Date();
  const todayParts = parseCivilDate(todayCivil(now))!;
  const today = todayParts.day;

  // ── Financial stats ──────────────────────────────────────────────────────
  const thisMonth = transactions.filter((t) => sameMonth(t.date, todayParts));

  const recebidoMes = thisMonth
    .filter((t) => t.type === "income" && t.status === "paid")
    .reduce((s, t) => s + t.valueCents, 0);

  const aReceberMes = thisMonth
    .filter((t) => t.type === "income" && t.status === "pending")
    .reduce((s, t) => s + t.valueCents, 0);

  // ── Students with payment in next 7 days ────────────────────────────────
  // Pré-matrículas (início futuro) não entram: ainda não há cobrança.
  const pagamentosProximos = students
    .filter((s) => {
      if (!s.hasStartedByMonth(todayParts.month, todayParts.year)) return false;
      if (!s.isMonthInContract(todayParts.month, todayParts.year, pricingSettings)) return false;
      const diff = s.paymentDay - today;
      return diff >= 0 && diff <= 7;
    })
    .sort((a, b) => a.paymentDay - b.paymentDay);

  // ── Mensalidade ideal (soma dos alunos em cobrança no mês) ──────────────
  // Pré-matrículas e contratos fora do período não contam na meta
  // do mês corrente.
  const mensalidadeIdeal = students
    .filter(
      (s) =>
        s.hasStartedByMonth(todayParts.month, todayParts.year) &&
        s.isMonthInContract(todayParts.month, todayParts.year, pricingSettings)
    )
    .reduce((s, st) => s + st.monthlyPaymentCents, 0);

  const alunosAtivos = students.filter((s) => !s.isPreEnrollment()).length;
  const preMatriculas = students.length - alunosAtivos;

  // ── Greeting ─────────────────────────────────────────────────────────────
  const hour = now.getHours();
  const greeting =
    hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";

  const firstName = user?.name?.split(" ")[0] ?? "";

  // LGPD: alunos sem consentimento de tratamento (ou com versão
  // antiga da política) aguardando (re)coleta da autorização.
  const consentimentosPendentes = students.filter((s) =>
    s.isDataConsentPending()
  ).length;

  // Contratos vencendo em até 30 dias ou vencidos sem renovação:
  // contrato vencido não gera cobrança (cobrança baseada no contrato).
  const contratosAtencao = students.filter(
    (s) => s.contractInfo(undefined, pricingSettings).needsAttention
  );

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-8">
      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-800">
            {greeting}, {firstName}!
          </h2>
          <p className="text-slate-500 text-sm mt-0.5">
            Aqui está o resumo de hoje do seu reforço escolar.
          </p>
        </div>
        <Link
          href="/dashboard/student/new-student"
          className="flex items-center gap-2 min-h-11 px-4 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors text-sm font-medium self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Novo Aluno
        </Link>
      </div>

      {loadError && !isLoading ? (
        <ErrorState
          title="Não foi possível carregar o resumo"
          message={loadError}
          onRetry={handleRetry}
        />
      ) : isLoading ? (
        <div className="space-y-8">
          <StatCardsSkeleton />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <ListSkeleton />
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-5">
              <ListSkeleton />
            </div>
          </div>
        </div>
      ) : (
        <>
      {/* ── LGPD: consentimentos pendentes ── */}
      {consentimentosPendentes > 0 && (
        <Link
          href="/dashboard/privacidade"
          className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-2xl px-5 py-4 hover:bg-amber-100/70 transition-colors"
        >
          <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0" />
          <p className="text-sm text-amber-800 flex-1">
            <span className="font-semibold">
              {consentimentosPendentes}{" "}
              {consentimentosPendentes === 1 ? "aluno está" : "alunos estão"}{" "}
              com o consentimento de tratamento pendente.
            </span>{" "}
            Registre a autorização do responsável na edição de cada aluno.
          </p>
          <ArrowRight className="w-4 h-4 text-amber-700 shrink-0" />
        </Link>
      )}

      {/* ── Contratos vencendo/vencidos ── */}
      {contratosAtencao.length > 0 && (
        <Link
          href="/dashboard/student"
          className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-2xl px-5 py-4 hover:bg-amber-100/70 transition-colors"
        >
          <CalendarClock className="w-5 h-5 text-amber-700 shrink-0" />
          <p className="text-sm text-amber-800 flex-1">
            <span className="font-semibold">
              {contratosAtencao.length === 1
                ? "1 contrato vencendo ou vencido"
                : `${contratosAtencao.length} contratos vencendo ou vencidos`}
              :
            </span>{" "}
            {contratosAtencao
              .map((s) => {
                const info = s.contractInfo(undefined, pricingSettings);
                return info.status === "vencido"
                  ? `${s.name} (vencido em ${formatCivilDateBR(info.endDate!)})`
                  : `${s.name} (vence em ${info.daysToEnd} dia${info.daysToEnd === 1 ? "" : "s"})`;
              })
              .join("; ")}
            . Contrato vencido não gera cobrança — renove para continuar
            cobrando.
          </p>
          <ArrowRight className="w-4 h-4 text-amber-700 shrink-0" />
        </Link>
      )}

      {/* ── Stat cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          icon={<Users className="w-5 h-5" />}
          label="Total de Alunos"
          value={String(students.length)}
          sub={
            students.length === 0
              ? "Nenhum cadastrado"
              : preMatriculas > 0
                ? `${alunosAtivos} ${alunosAtivos === 1 ? "ativo" : "ativos"} · ${preMatriculas} ${preMatriculas === 1 ? "pré-matrícula" : "pré-matrículas"}`
                : `${alunosAtivos} ${alunosAtivos === 1 ? "aluno ativo" : "alunos ativos"}`
          }
          color="blue"
          href="/dashboard/student"
        />
        <StatCard
          icon={<BookOpen className="w-5 h-5" />}
          label="Turmas"
          value={String(classes.length)}
          sub={
            classes.length === 0
              ? "Nenhuma criada"
              : `${classes.length} ${classes.length === 1 ? "turma" : "turmas"}`
          }
          color="green"
          href="/dashboard/classes"
        />
        <StatCard
          icon={<Wallet className="w-5 h-5" />}
          label="Recebido no mês"
          value={currency(recebidoMes)}
          sub={`Meta: ${currency(mensalidadeIdeal)}`}
          color="green"
          href="/dashboard/finans"
        />
        <StatCard
          icon={<TrendingUp className="w-5 h-5" />}
          label="A receber"
          value={currency(aReceberMes)}
          sub={aReceberMes > 0 ? "Pagamentos pendentes" : "Em dia!"}
          color={aReceberMes > 0 ? "amber" : "green"}
          href="/dashboard/finans"
        />
      </div>

      {/* ── Progress bar: recebido vs meta ── */}
      {mensalidadeIdeal > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-3">
            <div>
              <p className="text-sm font-semibold text-slate-700">
                Recebimentos do mês
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {currency(recebidoMes)} de {currency(mensalidadeIdeal)} esperado
              </p>
            </div>
            <span className="text-sm font-bold text-slate-700">
              {Math.min(
                Math.round((recebidoMes / mensalidadeIdeal) * 100),
                100
              )}
              %
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Recebimentos do mês"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(
              Math.round((recebidoMes / mensalidadeIdeal) * 100),
              100
            )}
            className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden"
          >
            <div
              className="h-full bg-gradient-to-r from-blue-500 to-green-500 rounded-full transition-all duration-700"
              style={{
                width: `${Math.min(
                  (recebidoMes / mensalidadeIdeal) * 100,
                  100
                )}%`,
              }}
            />
          </div>
          {aReceberMes > 0 && (
            <p className="text-xs text-amber-700 mt-2 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" />
              {currency(aReceberMes)} ainda pendente este mês
            </p>
          )}
        </div>
      )}

      {/* ── Two-column grid ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* ── Pagamentos próximos ── */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4.5 h-4.5 text-amber-500" />
              <h3 className="text-sm font-semibold text-slate-800">
                Pagamentos próximos
              </h3>
            </div>
            <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">
              próximos 7 dias
            </span>
          </div>

          {pagamentosProximos.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-slate-500">
              <CheckCircle className="w-8 h-8 mb-2 text-green-400" />
              <p className="text-sm">Nenhum pagamento nos próximos 7 dias</p>
            </div>
          ) : (
            <div className="space-y-2">
              {pagamentosProximos.map((s) => {
                const daysLeft = s.paymentDay - today;
                return (
                  <div
                    key={s.id}
                    className="flex items-center justify-between p-3 rounded-xl hover:bg-slate-50 transition-colors group"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center shrink-0">
                        <span className="text-xs font-bold text-blue-700">
                          {s.paymentDay}
                        </span>
                      </div>
                      <div>
                        <p className="text-sm font-medium text-slate-800">
                          {s.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {daysLeft === 0
                            ? "Vence hoje"
                            : `${daysLeft} ${daysLeft === 1 ? "dia" : "dias"}`}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold text-slate-800">
                        {currency(s.monthlyPaymentCents)}
                      </p>
                      <span
                        className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${
                          daysLeft === 0
                            ? "bg-red-100 text-red-700"
                            : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {daysLeft === 0 ? "Hoje" : `dia ${s.paymentDay}`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Aniversários próximos ── */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2">
              <Cake className="w-4.5 h-4.5 text-pink-500" />
              <h3 className="text-sm font-semibold text-slate-800">
                Aniversários do mês
              </h3>
            </div>
            <Link
              href="/dashboard/student/birthdays"
              className="inline-flex items-center min-h-11 text-xs text-blue-700 hover:text-blue-800 font-medium"
            >
              Ver todos
            </Link>
          </div>

          {upcomingBirthdays.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-slate-500">
              <Cake className="w-8 h-8 mb-2 text-slate-300" />
              <p className="text-sm">Nenhum aniversário este mês</p>
            </div>
          ) : (
            <div className="space-y-2">
              {upcomingBirthdays.slice(0, 5).map((b) => {
                const isToday =
                  b.nextBirthday === todayCivil(now);
                return (
                  <div
                    key={b.id}
                    className="flex items-center justify-between p-3 rounded-xl hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isToday ? "bg-pink-500" : "bg-pink-100"
                        }`}
                      >
                        <Cake
                          className={`w-4 h-4 ${
                            isToday ? "text-white" : "text-pink-500"
                          }`}
                        />
                      </div>
                      <div>
                        <p className="text-sm font-medium text-slate-800">
                          {b.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {b.ageTurning} anos
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-medium text-slate-700">
                        {formatCivilDateBR(b.nextBirthday, {
                          day: "2-digit",
                          month: "short",
                        })}
                      </p>
                      {isToday && (
                        <span className="text-xs bg-pink-100 text-pink-700 px-1.5 py-0.5 rounded-full font-medium">
                          Hoje!
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── Ações rápidas ── */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5">
        <h3 className="text-sm font-semibold text-slate-700 mb-4">
          Ações rápidas
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            {
              href: "/dashboard/student/new-student",
              label: "Novo Aluno",
              icon: <Users className="w-5 h-5 text-blue-600" />,
              bg: "bg-blue-50 hover:bg-blue-100",
            },
            {
              href: "/dashboard/classes/new-class",
              label: "Nova Turma",
              icon: <BookOpen className="w-5 h-5 text-green-700" />,
              bg: "bg-green-50 hover:bg-green-100",
            },
            {
              href: "/dashboard/finans",
              label: "Financeiro",
              icon: <Wallet className="w-5 h-5 text-amber-700" />,
              bg: "bg-amber-50 hover:bg-amber-100",
            },
            {
              href: "/dashboard/student/birthdays",
              label: "Aniversários",
              icon: <Cake className="w-5 h-5 text-pink-500" />,
              bg: "bg-pink-50 hover:bg-pink-100",
            },
          ].map((action) => (
            <Link
              key={action.href}
              href={action.href}
              className={`${action.bg} rounded-xl p-4 flex flex-col items-center gap-2 transition-colors group`}
            >
              <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center shadow-sm group-hover:shadow transition-shadow">
                {action.icon}
              </div>
              <span className="text-xs font-medium text-slate-700 text-center">
                {action.label}
              </span>
            </Link>
          ))}
        </div>
      </div>

      {/* ── Últimas transações ── */}
      {transactions.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-sm font-semibold text-slate-800">
              Últimas transações
            </h3>
            <Link
              href="/dashboard/finans"
              className="inline-flex items-center min-h-11 text-xs text-blue-700 hover:text-blue-800 font-medium gap-1"
            >
              Ver todas <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="space-y-2">
            {transactions.slice(0, 5).map((t) => {
              const isIncome = t.type === "income";
              const isPaid = t.status === "paid";
              return (
                <div
                  key={t.id}
                  className="flex items-center justify-between p-3 rounded-xl hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                        isIncome ? "bg-green-100" : "bg-red-100"
                      }`}
                    >
                      <Wallet
                        className={`w-4 h-4 ${
                          isIncome ? "text-green-700" : "text-red-700"
                        }`}
                      />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-slate-800">
                        {t.description ?? (isIncome ? "Receita" : "Despesa")}
                      </p>
                      <p className="text-xs text-slate-500">
                        {formatCivilDateBR(t.date)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`text-sm font-semibold ${
                        isIncome ? "text-green-700" : "text-red-700"
                      }`}
                    >
                      {isIncome ? "+" : "-"} {currency(t.valueCents)}
                    </span>
                    <span
                      className={`hidden sm:flex items-center gap-1 text-xs px-2 py-0.5 rounded-full font-medium ${
                        isPaid
                          ? "bg-green-100 text-green-700"
                          : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {isPaid ? (
                        <CheckCircle className="w-3 h-3" />
                      ) : (
                        <Clock className="w-3 h-3" />
                      )}
                      {isPaid ? "Pago" : "Pendente"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Empty state (sem dados) ── */}
      {students.length === 0 &&
        classes.length === 0 &&
        transactions.length === 0 && (
          <div className="bg-gradient-to-br from-blue-50 to-indigo-50 rounded-2xl border border-blue-100 p-8 text-center">
            <div className="w-14 h-14 bg-blue-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <GraduationCap className="w-7 h-7 text-blue-600" />
            </div>
            <h3 className="text-base font-semibold text-slate-800 mb-1">
              Bem-vindo ao Seu GRE!
            </h3>
            <p className="text-sm text-slate-500 mb-6 max-w-sm mx-auto">
              Comece cadastrando sua primeira turma e seus alunos para ver o
              dashboard tomar vida.
            </p>
            <div className="flex gap-3 justify-center flex-wrap">
              <Link
                href="/dashboard/classes/new-class"
                className="flex items-center gap-2 min-h-11 px-4 py-2.5 bg-white border border-slate-500 text-slate-700 rounded-xl hover:bg-slate-50 text-sm font-medium"
              >
                <BookOpen className="w-4 h-4" />
                Criar primeira turma
              </Link>
              <Link
                href="/dashboard/student/new-student"
                className="flex items-center gap-2 min-h-11 px-4 py-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 text-sm font-medium"
              >
                <Users className="w-4 h-4" aria-hidden="true" />
                Cadastrar primeiro aluno
              </Link>
            </div>
          </div>
        )}
        </>
      )}
    </div>
  );
}

// Needed for the empty state icon import
function GraduationCap({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
      <path d="M6 12v5c3 3 9 3 12 0v-5" />
    </svg>
  );
}
