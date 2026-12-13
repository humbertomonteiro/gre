import { CivilDate } from "../../application/dates/civilDate";

export type TransactionType = "income" | "expense";
export type TransactionStatus = "pending" | "paid" | "overdue";

export interface TransactionProps {
  id: string;
  userId: string;
  /** Valor em centavos inteiros (fonte da verdade). */
  valueCents: number;
  /** @deprecated Valor legado em reais decimais (transição). */
  value?: number;
  type: TransactionType;
  status: TransactionStatus;
  /** Data civil da transação ("YYYY-MM-DD"). */
  date: CivilDate;
  description?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export type UpdateTransactionProps = Partial<
  Omit<TransactionProps, "id" | "userId" | "createdAt" | "updatedAt">
>;
