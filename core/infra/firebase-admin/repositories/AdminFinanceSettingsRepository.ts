import { getAdminDb } from "../config";
import {
  LateFeeConfig,
  LateFeeConfigReader,
  normalizeLateFeeConfig,
} from "@/core/application/finance/financeSettings";

const COLLECTION = "financeSettings";

/**
 * Leitura server-side (Admin SDK) da configuração financeira —
 * usada pelo cron para calcular a multa dos lembretes com a regra
 * de cada dono.
 */
export class AdminFinanceSettingsRepository implements LateFeeConfigReader {
  async findLateFeeConfig(userId: string): Promise<LateFeeConfig> {
    const snap = await getAdminDb().collection(COLLECTION).doc(userId).get();
    return normalizeLateFeeConfig(snap.exists ? snap.data() : null);
  }
}
