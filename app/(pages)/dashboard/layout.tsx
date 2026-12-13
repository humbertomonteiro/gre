"use client";

import { ReactNode, useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Users,
  BookOpen,
  LayoutDashboard,
  Wallet,
  Menu,
  X,
  Bell,
  LogOut,
  GraduationCap,
  ChevronRight,
  AlertCircle,
  Clock,
  ShieldCheck,
  School,
} from "lucide-react";
import { useUser } from "@/app/contexts/UserContext";
import { useMonthlyPayment } from "@/app/contexts/MonthlyPaymentContext";

// ─── navegação ────────────────────────────────────────────────────────────────

const navigation = [
  {
    name: "Visão Geral",
    href: "/dashboard",
    icon: LayoutDashboard,
    exact: true,
  },
  { name: "Alunos", href: "/dashboard/student", icon: Users, exact: false },
  { name: "Turmas", href: "/dashboard/classes", icon: BookOpen, exact: false },
  { name: "Financeiro", href: "/dashboard/finans", icon: Wallet, exact: false },
  { name: "Escola", href: "/dashboard/escola", icon: School, exact: false },
  {
    name: "Privacidade",
    href: "/dashboard/privacidade",
    icon: ShieldCheck,
    exact: false,
  },
];

function isActive(pathname: string, href: string, exact: boolean) {
  return exact ? pathname === href : pathname.startsWith(href);
}

