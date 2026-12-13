import {
  createPublicKey,
  createVerify,
  KeyObject,
  X509Certificate,
} from "node:crypto";

// Verificação manual de ID tokens do Firebase Auth, sem o
// `firebase-admin/auth`.
//
// Por quê: o firebase-admin 14 arrasta jwks-rsa 4 → jose 6 (ESM
// puro). No runtime da Vercel, o módulo externo é carregado via
// require() CommonJS e quebra com ERR_REQUIRE_ESM — todas as rotas
// que verificavam ID token respondiam 500 em produção. Aqui a
// verificação usa só `node:crypto` e o `fetch` global, seguindo o
// procedimento documentado pelo Firebase para verificar ID tokens
// com bibliotecas JWT de terceiros:
//
//   1. assinatura RS256 conferida com o certificado público do
//      `kid` (endpoint x509 do securetoken, com cache pelo
//      Cache-Control);
//   2. `aud` = projectId, `iss` = securetoken.google.com/<projectId>;
//   3. `exp`/`iat`/`auth_time` válidos (tolerância de relógio);
//   4. `sub` (uid) presente e não vazio.
//
// Só roda no servidor (rotas de API Node.js).

const CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
const CLOCK_SKEW_SECONDS = 60;
const DEFAULT_CERT_MAX_AGE_SECONDS = 300;

export class IdTokenVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IdTokenVerificationError";
  }
}

export interface VerifiedIdToken {
  uid: string;
  email?: string;
}

export interface VerifyIdTokenOptions {
  projectId?: string;
  fetchImpl?: typeof fetch;
  nowSeconds?: number;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

let certCache: CertCache | null = null;

/** Apenas para testes: limpa o cache de certificados. */
export function clearIdTokenCertCacheForTests(): void {
  certCache = null;
}

function resolveProjectId(options: VerifyIdTokenOptions): string {
  const projectId =
    options.projectId ??
    process.env.FIREBASE_ADMIN_PROJECT_ID ??
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) {
    throw new IdTokenVerificationError(
      "Projeto Firebase não configurado para verificar o ID token."
    );
  }
  return projectId;
}

function parseMaxAgeSeconds(cacheControl: string | null): number {
  const match = cacheControl?.match(/max-age=(\d+)/);
  if (!match) return DEFAULT_CERT_MAX_AGE_SECONDS;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) && seconds > 0
    ? seconds
    : DEFAULT_CERT_MAX_AGE_SECONDS;
}

async function fetchCerts(
  fetchImpl: typeof fetch,
  forceRefresh: boolean
): Promise<Record<string, string>> {
  const nowMs = Date.now();
  if (!forceRefresh && certCache && certCache.expiresAtMs > nowMs) {
    return certCache.certs;
  }
  let response: Response;
  try {
    response = await fetchImpl(CERTS_URL);
  } catch {
    throw new IdTokenVerificationError(
      "Não foi possível obter os certificados de verificação do Firebase."
    );
  }
  if (!response.ok) {
    throw new IdTokenVerificationError(
      "Não foi possível obter os certificados de verificação do Firebase."
    );
  }
  const certs = (await response.json()) as Record<string, string>;
  const maxAgeSeconds = parseMaxAgeSeconds(
    response.headers.get("cache-control")
  );
  certCache = { certs, expiresAtMs: nowMs + maxAgeSeconds * 1000 };
  return certs;
}

function publicKeyFromPem(pem: string): KeyObject {
  try {
    return new X509Certificate(pem).publicKey;
  } catch {
    // O endpoint do Google devolve certificados x509; o fallback
    // aceita uma chave pública PEM direta (usado nos testes).
    return createPublicKey(pem);
  }
}

function decodeJsonSegment(segment: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(
      Buffer.from(segment, "base64url").toString("utf8")
    ) as unknown;
  } catch {
    throw new IdTokenVerificationError("ID token malformado.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new IdTokenVerificationError("ID token malformado.");
  }
  return parsed as Record<string, unknown>;
}

