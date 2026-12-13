import { WhatsAppProvider } from "../../../application/providers/WhatsAppProvider";
import { ConsoleWhatsAppProvider } from "../../../infra/whatsapp/ConsoleWhatsAppProvider";

export function makeWhatsAppProvider(): WhatsAppProvider {
  switch (process.env.WHATSAPP_PROVIDER) {
    // case "zapi": return new ZApiWhatsAppProvider(...);
    // case "meta": return new MetaCloudWhatsAppProvider(...);
    // case "twilio": return new TwilioWhatsAppProvider(...);
    default:
      return new ConsoleWhatsAppProvider();
  }
}
