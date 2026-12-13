import { createSign } from "node:crypto";

// Exclusão de usuário do Firebase Auth sem o `firebase-admin/auth`
// (que quebra em produção com ERR_REQUIRE_ESM — ver verifyIdToken.ts).
//
// Usa a API administrativa do Identity Toolkit
// (accounts:delete) com um access token OAuth2 obtido da service
// account pelo fluxo JWT-bearer: um JWT RS256 assinado com a chave
// da service account é trocado por um access token em
// oauth2.googleapis.com/token. O token fica em cache até perto de
// expirar. Só `node:crypto` e o `fetch` global — nenhuma
// dependência nova. Só roda no servidor.

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const IDENTITY_TOOLKIT_SCOPE =
  "https://www.googleapis.com/auth/identitytoolkit";
const TOKEN_EXPIRY_MARGIN_MS = 60_000;

export interface IdentityToolkitDeps {
  fetchImpl?: typeof fetch;
  nowSeconds?: number;
  projectId?: string;
  clientEmail?: string;
  privateKey?: string;
}

interface CachedAccessToken {
  value: string;
  expiresAtMs: number;
}

let cachedAccessToken: CachedAccessToken | null = null;

/** Apenas para testes: limpa o cache do access token. */
export function clearAccessTokenCacheForTests(): void {
  cachedAccessToken = null;
}

function resolveProjectId(deps: IdentityToolkitDeps): string {
  const projectId =
    deps.projectId ??
    process.env.FIREBASE_ADMIN_PROJECT_ID ??
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) {
    throw new Error(
      "Projeto Firebase não configurado para excluir o usuário de autenticação."
    );
  }
  return projectId;
}

function resolveCredentials(deps: IdentityToolkitDeps): {
  clientEmail: string;
  privateKey: string;
} {
  const clientEmail =
    deps.clientEmail ?? process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKeyRaw =
    deps.privateKey ?? process.env.FIREBASE_ADMIN_PRIVATE_KEY;
  if (!clientEmail || !privateKeyRaw) {
    throw new Error(
      "Credenciais do Firebase Admin não configuradas (FIREBASE_ADMIN_CLIENT_EMAIL/FIREBASE_ADMIN_PRIVATE_KEY)."
    );
  }
  // Vercel armazena env vars multilinha com "\n" escapado literalmente.
  return { clientEmail, privateKey: privateKeyRaw.replace(/\\n/g, "\n") };
}

function base64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

async function getServiceAccountAccessToken(
  deps: IdentityToolkitDeps
): Promise<string> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const nowSeconds = deps.nowSeconds ?? Math.floor(Date.now() / 1000);
  const nowMs = nowSeconds * 1000;
  if (
    cachedAccessToken &&
    cachedAccessToken.expiresAtMs - TOKEN_EXPIRY_MARGIN_MS > nowMs
  ) {
    return cachedAccessToken.value;
  }

  const { clientEmail, privateKey } = resolveCredentials(deps);
  const headerSegment = base64UrlJson({ alg: "RS256", typ: "JWT" });
  const claimsSegment = base64UrlJson({
    iss: clientEmail,
    scope: IDENTITY_TOOLKIT_SCOPE,
    aud: TOKEN_URL,
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  });
  const signer = createSign("RSA-SHA256");
  signer.update(`${headerSegment}.${claimsSegment}`);
  signer.end();
  const signature = signer.sign(privateKey).toString("base64url");
  const assertion = `${headerSegment}.${claimsSegment}.${signature}`;

  const response = await fetchImpl(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }).toString(),
  });
  if (!response.ok) {
    throw new Error(
      `Falha ao obter access token da service account (${response.status}).`
    );
  }
  const payload = (await response.json()) as {
    access_token?: unknown;
    expires_in?: unknown;
  };
  if (typeof payload.access_token !== "string" || !payload.access_token) {
    throw new Error("Resposta do token OAuth2 sem access_token.");
  }
  const expiresInSeconds =
    typeof payload.expires_in === "number" && payload.expires_in > 0
      ? payload.expires_in
      : 3600;
  cachedAccessToken = {
    value: payload.access_token,
    expiresAtMs: nowMs + expiresInSeconds * 1000,
  };
  return cachedAccessToken.value;
}

/**
 * Exclui o usuário de autenticação (`localId` = uid) via Identity
 * Toolkit. Lança erro se a API recusar — o caso de uso traduz para
 * o mesmo resultado de falha que o `deleteUser` do Admin SDK
 * produzia.
 */
export async function deleteAuthUser(
  uid: string,
  deps: IdentityToolkitDeps = {}
): Promise<void> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const projectId = resolveProjectId(deps);
  const accessToken = await getServiceAccountAccessToken(deps);
  const response = await fetchImpl(
    `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:delete`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ localId: uid }),
    }
  );
  if (!response.ok) {
    throw new Error(
      `Falha ao excluir o usuário de autenticação (${response.status}).`
    );
  }
}