function numericClaim(
  claims: Record<string, unknown>,
  name: string
): number {
  const value = claims[name];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new IdTokenVerificationError(
      `ID token sem a claim numérica "${name}".`
    );
  }
  return value;
}

/**
 * Verifica um ID token do Firebase Auth e devolve o uid (e o
 * e-mail, quando presente). Lança `IdTokenVerificationError` para
 * qualquer token inválido — as rotas traduzem para 401, como
 * faziam com o erro do Admin SDK.
 */
export async function verifyFirebaseIdToken(
  token: string,
  options: VerifyIdTokenOptions = {}
): Promise<VerifiedIdToken> {
  const projectId = resolveProjectId(options);
  const fetchImpl = options.fetchImpl ?? fetch;
  const nowSeconds = options.nowSeconds ?? Math.floor(Date.now() / 1000);

  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new IdTokenVerificationError("ID token malformado.");
  }
  const [headerSegment, payloadSegment, signatureSegment] = parts;
  const header = decodeJsonSegment(headerSegment);

  // Emulador de Auth (desenvolvimento/testes locais): os tokens são
  // emitidos sem assinatura, e o Admin SDK os aceita sem verificar
  // a assinatura quando FIREBASE_AUTH_EMULATOR_HOST está definido.
  // Reproduzimos o mesmo comportamento — as claims continuam
  // validadas abaixo. Produção nunca define essa variável.
  const emulator = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);
  if (!emulator) {
    if (header.alg !== "RS256") {
      throw new IdTokenVerificationError("Algoritmo do ID token inválido.");
    }
    const kid = header.kid;
    if (typeof kid !== "string" || kid.length === 0) {
      throw new IdTokenVerificationError("ID token sem `kid`.");
    }

    let certs = await fetchCerts(fetchImpl, false);
    let pem = certs[kid];
    if (!pem) {
      // `kid` desconhecido pode ser rotação de chave: busca de novo
      // uma única vez antes de recusar.
      certs = await fetchCerts(fetchImpl, true);
      pem = certs[kid];
    }
    if (!pem) {
      throw new IdTokenVerificationError("`kid` do ID token desconhecido.");
    }

    const verifier = createVerify("RSA-SHA256");
    verifier.update(`${headerSegment}.${payloadSegment}`);
    verifier.end();
    let signatureValid = false;
    try {
      signatureValid = verifier.verify(
        publicKeyFromPem(pem),
        Buffer.from(signatureSegment, "base64url")
      );
    } catch {
      signatureValid = false;
    }
    if (!signatureValid) {
      throw new IdTokenVerificationError("Assinatura do ID token inválida.");
    }
  }

  const claims = decodeJsonSegment(payloadSegment);
  if (claims.aud !== projectId) {
    throw new IdTokenVerificationError("Audiência do ID token inválida.");
  }
  if (claims.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new IdTokenVerificationError("Emissor do ID token inválido.");
  }
  const exp = numericClaim(claims, "exp");
  if (exp < nowSeconds - CLOCK_SKEW_SECONDS) {
    throw new IdTokenVerificationError("ID token expirado.");
  }
  const iat = numericClaim(claims, "iat");
  if (iat > nowSeconds + CLOCK_SKEW_SECONDS) {
    throw new IdTokenVerificationError("ID token emitido no futuro.");
  }
  if (claims.auth_time !== undefined) {
    const authTime = numericClaim(claims, "auth_time");
    if (authTime > nowSeconds + CLOCK_SKEW_SECONDS) {
      throw new IdTokenVerificationError(
        "Horário de autenticação do ID token inválido."
      );
    }
  }
  const sub = claims.sub;
  if (typeof sub !== "string" || sub.length === 0) {
    throw new IdTokenVerificationError("ID token sem `sub` (uid).");
  }

  return {
    uid: sub,
    email: typeof claims.email === "string" ? claims.email : undefined,
  };
}
