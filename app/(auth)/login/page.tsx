"use client";
import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUser } from "@/app/contexts/UserContext";

const inputClassName =
  "w-full px-4 py-2 text-gray-700 border border-gray-300 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-400 focus:border-blue-400 transition";
const labelClassName = "block text-sm font-medium text-gray-700 mb-1";

export default function Login() {
  const router = useRouter();
  const { user, isLoading: sessionLoading, signIn, resetPassword } = useUser();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const [showReset, setShowReset] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetError, setResetError] = useState("");
  const [resetSuccess, setResetSuccess] = useState("");
  const [isResetting, setIsResetting] = useState(false);

  // Já autenticado: não faz sentido ficar na tela de login.
  useEffect(() => {
    if (!sessionLoading && user) {
      router.replace("/dashboard");
    }
  }, [sessionLoading, user, router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    const result = await signIn(email, password);

    setIsLoading(false);

    if (result.error) {
      setError(result.error);
      return;
    }

    router.push("/dashboard");
  };

  const handleResetSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setIsResetting(true);
    setResetError("");
    setResetSuccess("");

    const result = await resetPassword(resetEmail);

    setIsResetting(false);

    if (result.error) {
      setResetError(result.error);
      return;
    }

    setResetSuccess(
      "Se o e-mail estiver cadastrado, você receberá um link para redefinir a senha."
    );
  };

  return (
    <div className="flex items-center justify-center min-h-screen from-blue-50 to-blue-100 p-4">
      <div className="w-full max-w-md bg-white shadow-xl rounded-2xl p-8 animate-fadeIn">
        <h1 className="text-2xl font-semibold text-center text-gray-800 mb-6">
          Fazer Login
        </h1>

        <form onSubmit={handleSubmit} method="post" className="space-y-5">
          <div>
            <label htmlFor="login-email" className={labelClassName}>
              Email
            </label>
            <input
              id="login-email"
              name="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              className={inputClassName}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "login-error" : undefined}
              required
            />
          </div>

          <div>
            <label htmlFor="login-password" className={labelClassName}>
              Senha
            </label>
            <input
              id="login-password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              className={inputClassName}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "login-error" : undefined}
              required
            />
          </div>

          {error && (
            <p
              id="login-error"
              role="alert"
              className="text-red-600 text-sm text-center bg-red-50 p-2 rounded-lg border border-red-200"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className={`w-full py-2 rounded-lg text-white font-medium transition-all ${
              isLoading
                ? "bg-blue-400 cursor-not-allowed"
                : "bg-blue-600 hover:bg-blue-700 shadow-lg hover:shadow-xl"
            }`}
          >
            {isLoading ? "Entrando..." : "Entrar"}
          </button>
        </form>

        <div className="text-center mt-4">
          <button
            type="button"
            onClick={() => {
              setShowReset((prev) => !prev);
              setResetEmail(email);
              setResetError("");
              setResetSuccess("");
            }}
            aria-expanded={showReset}
            className="text-sm text-blue-600 font-medium hover:underline"
          >
            Esqueci minha senha
          </button>
        </div>

        {showReset && (
          <form
            onSubmit={handleResetSubmit}
            method="post"
            className="space-y-4 mt-4 border-t border-gray-100 pt-4"
          >
            <div>
              <label htmlFor="reset-email" className={labelClassName}>
                E-mail da conta
              </label>
              <input
                id="reset-email"
                name="reset-email"
                autoComplete="email"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                type="email"
                className={inputClassName}
                aria-invalid={resetError ? true : undefined}
                aria-describedby={
                  resetError
                    ? "reset-error"
                    : resetSuccess
                      ? "reset-success"
                      : undefined
                }
                required
              />
            </div>

            {resetError && (
              <p
                id="reset-error"
                role="alert"
                className="text-red-600 text-sm text-center bg-red-50 p-2 rounded-lg border border-red-200"
              >
                {resetError}
              </p>
            )}

            {resetSuccess && (
              <p
                id="reset-success"
                role="status"
                className="text-green-700 text-sm text-center bg-green-50 p-2 rounded-lg border border-green-200"
              >
                {resetSuccess}
              </p>
            )}

            <button
              type="submit"
              disabled={isResetting}
              className={`w-full py-2 rounded-lg text-white font-medium transition-all ${
                isResetting
                  ? "bg-blue-400 cursor-not-allowed"
                  : "bg-blue-600 hover:bg-blue-700 shadow-lg hover:shadow-xl"
              }`}
            >
              {isResetting ? "Enviando..." : "Enviar link de recuperação"}
            </button>
          </form>
        )}

        <p className="text-sm text-gray-600 text-center mt-4">
          Ainda não tem conta?{" "}
          <Link
            href="/register"
            className="text-blue-600 font-medium hover:underline"
          >
            Criar Conta
          </Link>
        </p>

        <p className="text-xs text-gray-400 text-center mt-6">
          <Link href="/privacidade" className="hover:underline">
            Política de Privacidade
          </Link>
        </p>
      </div>
    </div>
  );
}
