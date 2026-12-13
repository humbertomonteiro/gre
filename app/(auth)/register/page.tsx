"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { makeCreateUserUseCase } from "../../../core/main/factories/auth/makeCreateUserUseCase";
import { useRouter } from "next/navigation";
import { useUser } from "@/app/contexts/UserContext";
import FormField, { inputClassName } from "@/app/components/ui/FormField";
import SubmitButton from "@/app/components/ui/SubmitButton";
import {
  FieldErrors,
  REGISTER_FORM_ORDER,
  focusFirstFieldError,
  registerFieldError,
  validateRegisterForm,
} from "@/app/lib/fieldErrors";
import { friendlyErrorMessage } from "@/app/lib/friendlyError";

export default function Register() {
  const router = useRouter();
  const { user, isLoading: sessionLoading } = useUser();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const formRef = useRef<HTMLFormElement>(null);

  // Já autenticado: vai direto para o dashboard.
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
    if (loading) return;

    const errors = validateRegisterForm({ name, email, password });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      focusFirstFieldError(
        errors,
        REGISTER_FORM_ORDER,
        formRef.current ?? document
      );
      return;
    }

    setLoading(true);
    setError("");

    const createUser = makeCreateUserUseCase();

    const result = await createUser.execute({
      name: name.trim(),
      email: email.trim(),
      password,
    });

    setLoading(false);

    if (result.error) {
      const message = friendlyErrorMessage(
        result.error,
        "Não foi possível criar a conta. Tente novamente."
      );
      const fieldError = registerFieldError(message);
      if (fieldError) {
        const next = { [fieldError.field]: fieldError.message };
        setFieldErrors(next);
        focusFirstFieldError(next, REGISTER_FORM_ORDER, formRef.current ?? document);
      } else {
        setError(message);
      }
      return;
    }

    // O cadastro já autentica no Firebase Auth: entra direto.
    router.push("/dashboard");
  };

  return (
    <div className="flex items-center justify-center min-h-screen from-blue-50 to-blue-100 p-4">
      <div className="w-full max-w-md bg-white shadow-xl rounded-2xl p-8 animate-fadeIn">
        <h1 className="text-2xl font-semibold text-center text-gray-800 mb-6">
          Criar Conta
        </h1>

        <form
          ref={formRef}
          onSubmit={handleSubmit}
          method="post"
          noValidate
          className="space-y-5"
        >
          <FormField name="name" label="Nome" required error={fieldErrors.name}>
            <input
              name="name"
              autoComplete="name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                clearFieldError("name");
              }}
              type="text"
              className={inputClassName(Boolean(fieldErrors.name), "px-4 shadow-sm")}
              required
              disabled={loading}
            />
          </FormField>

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
              disabled={loading}
            />
          </FormField>

          <FormField
            name="password"
            label="Senha"
            required
            hint="Pelo menos 6 caracteres."
            error={fieldErrors.password}
          >
            <input
              name="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                clearFieldError("password");
              }}
              type="password"
              className={inputClassName(Boolean(fieldErrors.password), "px-4 shadow-sm")}
              required
              disabled={loading}
            />
          </FormField>

          {error && (
            <p
              id="register-error"
              role="alert"
              className="text-red-700 text-sm text-center bg-red-50 p-2 rounded-lg border border-red-200"
            >
              {error}
            </p>
          )}

          <SubmitButton
            type="submit"
            loading={loading}
            loadingLabel="Cadastrando..."
            className="w-full"
          >
            Cadastrar
          </SubmitButton>
        </form>

        <p className="text-sm text-gray-600 text-center mt-4">
          Já tem conta?{" "}
          <Link
            href="/login"
            className="inline-flex items-center min-h-11 text-blue-700 font-medium hover:underline"
          >
            Fazer Login
          </Link>
        </p>

        <p className="text-xs text-slate-500 text-center mt-2">
          Ao criar a conta, você concorda com a{" "}
          <Link
            href="/privacidade"
            className="inline-flex items-center min-h-11 px-1 hover:underline"
          >
            Política de Privacidade
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
