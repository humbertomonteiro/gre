import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import {
  PORTAL_LINK_RATE_LIMIT,
  PORTAL_LINK_RATE_WINDOW_MS,
  PORTAL_SESSION_TTL_MS,
} from "./portalTypes";

/**
 * Núcleo de segurança da Área do Responsável (somente servidor).
 *
 * - Link mágico: token aleatório forte; no banco fica apenas o hash
 *   SHA-256, com expiração curta e uso único.
 * - Sessão: cookie assinado com HMAC-SHA256 usando
 *   `PORTAL_SESSION_SECRET`. Sem o segredo (ou com segredo curto),
 *   o portal se declara indisponível em vez de operar inseguro.
 * - Revogação: a sessão carrega a versão de sessão de cada aluno;
 *   desabilitar/revogar incrementa a versão no servidor e as
 *   sessões antigas deixam de valer imediatamente.
 */

export interface PortalSessionPayload {
  /** E-mail do responsável autenticado pelo link. */
  email: string;
  /** Alunos vinculados ao e-mail no momento da emissão. */
  studentIds: string[];
  /** Versão de sessão de cada aluno no momento da emissão. */
  versions: Record<string, number>;
  /** Emissão (epoch ms). */
  iat: number;
  /** Expiração (epoch ms). */
  exp: number;
}

/** Segredo de sessão presente e com tamanho mínimo aceitável? */
export function isPortalSecretConfigured(secret: string | undefined): boolean {
  return typeof secret === "string" && secret.trim().length >= 32;
}

export function getPortalSecret(): string | null {
  const secret = process.env.PORTAL_SESSION_SECRET;
  return isPortalSecretConfigured(secret) ? (secret as string) : null;
}

/** Gera um token de link mágico (256 bits, base64url). */
export function generatePortalToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Hash do token guardado no banco (o token puro nunca é persistido). */
export function hashPortalToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function base64urlEncode(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}

function base64urlDecode(input: string): string {
  return Buffer.from(input, "base64url").toString("utf8");
}

function hmac(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value, "utf8").digest("base64url");
}

/** Assina o payload de sessão: `base64url(payload).base64url(hmac)`. */
export function signPortalSession(
  payload: Omit<PortalSessionPayload, "iat" | "exp">,
  secret: string,
  now: number = Date.now()
): string {
  const full: PortalSessionPayload = {
    ...payload,
    iat: now,
    exp: now + PORTAL_SESSION_TTL_MS,
  };
  const body = base64urlEncode(JSON.stringify(full));
  return `${body}.${hmac(body, secret)}`;
}

/**
 * Verifica assinatura e expiração da sessão. Qualquer problema
 * (formato, assinatura, expiração) retorna null — sem distinguir o
 * motivo para quem chama.
 */
export function verifyPortalSession(
  value: string | null | undefined,
  secret: string,
  now: number = Date.now()
): PortalSessionPayload | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 2) return null;
  const [body, signature] = parts;

  const expected = hmac(body, secret);
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  let payload: PortalSessionPayload;
  try {
    payload = JSON.parse(base64urlDecode(body)) as PortalSessionPayload;
  } catch {
    return null;
  }
  if (
    typeof payload.email !== "string" ||
    !Array.isArray(payload.studentIds) ||
    typeof payload.versions !== "object" ||
    payload.versions === null ||
    typeof payload.exp !== "number"
  ) {
    return null;
  }
  if (payload.exp <= now) return null;
  return payload;
}

export interface PortalRateLimitRecord {
  count: number;
  windowStart: number;
}

export interface PortalRateLimitDecision {
  allowed: boolean;
  /** Registro atualizado a persistir quando `allowed`. */
  next: PortalRateLimitRecord;
}

/**
 * Janela fixa de limite de pedidos de link. Função pura: recebe o
 * registro atual (ou null) e decide; quem chama persiste `next`.
 */
export function evaluatePortalRateLimit(
  record: PortalRateLimitRecord | null,
  now: number = Date.now(),
  limit: number = PORTAL_LINK_RATE_LIMIT,
  windowMs: number = PORTAL_LINK_RATE_WINDOW_MS
): PortalRateLimitDecision {
  if (!record || now - record.windowStart >= windowMs) {
    return { allowed: true, next: { count: 1, windowStart: now } };
  }
  if (record.count >= limit) {
    return { allowed: false, next: record };
  }
  return {
    allowed: true,
    next: { count: record.count + 1, windowStart: record.windowStart },
  };
}

/**
 * Filtra os alunos da sessão que continuam acessíveis: acesso
 * habilitado e versão de sessão igual à emitida. É aqui que
 * desabilitar/revogar corta sessões já abertas.
 */
export function filterAccessibleStudentIds(
  payload: PortalSessionPayload,
  settingsByStudentId: Map<
    string,
    { enabled: boolean; sessionVersion: number } | null
  >
): string[] {
  return payload.studentIds.filter((studentId) => {
    const settings = settingsByStudentId.get(studentId);
    if (!settings || !settings.enabled) return false;
    return settings.sessionVersion === (payload.versions[studentId] ?? -1);
  });
}
