"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { makeCreateUserUseCase } from "../../../core/main/factories/auth/makeCreateUserUseCase";
import { useRouter } from "next/navigation";
import { useUser } from "@/app/contexts/UserContext";

const inputClassName =
  "w-full px-4 py-2 text-gray-700 border border-gray-300 rounded-lg shadow-sm focus:ring-2 focus:ring-blue-400 focus:border-blue-400 transition";
const labelClassName = "block text-sm font-medium text-gray-700 mb-1";

export default function Register() {
  const router = useRouter();
  const { user, isLoading: sessionLoading } = useUser();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // Já autenticado: vai direto para o dashboard.
  useEffect(() => {
    if (!sessionLoading && user) {
      router.replace("/dashboard");
    }
  }, [sessionLoading, user, router]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");

    const createUser = makeCreateUserUseCase();

    const result = await createUser.execute({
      name,
      email,
      password,
    });

    setLoading(false);

    if (result.error) {
      setError(result.error.message);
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

        <form onSubmit={handleSubmit} method="post" className="space-y-5">
          <div>
            <label htmlFor="register-name" className={labelClassName}>
              Nome
            </label>
            <input
              id="register-name"
              name="name"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              type="text"
              className={inputClassName}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "register-error" : undefined}
              required
            />
          </div>

          <div>
            <label htmlFor="register-email" className={labelClassName}>
              Email
            </label>
            <input
              id="register-email"
              name="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              className={inputClassName}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "register-error" : undefined}
              required
            />
          </div>

          <div>
            <label htmlFor="register-password" className={labelClassName}>
              Senha
            </label>
            <input
              id="register-password"
              name="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              type="password"
              className={inputClassName}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "register-error" : undefined}
              required
            />
          </div>

          {error && (
            <p
              id="register-error"
              role="alert"
              className="text-red-600 text-sm text-center bg-red-50 p-2 rounded-lg border border-red-200"
            >
              {error}
            </p>
          )}

          <button
            disabled={loading}
            type="submit"
            className={`w-full py-2 rounded-lg text-white font-medium transition-all ${
              loading
                ? "bg-blue-400 cursor-not-allowed"
                : "bg-blue-600 hover:bg-blue-700 shadow-lg hover:shadow-xl"
            }`}
          >
            {loading ? "Cadastrando..." : "Cadastrar"}
          </button>
        </form>

        <p className="text-sm text-gray-600 text-center mt-4">
          Já tem conta?{" "}
          <Link
            href="/login"
            className="text-blue-600 font-medium hover:underline"
          >
            Fazer Login
          </Link>
        </p>

        <p className="text-xs text-gray-400 text-center mt-6">
          Ao criar a conta, você concorda com a{" "}
          <Link href="/privacidade" className="hover:underline">
            Política de Privacidade
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
