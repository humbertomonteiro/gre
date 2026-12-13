import {
  TransactionProps,
  UpdateTransactionProps,
} from "@/core/types/entities";
import { TransactionRepository } from "@/core/types/repositories";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocsFromServer,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { db } from "../config";
import { convertTimestampsToDates, stripUndefined } from "../firestoreData";
import { Transaction } from "@/core/domain/entities";
import { AppError } from "@/core/errors";

function toTransaction(data: unknown, id: string): Transaction {
  const props = convertTimestampsToDates(data) as TransactionProps;
  const transaction = Transaction.create({ ...props, id });
  if (!transaction.isSuccess || !transaction.value) throw transaction.error;
  return transaction.value;
}

export class FirebaseTransactionRepository implements TransactionRepository {
  // Nome histórico da coleção de transações no Firestore.
  private collection = "repositories";

  async save(transaction: Transaction): Promise<void> {
    const docRef = doc(db, this.collection, transaction.id);
    await setDoc(docRef, stripUndefined(transaction.toDTO()));
  }

  async findById(id: string): Promise<Transaction | null> {
    const docRef = doc(db, this.collection, id);
    const docSnap = await getDoc(docRef);
    if (!docSnap.exists()) return null;
    return toTransaction(docSnap.data(), docSnap.id);
  }

  async findByUserId(userId: string): Promise<Transaction[]> {
    const q = query(
      collection(db, this.collection),
      where("userId", "==", userId)
    );
    const docSnap = await getDocsFromServer(q);
    return docSnap.docs.map((d) => toTransaction(d.data(), d.id));
  }

  async update(id: string, updates: UpdateTransactionProps): Promise<void> {
    const current = await this.findById(id);
    if (!current) throw new AppError("Transação não encontrada", 404);

    const updatedTransaction = current.update(updates);
    if (!updatedTransaction.isSuccess || !updatedTransaction.value) {
      throw updatedTransaction.error;
    }

    const docRef = doc(db, this.collection, id);
    await setDoc(docRef, stripUndefined(updatedTransaction.value.toDTO()));
  }

  async delete(id: string): Promise<void> {
    const docRef = doc(db, this.collection, id);
    await deleteDoc(docRef).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      throw new AppError(`Erro ao deletar transação: ${message}`, 500);
    });
  }
}
