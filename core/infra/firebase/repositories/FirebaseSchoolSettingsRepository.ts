import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../config";
import { convertTimestampsToDates, stripUndefined } from "../firestoreData";
import {
  normalizeSchoolSettings,
  SchoolSettings,
} from "@/core/types/entities/schoolSettingsTypes";

/**
 * Configuração da escola em `schoolSettings/{uid}` (um documento
 * por dono). Documento ausente = escola ainda não configurada
 * (null), não erro — os documentos do aluno mostram lacunas.
 */
export class FirebaseSchoolSettingsRepository {
  private collection = "schoolSettings";

  async get(userId: string): Promise<SchoolSettings | null> {
    const docRef = doc(db, this.collection, userId);
    const docSnap = await getDoc(docRef);
    if (!docSnap.exists()) return null;
    const data = convertTimestampsToDates(docSnap.data()) as Partial<SchoolSettings>;
    return normalizeSchoolSettings(data, userId);
  }

  async save(settings: SchoolSettings): Promise<void> {
    const normalized = normalizeSchoolSettings(
      { ...settings, updatedAt: new Date() },
      settings.userId
    );
    const docRef = doc(db, this.collection, settings.userId);
    await setDoc(docRef, stripUndefined(normalized));
  }
}
