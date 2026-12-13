import { getAdminDb } from "../config";
import {
  normalizePricingSettings,
  PricingSettings,
} from "@/core/application/pricing/pricing";

const COLLECTION = "pricingSettings";

/** Leitura das tabelas de preços (cliente e servidor). */
export interface PricingSettingsReader {
  findPricingSettings(userId: string): Promise<PricingSettings>;
}

/**
 * Leitura server-side (Admin SDK) das tabelas de preços — usada
 * pelo portal para exibir o desconto de pontualidade à família.
 */
export class AdminPricingSettingsRepository implements PricingSettingsReader {
  async findPricingSettings(userId: string): Promise<PricingSettings> {
    const snap = await getAdminDb().collection(COLLECTION).doc(userId).get();
    return normalizePricingSettings(
      snap.exists ? snap.data() : null,
      userId
    );
  }
}
