import { Transaction } from "../../entities/Transaction";
import {
  TransactionProps,
  TransactionStatus,
  TransactionType,
} from "../../../types/entities/TransactionTypes";
import { TransactionError } from "../../../errors";

describe("Transaction entity", () => {
  const validProps: TransactionProps = {
    id: "txn-1",
    userId: "user-1",
    valueCents: 10000,
    type: "income",
    status: "pending",
    date: "2026-03-15",
    description: "Mensalidade",
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it("should create a transaction successfully", () => {
    const result = Transaction.create(validProps);
    expect(result.isSuccess).toBe(true);
    expect(result.value).toBeInstanceOf(Transaction);
    expect(result.value?.valueCents).toBe(validProps.valueCents);
  });

  it("should fail if value is less than or equal to 0", () => {
    const result = Transaction.create({ ...validProps, valueCents: 0 });
    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(TransactionError);
    expect(result.error?.message).toBe("O valor deve ser maior que zero");
  });

  it("should fail if userId is empty", () => {
    const result = Transaction.create({ ...validProps, userId: "" });
    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(TransactionError);
    expect(result.error?.message).toBe("O userId é obrigatório");
  });

  it("should fail if type is invalid", () => {
    const result = Transaction.create({
      ...validProps,
      type: "other" as unknown as TransactionType,
    });
    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(TransactionError);
    expect(result.error?.message).toBe("Tipo de transação inválido");
  });

  it("should fail if status is invalid", () => {
    const result = Transaction.create({
      ...validProps,
      status: "done" as unknown as TransactionStatus,
    });
    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(TransactionError);
    expect(result.error?.message).toBe("Status inválido");
  });

  it("should update a transaction successfully", () => {
    const transaction = Transaction.create(validProps).value!;
    const updateResult = transaction.update({
      valueCents: 20000,
      description: "Ajuste",
    });
    expect(updateResult.isSuccess).toBe(true);
    expect(updateResult.value?.valueCents).toBe(20000);
    expect(updateResult.value?.description).toBe("Ajuste");
  });

  it("should fail update if value is invalid", () => {
    const transaction = Transaction.create(validProps).value!;
    const updateResult = transaction.update({ valueCents: -5000 });
    expect(updateResult.isSuccess).toBe(false);
    expect(updateResult.error).toBeInstanceOf(TransactionError);
    expect(updateResult.error?.message).toBe("O valor deve ser maior que zero");
  });

  it("should mark transaction as paid", () => {
    const transaction = Transaction.create(validProps).value!;
    const paidTransaction = transaction.markAsPaid();
    expect(paidTransaction.status).toBe("paid");
  });

  it("should mark transaction as pending", () => {
    const transaction = Transaction.create(validProps).value!;
    const pendingTransaction = transaction.markAsPending();
    expect(pendingTransaction.status).toBe("pending");
  });

  it("toDTO should return a clone of the transaction props", () => {
    const transaction = Transaction.create(validProps).value!;
    const dto = transaction.toDTO();
    expect(dto).toEqual({ ...validProps, value: 100 });
    expect(dto).not.toBe(transaction); // garante clone, não referência
  });
});
