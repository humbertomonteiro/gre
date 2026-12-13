import {
  collection,
  deleteDoc,
  doc,
  getDocsFromServer,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "../config";
import { convertTimestampsToDates, stripUndefined } from "../firestoreData";
import { MonthlyPayment } from "@/core/domain/entities";
import { AppError } from "@/core/errors";
import {
  MonthlyPaymentProps,
  MonthlyPaymentRepository,
  UpdatePaymentInput,
} from "@/core/types/entities";

function toMonthlyPayment(data: unknown, id: string): MonthlyPayment {
  const props = convertTimestampsToDates(data) as MonthlyPaymentProps;
  const result = MonthlyPayment.create({ ...props, id });
  if (!result.isSuccess || !result.value) throw result.error;
  return result.value;
}

export class FirebaseMonthlyPaymentRepository
  implements MonthlyPaymentRepository
{
  private col = "monthlyPayments";

  async save(payment: MonthlyPayment): Promise<void> {
    const ref = doc(db, this.col, payment.id);
    await setDoc(ref, stripUndefined(payment.toDTO()));
  }

  async update(id: string, input: UpdatePaymentInput): Promise<void> {
    const ref = doc(db, this.col, id);
    await updateDoc(
      ref,
      stripUndefined({
        ...MonthlyPayment.normalizeUpdate(input),
        updatedAt: new Date(),
      })
    );
  }

  /** Todos os pagamentos de um usuário em determinado mês/ano */
  async findByUserAndMonth(
    userId: string,
    month: number,
    year: number
  ): Promise<MonthlyPayment[]> {
    const q = query(
      collection(db, this.col),
      where("userId", "==", userId),
      where("month", "==", month),
      where("year", "==", year)
    );
    const snap = await getDocsFromServer(q);
    return snap.docs.map((d) => toMonthlyPayment(d.data(), d.id));
  }

  /** Todos os pagamentos em atraso de um usuário (para notificações) */
  async findOverdueByUser(userId: string): Promise<MonthlyPayment[]> {
    const q = query(
      collection(db, this.col),
      where("userId", "==", userId),
      where("status", "==", "overdue")
    );
    const snap = await getDocsFromServer(q);
    return snap.docs.map((d) => toMonthlyPayment(d.data(), d.id));
  }

  /** Histórico completo de um aluno, escopado pelo dono. */
  async findByStudent(
    studentId: string,
    userId: string
  ): Promise<MonthlyPayment[]> {
    const q = query(
      collection(db, this.col),
      where("userId", "==", userId),
      where("studentId", "==", studentId)
    );
    const snap = await getDocsFromServer(q);
    return snap.docs.map((d) => toMonthlyPayment(d.data(), d.id));
  }

  async findAllByUser(userId: string): Promise<MonthlyPayment[]> {
    const q = query(
      collection(db, this.col),
      where("userId", "==", userId)
    );
    const snap = await getDocsFromServer(q);
    return snap.docs.map((d) => toMonthlyPayment(d.data(), d.id));
  }

  async delete(id: string): Promise<void> {
    await deleteDoc(doc(db, this.col, id)).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      throw new AppError(`Erro ao deletar pagamento: ${message}`, 500);
    });
  }
}
