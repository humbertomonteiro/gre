"use client";
import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUser } from "@/app/contexts/UserContext";
import FormField, { inputClassName } from "@/app/components/ui/FormField";
import SubmitButton from "@/app/components/ui/SubmitButton";
import {
  FieldErrors,
  LOGIN_FORM_ORDER,
  focusFirstFieldError,
  validateLoginForm,
  validateResetForm,
} from "@/app/lib/fieldErrors";

export default function Login() {
  const router = useRouter();
  const { user, isLoading: sessionLoading, signIn, resetPassword } = useUser();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [isLoading, setIsLoading] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const [showReset, setShowReset] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetError, setResetError] = useState("");
  const [resetFieldErrors, setResetFieldErrors] = useState<FieldErrors>({});
  const [resetSuccess, setResetSuccess] = useState("");
  const [isResetting, setIsResetting] = useState(false);
  const resetFormRef = useRef<HTMLFormElement>(null);

  // Já autenticado: não faz sentido ficar na tela de login.
  useEffect(() => {
    if (!sessionLoading && user) {
      router.replace("/dashboard");
    }
  }, [sessionLoading, user, router]);

  const clearFieldError = (field: string) =>
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    const errors = validateLoginForm({ email, password });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstFieldError(errors, LOGIN_FORM_ORDER, formRef.current ?? document);
      return;
    }

    setIsLoading(true);
    setError("");

    const result = await signIn(email.trim(), password);

    setIsLoading(false);

    if (result.error) {
      setError(result.error);
      // Credenciais recusadas: devolve o foco ao campo de e-mail.
      focusFirstFieldError(
        { email: result.error },
        LOGIN_FORM_ORDER,
        formRef.current ?? document
      );
      return;
    }

    router.push("/dashboard");
  };

  const handleResetSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isResetting) return;

    const errors = validateResetForm(resetEmail);
    setResetFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstFieldError(
        errors,
        ["resetEmail"],
        resetFormRef.current ?? document
      );
      return;
    }

    setIsResetting(true);
    setResetError("");
    setResetSuccess("");

    const result = await resetPassword(resetEmail.trim());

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

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          method="post"
          noValidate
          className="space-y-5"
        >
          <FormField name="email" label="E-mail" required error={fieldErrors.email}>
            <input
              name="email"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clearFieldError("email");
              }}
              type="email"
              className={inputClassName(Boolean(fieldErrors.email), "px-4 shadow-sm")}
              required
              disabled={isLoading}
            />
          </FormField>

          <FormField
            name="password"
            label="Senha"
            required
            error={fieldErrors.password}
          >
            <input
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                clearFieldError("password");
              }}
              type="password"
              className={inputClassName(Boolean(fieldErrors.password), "px-4 shadow-sm")}
              required
              disabled={isLoading}
            />
          </FormField>

          {error && (
            <p
              id="login-error"
              role="alert"
              className="text-red-700 text-sm text-center bg-red-50 p-2 rounded-lg border border-red-200"
            >
              {error}
            </p>
          )}

          <SubmitButton
            type="submit"
            loading={isLoading}
            loadingLabel="Entrando..."
            className="w-full"
          >
            Entrar
          </SubmitButton>
        </form>

        <div className="text-center mt-2">
          <button
            type="button"
            onClick={() => {
              setShowReset((prev) => !prev);
              setResetEmail(email);
              setResetError("");
              setResetSuccess("");
              setResetFieldErrors({});
            }}
            aria-expanded={showReset}
            className="inline-flex items-center min-h-11 px-3 text-sm text-blue-700 font-medium hover:underline"
          >
            Esqueci minha senha
          </button>
        </div>

        {showReset && (
          <form
            ref={resetFormRef}
            onSubmit={handleResetSubmit}
            method="post"
            noValidate
            className="space-y-4 mt-4 border-t border-gray-100 pt-4"
          >
            <FormField
              name="resetEmail"
              label="E-mail da conta"
              required
              error={resetFieldErrors.resetEmail}
            >
              <input
                name="reset-email"
                autoComplete="email"
                value={resetEmail}
                onChange={(e) => {
                  setResetEmail(e.target.value);
                  setResetFieldErrors({});
                }}
                type="email"
                className={inputClassName(
                  Boolean(resetFieldErrors.resetEmail),
                  "px-4 shadow-sm"
                )}
                required
                disabled={isResetting}
              />
            </FormField>

            {resetError && (
              <p
                id="reset-error"
                role="alert"
                className="text-red-700 text-sm text-center bg-red-50 p-2 rounded-lg border border-red-200"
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

            <SubmitButton
              type="submit"
              loading={isResetting}
              loadingLabel="Enviando..."
              className="w-full"
            >
              Enviar link de recuperação
            </SubmitButton>
          </form>
        )}

        <p className="text-sm text-gray-600 text-center mt-4">
          Ainda não tem conta?{" "}
          <Link
            href="/register"
            className="inline-flex items-center min-h-11 text-blue-700 font-medium hover:underline"
          >
            Criar Conta
          </Link>
        </p>

        <p className="text-xs text-slate-500 text-center mt-2">
          <Link
            href="/privacidade"
            className="inline-flex items-center min-h-11 px-2 hover:underline"
          >
            Política de Privacidade
          </Link>
        </p>
      </div>
    </div>
  );
}
