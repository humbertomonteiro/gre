import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../config";
import {
  CancellationFeeConfig,
  FinanceSettings,
  LateFeeConfig,
  LateFeeConfigReader,
  financeSettingsToDoc,
  normalizeFinanceSettings,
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

  /** Configurações completas (multa + regra de cancelamento). */
  async findFinanceSettings(userId: string): Promise<FinanceSettings> {
    const snap = await getDoc(doc(db, COLLECTION, userId));
    return normalizeFinanceSettings(
      snap.exists() ? snap.data() : null,
      userId
    );
  }

  /**
   * Grava as configurações completas num único documento (as
   * regras exigem os campos da multa sempre presentes, então
   * multa e cancelamento são salvos juntos).
   */
  async saveFinanceSettings(
    userId: string,
    settings: Pick<FinanceSettings, "lateFee" | "cancellation">
  ): Promise<void> {
    await setDoc(
      doc(db, COLLECTION, userId),
      {
        ...financeSettingsToDoc(userId, settings),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  async saveLateFeeConfig(
    userId: string,
    config: LateFeeConfig
  ): Promise<void> {
    const current = await this.findFinanceSettings(userId);
    await this.saveFinanceSettings(userId, {
      lateFee: config,
      cancellation: current.cancellation,
    });
  }

  async saveCancellationFeeConfig(
    userId: string,
    config: CancellationFeeConfig
  ): Promise<void> {
    const current = await this.findFinanceSettings(userId);
    await this.saveFinanceSettings(userId, {
      lateFee: current.lateFee,
      cancellation: config,
    });
  }
}
