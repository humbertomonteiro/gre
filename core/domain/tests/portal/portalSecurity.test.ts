import {
  evaluatePortalRateLimit,
  filterAccessibleStudentIds,
  generatePortalToken,
  hashPortalToken,
  isPortalSecretConfigured,
  signPortalSession,
  verifyPortalSession,
} from "../../../application/portal/portalSecurity";

const SECRET = "segredo-de-teste-com-pelo-menos-32-caracteres";

describe("portalSecurity — tokens", () => {
  it("gera tokens fortes e distintos, guardando apenas o hash", () => {
    const a = generatePortalToken();
    const b = generatePortalToken();
    expect(a).not.toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(40);
    const hash = hashPortalToken(a);
    expect(hash).toHaveLength(64);
    expect(hash).not.toContain(a);
    expect(hashPortalToken(a)).toEqual(hash);
  });
});

describe("portalSecurity — sessão assinada", () => {
  it("assina e verifica uma sessão válida", () => {
    const cookie = signPortalSession(
      { email: "mae@exemplo.com", studentIds: ["s1"], versions: { s1: 1 } },
      SECRET,
      1_000
    );
    const payload = verifyPortalSession(cookie, SECRET, 2_000);
    expect(payload?.email).toBe("mae@exemplo.com");
    expect(payload?.studentIds).toEqual(["s1"]);
  });

  it("recusa assinatura adulterada e segredo errado", () => {
    const cookie = signPortalSession(
      { email: "mae@exemplo.com", studentIds: ["s1"], versions: { s1: 1 } },
      SECRET,
      1_000
    );
    const [body] = cookie.split(".");
    expect(verifyPortalSession(`${body}.assinatura-falsa`, SECRET, 2_000)).toBeNull();
    expect(verifyPortalSession(cookie, "outro-segredo-bem-longo-para-teste-123", 2_000)).toBeNull();
    expect(verifyPortalSession("lixo", SECRET, 2_000)).toBeNull();
    expect(verifyPortalSession(null, SECRET, 2_000)).toBeNull();
  });

  it("recusa sessão expirada", () => {
    const cookie = signPortalSession(
      { email: "mae@exemplo.com", studentIds: ["s1"], versions: { s1: 1 } },
      SECRET,
      1_000
    );
    const afterTtl = 1_000 + 2 * 60 * 60 * 1000 + 1;
    expect(verifyPortalSession(cookie, SECRET, afterTtl)).toBeNull();
  });

  it("exige segredo com tamanho mínimo", () => {
    expect(isPortalSecretConfigured(undefined)).toBe(false);
    expect(isPortalSecretConfigured("curto")).toBe(false);
    expect(isPortalSecretConfigured(SECRET)).toBe(true);
  });
});

describe("portalSecurity — rate limit", () => {
  it("permite até o limite na janela e bloqueia depois", () => {
    let record = null as { count: number; windowStart: number } | null;
    for (let i = 0; i < 5; i++) {
      const decision = evaluatePortalRateLimit(record, 10_000);
      expect(decision.allowed).toBe(true);
      record = decision.next;
    }
    expect(evaluatePortalRateLimit(record, 10_000).allowed).toBe(false);
  });

  it("libera de novo quando a janela vira", () => {
    const record = { count: 5, windowStart: 0 };
    const decision = evaluatePortalRateLimit(record, 15 * 60 * 1000);
    expect(decision.allowed).toBe(true);
    expect(decision.next.count).toBe(1);
  });
});

describe("portalSecurity — revogação por versão", () => {
  it("mantém só alunos habilitados com a versão emitida", () => {
    const payload = {
      email: "mae@exemplo.com",
      studentIds: ["s1", "s2", "s3"],
      versions: { s1: 1, s2: 1, s3: 2 },
      iat: 0,
      exp: Number.MAX_SAFE_INTEGER,
    };
    const settings = new Map([
      ["s1", { enabled: true, sessionVersion: 1 }],
      ["s2", { enabled: false, sessionVersion: 1 }],
      ["s3", { enabled: true, sessionVersion: 3 }],
    ]);
    expect(filterAccessibleStudentIds(payload, settings)).toEqual(["s1"]);
  });
});
