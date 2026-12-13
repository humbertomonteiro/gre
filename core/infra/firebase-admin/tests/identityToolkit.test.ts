import { generateKeyPairSync } from "node:crypto";
import {
  clearAccessTokenCacheForTests,
  deleteAuthUser,
} from "../identityToolkit";

// Exclusão de usuário via Identity Toolkit (substitui o deleteUser
// do firebase-admin/auth): troca um JWT da service account por um
// access token OAuth2 e chama accounts:delete com o localId.

const PROJECT_ID = "gre-teste";
const NOW = 1_800_000_000;

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const privatePem = privateKey.export({
  type: "pkcs8",
  format: "pem",
}) as string;

interface RecordedCall {
  url: string;
  init?: RequestInit;
}

function stubFetch(deleteStatus = 200) {
  const calls: RecordedCall[] = [];
  const fetchImpl = jest.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    if (String(url).includes("oauth2.googleapis.com/token")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ access_token: "token-de-teste", expires_in: 3600 }),
        headers: { get: () => null },
      };
    }
    return {
      ok: deleteStatus >= 200 && deleteStatus < 300,
      status: deleteStatus,
      json: async () => ({}),
      headers: { get: () => null },
    };
  }) as unknown as typeof fetch & jest.Mock;
  return { fetchImpl, calls };
}

function deps(fetchImpl: typeof fetch) {
  return {
    fetchImpl,
    nowSeconds: NOW,
    projectId: PROJECT_ID,
    clientEmail: "gre-servidor@gre-teste.iam.gserviceaccount.com",
    privateKey: privatePem,
  };
}

beforeEach(() => {
  clearAccessTokenCacheForTests();
});

describe("deleteAuthUser", () => {
  it("obtém o access token e chama accounts:delete com o localId", async () => {
    const { fetchImpl, calls } = stubFetch();
    await deleteAuthUser("dono-1", deps(fetchImpl));

    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe("https://oauth2.googleapis.com/token");
    const tokenBody = new URLSearchParams(String(calls[0].init?.body));
    expect(tokenBody.get("grant_type")).toBe(
      "urn:ietf:params:oauth:grant-type:jwt-bearer"
    );
    expect(tokenBody.get("assertion")).toBeTruthy();

    expect(calls[1].url).toBe(
      `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:delete`
    );
    expect(calls[1].init?.method).toBe("POST");
    expect(
      (calls[1].init?.headers as Record<string, string>).Authorization
    ).toBe("Bearer token-de-teste");
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({
      localId: "dono-1",
    });
  });

  it("reutiliza o access token em cache", async () => {
    const { fetchImpl, calls } = stubFetch();
    await deleteAuthUser("dono-1", deps(fetchImpl));
    await deleteAuthUser("dono-2", deps(fetchImpl));
    const tokenCalls = calls.filter((call) =>
      call.url.includes("oauth2.googleapis.com/token")
    );
    expect(tokenCalls).toHaveLength(1);
  });

  it("lança erro quando a API recusa a exclusão", async () => {
    const { fetchImpl } = stubFetch(400);
    await expect(deleteAuthUser("dono-1", deps(fetchImpl))).rejects.toThrow(
      /400/
    );
  });

  it("lança erro sem credenciais da service account", async () => {
    const { fetchImpl } = stubFetch();
    await expect(
      deleteAuthUser("dono-1", {
        fetchImpl,
        nowSeconds: NOW,
        projectId: PROJECT_ID,
        clientEmail: "",
        privateKey: "",
      })
    ).rejects.toThrow(/não configuradas/);
  });
});
