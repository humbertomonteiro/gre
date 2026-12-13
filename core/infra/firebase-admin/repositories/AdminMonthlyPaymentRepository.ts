import { QueryDocumentSnapshot, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "../config";
import { MonthlyPayment } from "@/core/domain/entities";
import { AppError } from "@/core/errors";
import {
  MonthlyPaymentProps,
  MonthlyPaymentRepository,
  UpdatePaymentInput,
} from "@/core/types/entities";

function convertToDate(data: unknown): unknown {
  if (data === null || data === undefined) return data;
  if (data instanceof Timestamp) return data.toDate();
  if (Array.isArray(data)) return data.map(convertToDate);
  if (typeof data === "object") {
    const out: Record<string, unknown> = {};
    for (const k in data as object)
      out[k] = convertToDate((data as Record<string, unknown>)[k]);
    return out;
  }
  return data;
}

const COLLECTION = "monthlyPayments";

/** Repositório server-side (Admin SDK) — usado apenas pelo cron, que precisa ler/escrever entre todos os usuários. */
export class AdminMonthlyPaymentRepository implements MonthlyPaymentRepository {
  async save(payment: MonthlyPayment): Promise<void> {
    await getAdminDb().collection(COLLECTION).doc(payment.id).set(payment.toDTO());
  }

  async update(id: string, input: UpdatePaymentInput): Promise<void> {
    await getAdminDb()
      .collection(COLLECTION)
      .doc(id)
      .update({ ...MonthlyPayment.normalizeUpdate(input), updatedAt: new Date() });
  }

  async findByUserAndMonth(
    userId: string,
    month: number,
    year: number
  ): Promise<MonthlyPayment[]> {
    const snap = await getAdminDb()
      .collection(COLLECTION)
      .where("userId", "==", userId)
      .where("month", "==", month)
      .where("year", "==", year)
      .get();
    return this.toEntities(snap.docs);
  }

  async findOverdueByUser(userId: string): Promise<MonthlyPayment[]> {
    const snap = await getAdminDb()
      .collection(COLLECTION)
      .where("userId", "==", userId)
      .where("status", "==", "overdue")
      .get();
    return this.toEntities(snap.docs);
  }

  async findByStudent(
    studentId: string,
    userId: string
  ): Promise<MonthlyPayment[]> {
    const snap = await getAdminDb()
      .collection(COLLECTION)
      .where("studentId", "==", studentId)
      .where("userId", "==", userId)
      .get();
    return this.toEntities(snap.docs);
  }

  async findAllByUser(userId: string): Promise<MonthlyPayment[]> {
    const snap = await getAdminDb()
      .collection(COLLECTION)
      .where("userId", "==", userId)
      .get();
    return this.toEntities(snap.docs);
  }

  async delete(id: string): Promise<void> {
    await getAdminDb()
      .collection(COLLECTION)
      .doc(id)
      .delete()
      .catch((e) => {
        throw new AppError(`Erro ao deletar pagamento: ${e.message}`, 500);
      });
  }

  private toEntities(docs: QueryDocumentSnapshot[]): MonthlyPayment[] {
    return docs.map((d) => {
      const data = convertToDate(d.data()) as MonthlyPaymentProps;
      const result = MonthlyPayment.create(data);
      if (!result.isSuccess) throw result.error;
      return result.value!;
    });
  }
}
