export type TransactionType = "income" | "expense";
export type TransactionStatus = "pending" | "paid" | "overdue";

export interface TransactionProps {
  id: string;
  userId: string;
  value: number;
  type: TransactionType;
  status: TransactionStatus;
  date: Date;
  description?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export type UpdateTransactionProps = Partial<
  Omit<TransactionProps, "id" | "userId" | "createdAt" | "updatedAt">
>;
