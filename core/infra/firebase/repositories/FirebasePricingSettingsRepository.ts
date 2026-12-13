import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../config";
import { convertTimestampsToDates, stripUndefined } from "../firestoreData";
import {
  normalizePricingSettings,
  PricingSettings,
} from "@/core/application/pricing/pricing";

/**
 * Tabelas de preços e cláusulas do contrato em
 * `pricingSettings/{uid}` (um documento por dono). Sem documento,
 * valem as tabelas padrão — nada é gravado automaticamente.
 */
export class FirebasePricingSettingsRepository {
  private collection = "pricingSettings";

  async get(userId: string): Promise<PricingSettings> {
    const snap = await getDoc(doc(db, this.collection, userId));
    const data = snap.exists()
      ? convertTimestampsToDates(snap.data())
      : null;
    return normalizePricingSettings(data, userId);
  }

  async save(settings: PricingSettings): Promise<PricingSettings> {
    const normalized = normalizePricingSettings(
      { ...settings, updatedAt: new Date() },
      settings.userId
    );
    await setDoc(
      doc(db, this.collection, settings.userId),
      stripUndefined({
        ...normalized,
        updatedAt: serverTimestamp(),
      })
    );
    return normalized;
  }
}
