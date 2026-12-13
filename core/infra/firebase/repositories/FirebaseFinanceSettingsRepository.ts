import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../config";
import {
  LateFeeConfig,
  LateFeeConfigReader,
  lateFeeConfigToDoc,
  normalizeLateFeeConfig,
} from "@/core/application/finance/financeSettings";

const COLLECTION = "financeSettings";

/**
 * Configuração financeira do dono (cliente). Um documento por
 * userId (id do documento = userId); sem documento, vale o padrão
 * histórico (R$ 20,00 fixos por mês de atraso).
 */
export class FirebaseFinanceSettingsRepository implements LateFeeConfigReader {
  async findLateFeeConfig(userId: string): Promise<LateFeeConfig> {
    const snap = await getDoc(doc(db, COLLECTION, userId));
    return normalizeLateFeeConfig(snap.exists() ? snap.data() : null);
  }

  async saveLateFeeConfig(
    userId: string,
    config: LateFeeConfig
  ): Promise<void> {
    await setDoc(
      doc(db, COLLECTION, userId),
      {
        ...lateFeeConfigToDoc(userId, config),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }
}
