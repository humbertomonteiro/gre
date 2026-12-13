import { createSign, generateKeyPairSync } from "node:crypto";
import {
  clearIdTokenCertCacheForTests,
  IdTokenVerificationError,
  verifyFirebaseIdToken,
} from "../verifyIdToken";

// Verificação manual de ID tokens (substitui o firebase-admin/auth,
// que quebra em produção com ERR_REQUIRE_ESM via jose). Os testes
// geram um par RSA próprio e servem a chave pública pelo stub do
// fetch de certificados — em produção o endpoint devolve
// certificados x509, cuja chave pública é extraída do mesmo jeito.

const PROJECT_ID = "gre-teste";
const KID = "kid-de-teste";
const NOW = 1_800_000_000;

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const publicPem = publicKey.export({ type: "spki", format: "pem" }) as string;
const privatePem = privateKey.export({
  type: "pkcs8",
  format: "pem",
}) as string;

function base64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function signToken(
  claims: Record<string, unknown>,
  header: Record<string, unknown> = { alg: "RS256", kid: KID, typ: "JWT" },
  signingKey: string = privatePem
): string {
  const headerSegment = base64UrlJson(header);
  const payloadSegment = base64UrlJson(claims);
  const signer = createSign("RSA-SHA256");
  signer.update(`${headerSegment}.${payloadSegment}`);
  signer.end();
  const signature = signer.sign(signingKey).toString("base64url");
  return `${headerSegment}.${payloadSegment}.${signature}`;
}

function validClaims(
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    aud: PROJECT_ID,
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    sub: "dono-1",
    email: "professora@example.com",
    iat: NOW - 60,
    auth_time: NOW - 60,
    exp: NOW + 3600,
    ...overrides,
  };
}

function certsFetch(certs: Record<string, string>, maxAge = 3600) {
  return jest.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => certs,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === "cache-control"
          ? `public, max-age=${maxAge}`
          : null,
    },
  })) as unknown as typeof fetch & jest.Mock;
}

function verify(token: string, fetchImpl: typeof fetch) {
  return verifyFirebaseIdToken(token, {
    projectId: PROJECT_ID,
    fetchImpl,
    nowSeconds: NOW,
  });
}

beforeEach(() => {
  clearIdTokenCertCacheForTests();
});

describe("verifyFirebaseIdToken", () => {
  it("aceita token válido e devolve uid e e-mail", async () => {
    const fetchImpl = certsFetch({ [KID]: publicPem });
    const result = await verify(signToken(validClaims()), fetchImpl);
    expect(result).toEqual({ uid: "dono-1", email: "professora@example.com" });
  });

  it("recusa assinatura adulterada", async () => {
    const fetchImpl = certsFetch({ [KID]: publicPem });
    const token = signToken(validClaims());
    const [header, , signature] = token.split(".");
    const tamperedPayload = base64UrlJson(validClaims({ sub: "outro" }));
    await expect(
      verify(`${header}.${tamperedPayload}.${signature}`, fetchImpl)
    ).rejects.toBeInstanceOf(IdTokenVerificationError);
  });

  it("recusa token assinado com outra chave", async () => {
    const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const otherPrivatePem = other.privateKey.export({
      type: "pkcs8",
      format: "pem",
    }) as string;
    const fetchImpl = certsFetch({ [KID]: publicPem });
    await expect(
      verify(signToken(validClaims(), undefined, otherPrivatePem), fetchImpl)
    ).rejects.toBeInstanceOf(IdTokenVerificationError);
  });

  it("recusa audiência de outro projeto", async () => {
    const fetchImpl = certsFetch({ [KID]: publicPem });
    await expect(
      verify(signToken(validClaims({ aud: "outro-projeto" })), fetchImpl)
    ).rejects.toBeInstanceOf(IdTokenVerificationError);
  });

  it("recusa emissor errado", async () => {
    const fetchImpl = certsFetch({ [KID]: publicPem });
    await expect(
      verify(
        signToken(
          validClaims({ iss: "https://securetoken.google.com/outro" })
        ),
        fetchImpl
      )
    ).rejects.toBeInstanceOf(IdTokenVerificationError);
  });

  it("recusa token expirado", async () => {
    const fetchImpl = certsFetch({ [KID]: publicPem });
    await expect(
      verify(signToken(validClaims({ exp: NOW - 3600 })), fetchImpl)
    ).rejects.toBeInstanceOf(IdTokenVerificationError);
  });

  it("recusa kid desconhecido (após tentar recarregar os certificados)", async () => {
    const fetchImpl = certsFetch({ "outro-kid": publicPem });
    await expect(
      verify(signToken(validClaims()), fetchImpl)
    ).rejects.toBeInstanceOf(IdTokenVerificationError);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("recusa algoritmo diferente de RS256", async () => {
    const fetchImpl = certsFetch({ [KID]: publicPem });
    await expect(
      verify(
        signToken(validClaims(), { alg: "none", kid: KID, typ: "JWT" }),
        fetchImpl
      )
    ).rejects.toBeInstanceOf(IdTokenVerificationError);
  });

  it("recusa token sem sub", async () => {
    const fetchImpl = certsFetch({ [KID]: publicPem });
    const claims = validClaims();
    delete claims.sub;
    await expect(verify(signToken(claims), fetchImpl)).rejects.toBeInstanceOf(
      IdTokenVerificationError
    );
  });

  it("respeita o cache de certificados (max-age)", async () => {
    const fetchImpl = certsFetch({ [KID]: publicPem });
    await verify(signToken(validClaims()), fetchImpl);
    await verify(signToken(validClaims()), fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("recusa token malformado", async () => {
    const fetchImpl = certsFetch({ [KID]: publicPem });
    await expect(verify("nao-e-um-jwt", fetchImpl)).rejects.toBeInstanceOf(
      IdTokenVerificationError
    );
  });

  it("no emulador de Auth aceita token sem assinatura, validando as claims", async () => {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9299";
    try {
      const fetchImpl = certsFetch({ [KID]: publicPem });
      const emulatorToken = `${base64UrlJson({
        alg: "none",
        kid: "fakekid",
        typ: "JWT",
      })}.${base64UrlJson(validClaims())}.`;
      const result = await verify(emulatorToken, fetchImpl);
      expect(result.uid).toBe("dono-1");
      // Sem assinatura, nenhum certificado é buscado.
      expect(fetchImpl).not.toHaveBeenCalled();

      const expired = `${base64UrlJson({
        alg: "none",
        kid: "fakekid",
        typ: "JWT",
      })}.${base64UrlJson(validClaims({ exp: NOW - 3600 }))}.`;
      await expect(verify(expired, fetchImpl)).rejects.toBeInstanceOf(
        IdTokenVerificationError
      );
    } finally {
      delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
    }
  });
});
