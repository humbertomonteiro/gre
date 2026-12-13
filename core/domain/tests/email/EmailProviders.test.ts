import { ResendEmailProvider } from "../../../infra/email/ResendEmailProvider";
import {
  ConsoleEmailProvider,
  maskEmail,
} from "../../../infra/email/ConsoleEmailProvider";

const message = {
  to: "responsavel@exemplo.com",
  subject: "Assunto",
  html: "<p>Olá</p>",
  text: "Olá",
};

describe("ResendEmailProvider", () => {
  it("envia via API do Resend com Bearer e devolve o id", async () => {
    const fetchFn = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: "email-123" }),
    });
    const provider = new ResendEmailProvider({
      apiKey: "re_teste",
      from: "GRE <avisos@exemplo.com>",
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    const result = await provider.sendEmail(message);

    expect(result).toEqual({ success: true, id: "email-123" });
    expect(fetchFn).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer re_teste",
        }),
        body: JSON.stringify({
          from: "GRE <avisos@exemplo.com>",
          to: ["responsavel@exemplo.com"],
          subject: "Assunto",
          html: "<p>Olá</p>",
          text: "Olá",
        }),
      })
    );
  });

  it("resposta de erro da API vira success=false com o status", async () => {
    const fetchFn = jest.fn().mockResolvedValue({
      ok: false,
      status: 422,
      text: async () => '{"message":"domain not verified"}',
    });
    const provider = new ResendEmailProvider({
      apiKey: "re_teste",
      from: "GRE <avisos@exemplo.com>",
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    const result = await provider.sendEmail(message);

    expect(result.success).toBe(false);
    expect(result.error).toContain("422");
    expect(result.error).not.toContain("re_teste");
  });

  it("timeout vira success=false sem lançar exceção", async () => {
    const fetchFn = jest.fn().mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => {
            const err = new Error("aborted");
            err.name = "AbortError";
            reject(err);
          });
        })
    );
    const provider = new ResendEmailProvider({
      apiKey: "re_teste",
      from: "GRE <avisos@exemplo.com>",
      timeoutMs: 10,
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    const result = await provider.sendEmail(message);

    expect(result.success).toBe(false);
    expect(result.error).toContain("Tempo esgotado");
  });

  it("exige apiKey e from na construção", () => {
    expect(
      () => new ResendEmailProvider({ apiKey: "", from: "a@b.com" })
    ).toThrow();
    expect(
      () => new ResendEmailProvider({ apiKey: "re_x", from: "" })
    ).toThrow();
  });
});

describe("ConsoleEmailProvider", () => {
  it("mascara o destinatário nos logs", async () => {
    const logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
    const provider = new ConsoleEmailProvider();

    const result = await provider.sendEmail(message);

    expect(result.success).toBe(true);
    const logged = logSpy.mock.calls.flat().join(" ");
    expect(logged).toContain("r***@exemplo.com");
    expect(logged).not.toContain("responsavel@exemplo.com");
    logSpy.mockRestore();
  });

  it("maskEmail mantém primeira letra e domínio", () => {
    expect(maskEmail("maria.silva@exemplo.com")).toBe("m***@exemplo.com");
    expect(maskEmail("invalido")).toBe("***");
  });
});
