/**
 * Regressão do link mágico do portal: apps de mensagens fazem GET
 * no link para gerar pré-visualização (prefetch) e consumiam o
 * token de uso único antes do clique da família. O GET de
 * /portal/acesso deve apenas mostrar a confirmação; só o POST do
 * botão "Entrar" troca o token pela sessão.
 */

const exchangeToken = jest.fn();
const getSessionContext = jest.fn();
const getSessionView = jest.fn();

jest.mock("@/core/main/factories/portal/makePortalService", () => ({
  makePortalService: () => ({
    exchangeToken,
    getSessionContext,
    getSessionView,
  }),
}));

const cookieStore = new Map<string, string>();
jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      cookieStore.has(name) ? { value: cookieStore.get(name) } : undefined,
  }),
}));

import { GET, POST } from "@/app/portal/acesso/route";
import { GET as getMe } from "@/app/api/portal/me/route";
import { PORTAL_SESSION_COOKIE } from "@/core/application/portal/portalTypes";

const ORIGIN = "https://gre.exemplo";

function getRequest(token?: string): Request {
  const url = token
    ? `${ORIGIN}/portal/acesso?token=${encodeURIComponent(token)}`
    : `${ORIGIN}/portal/acesso`;
  return new Request(url);
}

function postRequest(token: string): Request {
  const form = new FormData();
  form.set("token", token);
  return new Request(`${ORIGIN}/portal/acesso`, {
    method: "POST",
    body: form,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  cookieStore.clear();
  delete process.env.NEXT_PUBLIC_APP_URL;
});

describe("GET /portal/acesso (confirmação anti-prefetch)", () => {
  it("GET repetido não consome o token e mostra o botão Entrar", async () => {
    exchangeToken.mockResolvedValue({
      cookieValue: "sessao-1",
      studentIds: ["aluno-1"],
    });

    for (let i = 0; i < 3; i++) {
      const response = await GET(getRequest("token-valido"));
      expect(response.status).toBe(200);
      expect(response.headers.get("referrer-policy")).toBe("no-referrer");
      expect(response.headers.get("cache-control")).toBe("no-store");
      const html = await response.text();
      expect(html).toContain("Entrar");
      expect(html).toContain('method="post"');
      expect(html).toContain('name="token"');
      // Nenhum recurso externo para um pré-carregamento disparar.
      expect(html).not.toContain("<script");
      expect(html).not.toContain("<link");
      expect(html).not.toContain("src=");
    }
    expect(exchangeToken).not.toHaveBeenCalled();

    // Depois dos GETs, o token continua válido para o clique real.
    const post = await POST(postRequest("token-valido"));
    expect(post.status).toBe(303);
    expect(post.headers.get("location")).toBe(`${ORIGIN}/portal/inicio`);
  });

  it("GET sem token volta para a tela de entrada", async () => {
    const response = await GET(getRequest());
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`${ORIGIN}/portal`);
    expect(exchangeToken).not.toHaveBeenCalled();
  });
});

describe("POST /portal/acesso (troca do token)", () => {
  it("consome o token uma vez, cria a sessão e o segundo POST falha", async () => {
    exchangeToken
      .mockResolvedValueOnce({
        cookieValue: "sessao-1",
        studentIds: ["aluno-1"],
      })
      .mockResolvedValueOnce(null);

    const first = await POST(postRequest("token-valido"));
    expect(first.status).toBe(303);
    expect(first.headers.get("location")).toBe(`${ORIGIN}/portal/inicio`);
    const setCookie = first.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${PORTAL_SESSION_COOKIE}=sessao-1`);
    expect(setCookie).toContain("HttpOnly");

    const second = await POST(postRequest("token-valido"));
    expect(second.status).toBe(303);
    expect(second.headers.get("location")).toBe(
      `${ORIGIN}/portal?erro=link`
    );
    expect(second.headers.get("set-cookie")).toBeNull();
  });

  it("token expirado ou revogado falha com o aviso genérico", async () => {
    exchangeToken.mockResolvedValue(null);

    for (const token of ["token-expirado", "token-revogado"]) {
      const response = await POST(postRequest(token));
      expect(response.status).toBe(303);
      expect(response.headers.get("location")).toBe(
        `${ORIGIN}/portal?erro=link`
      );
    }
  });

  it("falha de infraestrutura volta com erro=indisponivel", async () => {
    exchangeToken.mockRejectedValue(new Error("firestore fora do ar"));

    const response = await POST(postRequest("token-valido"));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      `${ORIGIN}/portal?erro=indisponivel`
    );
  });

  it("sessão criada no POST acessa /api/portal/me", async () => {
    exchangeToken.mockResolvedValue({
      cookieValue: "sessao-1",
      studentIds: ["aluno-1"],
    });
    getSessionContext.mockImplementation(async (cookieValue: string) =>
      cookieValue === "sessao-1"
        ? {
            email: "mae@exemplo.com",
            studentIds: ["aluno-1"],
          }
        : null
    );
    getSessionView.mockResolvedValue({
      guardianEmail: "mae@exemplo.com",
      students: [{ id: "aluno-1", name: "Aluno Um" }],
    });

    const post = await POST(postRequest("token-valido"));
    const setCookie = post.headers.get("set-cookie") ?? "";
    const cookieValue = setCookie
      .split(";")[0]
      .slice(`${PORTAL_SESSION_COOKIE}=`.length);
    cookieStore.set(PORTAL_SESSION_COOKIE, cookieValue);

    const me = await getMe();
    expect(me.status).toBe(200);
    const body = (await me.json()) as { guardianEmail?: string };
    expect(body.guardianEmail).toBe("mae@exemplo.com");

    cookieStore.clear();
    const anonymous = await getMe();
    expect(anonymous.status).toBe(401);
  });
});