function SidebarUser({
  name,
  email,
  initials,
  onLogout,
}: {
  name?: string;
  email?: string;
  initials: string;
  onLogout: () => void;
}) {
  return (
    <div className="flex items-center gap-3 px-2 py-2 rounded-xl hover:bg-slate-50 transition-colors">
      <div className="w-8 h-8 bg-linear-to-br from-blue-500 to-blue-700 rounded-full flex items-center justify-center shrink-0">
        <span className="text-xs font-bold text-white">{initials}</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-800 truncate">{name}</p>
        <p className="text-xs text-slate-500 truncate">{email}</p>
      </div>
      <button
        onClick={onLogout}
        aria-label="Sair"
        title="Sair"
        className="flex items-center justify-center min-w-11 min-h-11 rounded-lg hover:bg-red-50 text-slate-500 hover:text-red-600 transition-colors"
      >
        <LogOut className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}


function NavItem({
  item,
  pathname,
  onClick,
}: {
  item: (typeof navigation)[number];
  pathname: string;
  onClick?: () => void;
}) {
  const active = isActive(pathname, item.href, item.exact);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 min-h-11 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 group ${
        active
          ? "bg-blue-600 text-white shadow-sm"
          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      }`}
    >
      <Icon
        aria-hidden="true"
        className={`w-4 h-4 shrink-0 ${
          active ? "text-white" : "text-slate-500 group-hover:text-slate-600"
        }`}
      />
      <span className="flex-1">{item.name}</span>
      {active && <ChevronRight className="w-3.5 h-3.5 text-blue-200" aria-hidden="true" />}
    </Link>
  );
}

// ─── painel de notificações ───────────────────────────────────────────────────

function NotificationPanel({ onClose }: { onClose: () => void }) {
  const { overdueItems, pendingTodayItems } = useMonthlyPayment();

  const total = overdueItems.length + pendingTodayItems.length;

  return (
    <div
      role="dialog"
      aria-label="Notificações"
      className="absolute right-0 top-full mt-2 w-80 bg-white rounded-2xl shadow-xl border border-slate-200 z-50 overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <Bell className="w-4 h-4 text-slate-600" aria-hidden="true" />
          <span className="text-sm font-semibold text-slate-800">
            Notificações
          </span>
          {total > 0 && (
            <span className="bg-red-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
              {total}
            </span>
          )}
        </div>
        <button
          onClick={onClose}
          aria-label="Fechar notificações"
          className="flex items-center justify-center min-w-11 min-h-11 -my-1 -mr-2 hover:bg-slate-100 rounded-lg transition-colors"
        >
          <X className="w-4 h-4 text-slate-500" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-80 overflow-y-auto">
        {total === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-slate-500">
            <Bell className="w-8 h-8 text-slate-300 mb-2" aria-hidden="true" />
            <p className="text-sm">Nenhuma notificação</p>
          </div>
        ) : (
          <div>
            {/* Atrasados */}
            {overdueItems.length > 0 && (
              <div>
                <p className="px-4 py-2 text-[10px] font-bold text-slate-600 uppercase tracking-wider bg-slate-50">
                  Pagamentos em atraso
                </p>
                {overdueItems.map((item) => (
                  <Link
                    key={item.student.id}
                    href="/dashboard/finans"
                    onClick={onClose}
                    className="flex items-start gap-3 px-4 py-3 hover:bg-red-50 transition-colors border-b border-slate-50"
                  >
                    <div className="w-7 h-7 rounded-lg bg-red-100 flex items-center justify-center shrink-0 mt-0.5">
                      <AlertCircle className="w-3.5 h-3.5 text-red-500" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">
                        {item.student.name}
                      </p>
                      <p className="text-xs text-red-700 mt-0.5">
                        Venceu dia {item.student.paymentDay} —{" "}
                        {new Intl.NumberFormat("pt-BR", {
                          style: "currency",
                          currency: "BRL",
                        }).format(item.expectedValueCents / 100)}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}

            {/* Vencem hoje */}
            {pendingTodayItems.length > 0 && (
              <div>
                <p className="px-4 py-2 text-[10px] font-bold text-slate-600 uppercase tracking-wider bg-slate-50">
                  Vencem hoje
                </p>
                {pendingTodayItems.map((item) => (
                  <Link
                    key={item.student.id}
                    href="/dashboard/finans"
                    onClick={onClose}
                    className="flex items-start gap-3 px-4 py-3 hover:bg-amber-50 transition-colors border-b border-slate-50"
                  >
                    <div className="w-7 h-7 rounded-lg bg-amber-100 flex items-center justify-center shrink-0 mt-0.5">
                      <Clock className="w-3.5 h-3.5 text-amber-500" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">
                        {item.student.name}
                      </p>
                      <p className="text-xs text-amber-700 mt-0.5">
                        Vence hoje —{" "}
                        {new Intl.NumberFormat("pt-BR", {
                          style: "currency",
                          currency: "BRL",
                        }).format(item.expectedValueCents / 100)}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {total > 0 && (
        <div className="border-t border-slate-100 px-4 py-3">
          <Link
            href="/dashboard/finans"
            onClick={onClose}
            className="flex items-center justify-center min-h-11 text-center text-xs font-semibold text-blue-700 hover:text-blue-800"
          >
            Ver financeiro completo →
          </Link>
        </div>
      )}
    </div>
  );
}

// ─── layout ───────────────────────────────────────────────────────────────────

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isLoading, signOut } = useUser();
  const { overdueCount, pendingTodayItems } = useMonthlyPayment();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileCloseRef = useRef<HTMLButtonElement>(null);

  const notifTotal = overdueCount + pendingTodayItems.length;

  const closeNotifications = () => {
    setNotifOpen(false);
    bellRef.current?.focus();
  };

  const closeSidebar = () => {
    setSidebarOpen(false);
    menuButtonRef.current?.focus();
  };

  // Guard de sessão: só redireciona depois do primeiro estado
  // definitivo do Firebase Auth (sem "bounce" no F5).
  useEffect(() => {
    if (!isLoading && !user) {
      router.replace("/login");
    }
  }, [isLoading, user, router]);

  // Fecha o painel ao clicar fora
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Esc fecha notificações/menu mobile e devolve o foco ao botão
  useEffect(() => {
    if (!notifOpen && !sidebarOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (notifOpen) {
        setNotifOpen(false);
        bellRef.current?.focus();
      } else if (sidebarOpen) {
        setSidebarOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [notifOpen, sidebarOpen]);

  // Ao abrir o menu mobile, o foco vai para o botão de fechar
  useEffect(() => {
    if (sidebarOpen) mobileCloseRef.current?.focus();
  }, [sidebarOpen]);

  const handleLogout = async () => {
    await signOut();
    router.push("/login");
  };

  const initials = user?.name
    ? user.name
        .split(" ")
        .slice(0, 2)
        .map((n) => n[0])
        .join("")
        .toUpperCase()
    : "?";

  const currentPage =
    navigation.find((n) => isActive(pathname, n.href, n.exact))?.name ??
    "Dashboard";

  if (isLoading || !user) {
    return (
      <div
        className="flex h-screen items-center justify-center bg-slate-50"
        role="status"
        aria-live="polite"
      >
        <p className="text-sm text-slate-500">Carregando sua sessão…</p>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">
      {/* Atalho para leitores de tela/teclado: pula a navegação */}
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[100] focus:bg-white focus:text-blue-700 focus:px-4 focus:py-2 focus:rounded-lg focus:shadow-lg focus:font-medium"
      >
        Pular para o conteúdo
      </a>
      {/* ── Sidebar desktop ── */}
      <aside className="hidden lg:flex w-60 flex-col bg-white border-r border-slate-200 shrink-0">
        <div className="flex items-center gap-2.5 h-16 px-5 border-b border-slate-100 shrink-0">
          <div className="w-8 h-8 bg-blue-600 rounded-xl flex items-center justify-center shadow-sm">
            <GraduationCap className="w-4 h-4 text-white" />
          </div>
          <div className="flex gap-1 items-end justify-around text-black">
            Seu
            <div className="text-blue-600 font-bold leading-none text-2xl">
              GRE
            </div>
          </div>
        </div>

        <nav aria-label="Principal" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          <p className="px-3 mb-2 text-[10px] font-semibold text-slate-600 uppercase tracking-widest">
            Menu
          </p>
          {navigation.map((item) => (
            <NavItem key={item.href} item={item} pathname={pathname} />
          ))}
        </nav>

        <div className="shrink-0 border-t border-slate-100 p-3 space-y-1">
          <Link
            href="/privacidade"
            className="flex items-center min-h-11 px-2 py-1 text-xs text-slate-600 hover:text-slate-800 hover:underline"
          >
            Política de Privacidade
          </Link>
          <SidebarUser name={user?.name} email={user?.email} initials={initials} onLogout={handleLogout} />
        </div>
      </aside>

      {/* ── Sidebar mobile ── */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={closeSidebar}
          />
          <aside role="dialog" aria-modal="true" aria-label="Menu" className="absolute inset-y-0 left-0 w-64 bg-white flex flex-col shadow-xl">
            <div className="flex items-center justify-between h-16 px-5 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 bg-blue-600 rounded-xl flex items-center justify-center">
                  <GraduationCap className="w-4 h-4 text-white" />
                </div>
                <div className="flex gap-1 items-end justify-around text-black">
                  Seu
                  <div className="text-blue-600 font-bold leading-none text-2xl">
                    GRE
                  </div>
                </div>
              </div>
              <button
                ref={mobileCloseRef}
                onClick={closeSidebar}
                aria-label="Fechar menu"
                className="flex items-center justify-center min-w-11 min-h-11 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5 text-slate-600" aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="Principal" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {navigation.map((item) => (
                <NavItem
                  key={item.href}
                  item={item}
                  pathname={pathname}
                  onClick={() => setSidebarOpen(false)}
                />
              ))}
            </nav>

            <div className="shrink-0 border-t border-slate-100 p-3 space-y-1">
              <Link
                href="/privacidade"
                className="flex items-center min-h-11 px-2 py-1 text-xs text-slate-600 hover:text-slate-800 hover:underline"
              >
                Política de Privacidade
              </Link>
              <SidebarUser name={user?.name} email={user?.email} initials={initials} onLogout={handleLogout} />
            </div>
          </aside>
        </div>
      )}

      {/* ── Main ── */}
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        {/* Header */}
        <header className="flex items-center justify-between h-16 px-5 bg-white border-b border-slate-200 shrink-0">
          <div className="flex items-center gap-3">
            <button
              ref={menuButtonRef}
              onClick={() => setSidebarOpen(true)}
              aria-label="Abrir menu"
              aria-expanded={sidebarOpen}
              className="lg:hidden flex items-center justify-center min-w-11 min-h-11 rounded-lg hover:bg-slate-100"
            >
              <Menu className="w-5 h-5 text-slate-600" aria-hidden="true" />
            </button>
            <div>
              <h1 className="text-base font-semibold text-slate-800">
                {currentPage}
              </h1>
              <p className="text-xs text-slate-500 hidden sm:block">
                {new Date().toLocaleDateString("pt-BR", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Bell com dropdown */}
            <div className="relative" ref={notifRef}>
              <button
                ref={bellRef}
                onClick={() => setNotifOpen((o) => !o)}
                aria-label={
                  notifTotal > 0
                    ? `Notificações, ${notifTotal} pendente${notifTotal === 1 ? "" : "s"}`
                    : "Notificações"
                }
                aria-haspopup="dialog"
                aria-expanded={notifOpen}
                className="relative flex items-center justify-center min-w-11 min-h-11 rounded-lg hover:bg-slate-100 transition-colors"
              >
                <Bell className="w-5 h-5 text-slate-500" aria-hidden="true" />
                {notifTotal > 0 && (
                  <span className="absolute top-1 right-1 min-w-4 h-4 bg-red-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center px-0.5 border-2 border-white">
                    {notifTotal > 9 ? "9+" : notifTotal}
                  </span>
                )}
              </button>

              {notifOpen && (
                <NotificationPanel onClose={closeNotifications} />
              )}
            </div>

            <div className="w-8 h-8 bg-linear-to-br from-blue-500 to-blue-700 rounded-full flex items-center justify-center">
              <span className="text-xs font-bold text-white">{initials}</span>
            </div>
          </div>
        </header>

        <main id="conteudo" tabIndex={-1} className="flex-1 overflow-auto">{children}</main>
      </div>
    </div>
  );
}
