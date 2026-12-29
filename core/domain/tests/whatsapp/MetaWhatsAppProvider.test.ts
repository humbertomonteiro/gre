import { MetaWhatsAppProvider } from "../../../infra/whatsapp/MetaWhatsAppProvider";
import { WhatsAppMessage } from "../../../application/providers/WhatsAppProvider";

const TOKEN = "token-secreto-de-teste";

function makeProvider(fetchFn: jest.Mock) {
  return new MetaWhatsAppProvider({
    phoneNumberId: "1234567890",
    accessToken: TOKEN,
    fetchFn: fetchFn as unknown as typeof fetch,
  });
}

const templateMessage: WhatsAppMessage = {
  to: "5511999999999",
  body: "Olá, Maria! A mensalidade de João está atrasada há 5 dia(s).",
  template: {
    name: "lembrete_atraso",
    languageCode: "pt_BR",
    parameters: ["Maria", "João", "5", "R$ 220,00"],
  },
};

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

describe("MetaWhatsAppProvider", () => {
  let consoleLog: jest.SpyInstance;
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    consoleLog = jest.spyOn(console, "log").mockImplementation(() => {});
    consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleLog.mockRestore();
    consoleError.mockRestore();
  });

  it("envia template message para a Graph API e retorna o id da mensagem", async () => {
    const fetchFn = jest.fn(async () =>
      jsonResponse(200, { messages: [{ id: "wamid.ABC123" }] })
    );
    const provider = makeProvider(fetchFn);

    const result = await provider.sendMessage(templateMessage);

    expect(result).toEqual({ success: true, messageId: "wamid.ABC123" });
    expect(fetchFn).toHaveBeenCalledTimes(1);

    const [url, init] = fetchFn.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      "https://graph.facebook.com/v21.0/1234567890/messages"
    );
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      `Bearer ${TOKEN}`
    );

    const payload = JSON.parse(init.body as string);
    expect(payload).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: "5511999999999",
      type: "template",
      template: {
        name: "lembrete_atraso",
        language: { code: "pt_BR" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: "Maria" },
              { type: "text", text: "João" },
              { type: "text", text: "5" },
              { type: "text", text: "R$ 220,00" },
            ],
          },
        ],
      },
    });
  });

  it("sem template, envia texto livre (janela de 24h)", async () => {
    const fetchFn = jest.fn(async () =>
      jsonResponse(200, { messages: [{ id: "wamid.X" }] })
    );
    const provider = makeProvider(fetchFn);

    const result = await provider.sendMessage({
      to: "5511999999999",
      body: "Texto livre",
    });

    expect(result.success).toBe(true);
    const [, init] = fetchFn.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    const payload = JSON.parse(init.body as string);
    expect(payload.type).toBe("text");
    expect(payload.text).toEqual({ body: "Texto livre" });
  });

  it("erro da API retorna success=false com código e mensagem, sem vazar o token", async () => {
    const fetchFn = jest.fn(async () =>
      jsonResponse(400, {
        error: {
          message: "Template name does not exist in the translation",
          code: 132001,
        },
      })
    );
    const provider = makeProvider(fetchFn);

    const result = await provider.sendMessage(templateMessage);

    expect(result.success).toBe(false);
    expect(result.error).toContain("132001");
    expect(result.error).not.toContain(TOKEN);
    const logged = consoleError.mock.calls.flat().join(" ");
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain("5511999999999");
    expect(logged).toContain("9999");
  });

  it("timeout retorna success=false sem vazar o token", async () => {
    const fetchFn = jest.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("aborted");
            err.name = "AbortError";
            reject(err);
          });
        })
    );
    const provider = new MetaWhatsAppProvider({
      phoneNumberId: "1234567890",
      accessToken: TOKEN,
      timeoutMs: 10,
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    const result = await provider.sendMessage(templateMessage);

    expect(result.success).toBe(false);
    expect(result.error).toContain("timeout");
    expect(result.error).not.toContain(TOKEN);
  });

  it("falha de rede retorna success=false", async () => {
    const fetchFn = jest.fn(async () => {
      throw new Error("ECONNRESET");
    });
    const provider = makeProvider(fetchFn);

    const result = await provider.sendMessage(templateMessage);

    expect(result.success).toBe(false);
    expect(result.error).toContain("falha de conexão");
    expect(result.error).not.toContain(TOKEN);
  });

  it("respeita apiVersion e baseUrl configurados", async () => {
    const fetchFn = jest.fn(async () =>
      jsonResponse(200, { messages: [{ id: "wamid.Y" }] })
    );
    const provider = new MetaWhatsAppProvider({
      phoneNumberId: "999",
      accessToken: TOKEN,
      apiVersion: "v22.0",
      baseUrl: "http://127.0.0.1:9999/",
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    await provider.sendMessage(templateMessage);

    const [url] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:9999/v22.0/999/messages");
  });

  it("envia PDF como documento com upload de mídia, sem link público", async () => {
    const fetchFn = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { id: "media-1" }))
      .mockResolvedValueOnce(
        jsonResponse(200, { messages: [{ id: "wamid.DOC" }] })
      );
    const provider = makeProvider(fetchFn);
    const result = await provider.sendDocument({
      to: "5511999999999",
      filename: "contrato.pdf",
      caption: "Resumo do contrato",
      pdf: Buffer.from("%PDF-teste"),
    });
    expect(result).toEqual({ success: true, messageId: "wamid.DOC" });
    expect(fetchFn.mock.calls[0][0]).toContain("/media");
    const payload = JSON.parse(fetchFn.mock.calls[1][1].body as string);
    expect(payload.type).toBe("document");
    expect(payload.document).toEqual({
      id: "media-1",
      filename: "contrato.pdf",
      caption: "Resumo do contrato",
    });
  });
});
