import { getAdminDb } from "../config";
import type { AccountDataEraser } from "@/core/domain/use-cases/user/DeleteAccountUseCase";

// Coleções de dados escopadas por userId (mesmas das regras do
// Firestore). whatsappSettings e users usam o UID como id do documento.
const USER_SCOPED_COLLECTIONS = [
  "students",
  "class",
  "repositories",
  "notes",
  "monthlyPayments",
] as const;

const BATCH_LIMIT = 400;

/**
 * Apaga todos os documentos de um dono com o Admin SDK (que ignora
 * as regras do Firestore por natureza — por isso só roda no
 * servidor, a partir da rota autenticada de exclusão de conta).
 */
export class AdminAccountDataRepository implements AccountDataEraser {
  async deleteAllUserData(uid: string): Promise<Record<string, number>> {
    const db = getAdminDb();
    const deleted: Record<string, number> = {};

    for (const collectionName of USER_SCOPED_COLLECTIONS) {
      deleted[collectionName] = await this.deleteWhereUserId(
        collectionName,
        uid
      );
    }

    for (const collectionName of ["whatsappSettings", "schoolSettings", "financeSettings", "pricingSettings", "users"] as const) {
      const ref = db.collection(collectionName).doc(uid);
      const snap = await ref.get();
      if (snap.exists) {
        await ref.delete();
        deleted[collectionName] = 1;
      } else {
        deleted[collectionName] = 0;
      }
    }

    return deleted;
  }

  private async deleteWhereUserId(
    collectionName: string,
    uid: string
  ): Promise<number> {
    const db = getAdminDb();
    let total = 0;

    // Apaga em lotes até não restar documento do dono.
    for (;;) {
      const snap = await db
        .collection(collectionName)
        .where("userId", "==", uid)
        .limit(BATCH_LIMIT)
        .get();
      if (snap.empty) break;

      const batch = db.batch();
      snap.docs.forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
      total += snap.size;
      if (snap.size < BATCH_LIMIT) break;
    }

    return total;
  }
}
