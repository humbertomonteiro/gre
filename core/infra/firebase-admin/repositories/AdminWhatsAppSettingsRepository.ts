import { getAdminDb } from "../config";
import {
  WhatsAppSettings,
  WhatsAppSettingsRepository,
} from "@/core/application/whatsapp/whatsappSettings";

const COLLECTION = "whatsappSettings";

/**
 * Repositório server-side (Admin SDK) das configurações de WhatsApp
 * por dono — usado pelo cron para resolver o canal de cada
 * mensalidade. O id do documento é o userId do dono.
 */
export class AdminWhatsAppSettingsRepository
  implements WhatsAppSettingsRepository
{
  async findByUserId(userId: string): Promise<WhatsAppSettings | null> {
    const snap = await getAdminDb().collection(COLLECTION).doc(userId).get();
    if (!snap.exists) return null;

    const data = snap.data() ?? {};
    return {
      userId,
      wabaId: typeof data.wabaId === "string" ? data.wabaId : undefined,
      phoneNumberId:
        typeof data.phoneNumberId === "string" ? data.phoneNumberId : undefined,
      templateNames:
        data.templateNames && typeof data.templateNames === "object"
          ? data.templateNames
          : undefined,
      enabled: data.enabled !== false,
    };
  }
}
