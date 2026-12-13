import { AppError } from "@/core/errors/AppErrors";

/**
 * Traduz erros técnicos (Firebase, rede, códigos crus) para mensagens
 * amigáveis em pt-BR, seguras para exibir ao usuário.
 *
 * Regras:
 * - Erros de domínio (AppError com status < 500) já trazem mensagens
 *   em pt-BR escritas para o usuário — são preservadas.
 * - Erros do Firebase/Firestore são mapeados pelo código.
 * - Qualquer mensagem que pareça técnica (códigos, inglês do SDK,
 *   detalhes internos) é substituída pelo fallback.
 */

const FIREBASE_CODE_MESSAGES: Record<string, string> = {
  // Firestore / serviços
  "permission-denied":
    "Você não tem permissão para acessar estes dados. Se o problema continuar, saia e entre novamente.",
  unavailable:
    "O serviço está temporariamente indisponível. Verifique sua conexão e tente novamente.",
  unauthenticated: "Sua sessão expirou. Faça login novamente.",
  "not-found": "O registro solicitado não foi encontrado.",
  "already-exists": "Este registro já existe.",
  "resource-exhausted":
    "O limite de uso foi atingido no momento. Tente novamente em alguns minutos.",
  "deadline-exceeded":
    "A operação demorou demais para responder. Tente novamente.",
  cancelled: "A operação foi cancelada. Tente novamente.",
  "failed-precondition":
    "Não foi possível concluir a operação no estado atual. Atualize a página e tente novamente.",
  aborted: "A operação foi interrompida. Tente novamente.",
  "out-of-range": "Algum valor informado está fora do permitido.",
  unimplemented: "Esta operação não está disponível no momento.",
  internal: "Ocorreu um erro interno. Tente novamente em instantes.",
  "data-loss": "Ocorreu um erro ao acessar os dados. Tente novamente.",
  unknown: "Ocorreu um erro inesperado. Tente novamente.",

  // Firebase Auth
  "auth/invalid-credential": "E-mail ou senha incorretos.",
  "auth/wrong-password": "E-mail ou senha incorretos.",
  "auth/user-not-found": "E-mail ou senha incorretos.",
  "auth/invalid-email": "O e-mail informado é inválido.",
  "auth/email-already-in-use": "Este e-mail já está cadastrado.",
  "auth/weak-password": "A senha é muito fraca. Use pelo menos 6 caracteres.",
  "auth/too-many-requests":
    "Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.",
  "auth/network-request-failed":
    "Falha de conexão. Verifique sua internet e tente novamente.",
  "auth/requires-recent-login":
    "Por segurança, confirme sua senha para continuar.",
  "auth/user-disabled": "Esta conta foi desativada.",
  "auth/operation-not-allowed": "Esta operação não está disponível.",
};

/** Trechos que indicam mensagem técnica/crua — nunca exibir ao usuário. */
const TECHNICAL_MARKERS = [
  "missing or insufficient permissions",
  "permission_denied",
  "firebaseerror",
  "firestore/",
  "auth/",
  "grpc",
  "http error",
  "failed to fetch",
  "networkerror",
  "network request failed",
  "quota exceeded",
  "the operation was aborted",
  "econnrefused",
  "enotfound",
  "socket",
  "unexpected token",
  "cannot read propert",
  "is not a function",
  "undefined is not",
];

function looksTechnical(message: string): boolean {
  const lower = message.toLowerCase();
  return TECHNICAL_MARKERS.some((marker) => lower.includes(marker));
}

function extractCode(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const code = (error as { code?: unknown }).code;
  if (typeof code !== "string") return null;
  return code;
}

function extractMessage(error: unknown): string | null {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  return null;
}

/**
 * Retorna uma mensagem segura para exibir ao usuário.
 * `fallback` é usado quando não há tradução conhecida.
 */
export function friendlyErrorMessage(
  error: unknown,
  fallback = "Algo deu errado. Tente novamente."
): string {
  // 1) Código do Firebase (Auth/Firestore) tem prioridade.
  const code = extractCode(error);
  if (code) {
    const bare = code.includes("/") ? code : code;
    const mapped =
      FIREBASE_CODE_MESSAGES[bare] ??
      FIREBASE_CODE_MESSAGES[code.replace(/^firestore\//, "")];
    if (mapped) return mapped;
  }

  const message = extractMessage(error);

  // 2) Erros de domínio (validação etc.) já são mensagens de usuário.
  if (error instanceof AppError && error.statusCode < 500) {
    return message && !looksTechnical(message) ? message : fallback;
  }

  // 3) Mensagens conhecidas do SDK/rede vindas em texto.
  if (message) {
    const lower = message.toLowerCase();
    if (lower.includes("missing or insufficient permissions")) {
      return FIREBASE_CODE_MESSAGES["permission-denied"];
    }
    if (
      lower.includes("failed to fetch") ||
      lower.includes("networkerror") ||
      lower.includes("network request failed") ||
      lower.includes("offline")
    ) {
      return "Falha de conexão. Verifique sua internet e tente novamente.";
    }
    if (lower.includes("the operation was aborted")) {
      return "A operação demorou demais para responder. Tente novamente.";
    }
    // Mensagem curta, sem marcas técnicas: provavelmente já é de usuário
    // (ex.: mensagens montadas pelos casos de uso).
    if (!looksTechnical(message) && message.length <= 240) {
      return message;
    }
  }

  return fallback;
}
