import { makeWhatsAppChannelResolver } from "../../../main/factories/whatsapp/makeWhatsAppChannelResolver";
import { WhatsAppSettingsRepository } from "../../../application/whatsapp/whatsappSettings";
import { ConsoleWhatsAppProvider } from "../../../infra/whatsapp/ConsoleWhatsAppProvider";
import { MetaWhatsAppProvider } from "../../../infra/whatsapp/MetaWhatsAppProvider";

function repoReturning(value: unknown): WhatsAppSettingsRepository {
  return {
    findByUserId: jest.fn(async () => value as never),
  };
}

describe("makeWhatsAppChannelResolver", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    delete process.env.WHATSAPP_PROVIDER;
    delete process.env.WHATSAPP_ACCESS_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it("sem documento e sem meta no ambiente, resolve provedor de console", async () => {
    const resolver = makeWhatsAppChannelResolver(repoReturning(null));

    const resolution = await resolver.resolveForOwner("user-1");

    expect(resolution.ok).toBe(true);
    if (resolution.ok) {
      expect(resolution.channel.provider).toBeInstanceOf(
        ConsoleWhatsAppProvider
      );
    }
  });

  it("com WHATSAPP_PROVIDER=meta e variáveis, resolve provedor Meta", async () => {
    process.env.WHATSAPP_PROVIDER = "meta";
    process.env.WHATSAPP_ACCESS_TOKEN = "token";
    process.env.WHATSAPP_PHONE_NUMBER_ID = "123";
    const resolver = makeWhatsAppChannelResolver(repoReturning(null));

    const resolution = await resolver.resolveForOwner("user-1");

    expect(resolution.ok).toBe(true);
    if (resolution.ok) {
      expect(resolution.channel.provider).toBeInstanceOf(MetaWhatsAppProvider);
    }
  });

  it("dono com enabled=false não resolve canal", async () => {
    const resolver = makeWhatsAppChannelResolver(
      repoReturning({ userId: "user-1", enabled: false })
    );

    const resolution = await resolver.resolveForOwner("user-1");

    expect(resolution).toEqual({ ok: false, reason: "whatsapp-desativado" });
  });

  it("meta sem token não resolve canal (whatsapp-nao-configurado)", async () => {
    process.env.WHATSAPP_PROVIDER = "meta";
    const resolver = makeWhatsAppChannelResolver(repoReturning(null));

    const resolution = await resolver.resolveForOwner("user-1");

    expect(resolution).toEqual({
      ok: false,
      reason: "whatsapp-nao-configurado",
    });
  });

  it("falha ao ler as configurações pula o dono (fail-closed)", async () => {
    const repo: WhatsAppSettingsRepository = {
      findByUserId: jest.fn(async () => {
        throw new Error("firestore indisponível");
      }),
    };
    const resolver = makeWhatsAppChannelResolver(repo);

    const resolution = await resolver.resolveForOwner("user-1");

    expect(resolution).toEqual({
      ok: false,
      reason: "falha-ao-ler-configuracoes",
    });
  });

  it("cacheia a resolução por dono", async () => {
    const repo = repoReturning(null);
    const resolver = makeWhatsAppChannelResolver(repo);

    await resolver.resolveForOwner("user-1");
    await resolver.resolveForOwner("user-1");
    await resolver.resolveForOwner("user-2");

    expect(repo.findByUserId).toHaveBeenCalledTimes(2);
  });
});
