import { TransactionProps, UpdateTransactionProps } from "../../types/entities";
import { AppError, Result } from "../../errors";
import { TransactionError } from "../../errors/TransactionError";
import {
  centsToReais,
  isValidCents,
  normalizeMoneyToCents,
} from "../../application/money/money";
import { isCivilDate, toCivilDate } from "../../application/dates/civilDate";

export class Transaction {
  private constructor(private props: TransactionProps) {}

  // Criação da transação
  public static create(props: TransactionProps): Result<Transaction> {
    const normalized = Transaction.normalize(props);
    const error = this.validate(normalized);
    if (error) return Result.failure<Transaction>(error);

    const now = new Date();
    const validatedProps: TransactionProps = {
      ...normalized,
      createdAt: normalized.createdAt ?? now,
      updatedAt: normalized.updatedAt ?? now,
    };

    const transaction = new Transaction(validatedProps);
    return Result.success(transaction);
  }

  public update(updates: UpdateTransactionProps): Result<Transaction> {
    const updatedProps: TransactionProps = Transaction.normalize({
      ...this.props,
      ...updates,
      // Centavos são a fonte da verdade: o campo novo vence; o
      // legado só é usado quando é ele que está sendo atualizado.
      valueCents:
        updates.valueCents !== undefined
          ? updates.valueCents
          : updates.value !== undefined
            ? (normalizeMoneyToCents(undefined, updates.value) ?? Number.NaN)
            : this.props.valueCents,
      value: undefined,
      // Identidade e dono nunca mudam numa atualização.
      id: this.props.id,
      userId: this.props.userId,
      updatedAt: new Date(),
    });

    const error = Transaction.validate(updatedProps);
    if (error) return Result.failure<Transaction>(error);

    return Result.success(new Transaction(updatedProps));
  }

  /**
   * Normaliza um documento/DTO (novo ou legado): valor em centavos
   * inteiros como fonte da verdade (legado em reais sincronizado
   * para a escrita dupla da transição) e data como data civil.
   */
  public static normalize(props: TransactionProps): TransactionProps {
    const valueCents =
      normalizeMoneyToCents(props.valueCents, props.value) ?? Number.NaN;
    const normalized: TransactionProps = {
      ...props,
      valueCents,
      value: isValidCents(valueCents) ? centsToReais(valueCents) : props.value,
      date: toCivilDate(props.date) ?? props.date,
    };
    // Sem chaves `undefined`: o Firestore (Admin SDK) rejeita a escrita.
    for (const key of Object.keys(normalized) as Array<
      keyof TransactionProps
    >) {
      if (normalized[key] === undefined) delete normalized[key];
    }
    return normalized;
  }

  // Valida as regras da transação
  private static validate(props: Partial<TransactionProps>): AppError | null {
    if (!props.userId || !props.userId.trim()) {
      return new TransactionError("userId", "O userId é obrigatório");
    }

    if (
      props.valueCents !== undefined &&
      (!isValidCents(props.valueCents) || props.valueCents <= 0)
    ) {
      return new TransactionError("value", "O valor deve ser maior que zero");
    }

    if (props.type && !["income", "expense"].includes(props.type)) {
      return new TransactionError("type", "Tipo de transação inválido");
    }

    if (props.status && !["pending", "paid"].includes(props.status)) {
      return new TransactionError("status", "Status inválido");
    }

    if (props.date !== undefined && !isCivilDate(props.date)) {
      return new TransactionError("date", "Data inválida");
    }

    return null;
  }

  // Métodos para alterar status
  public markAsPaid(): Transaction {
    return new Transaction({
      ...this.props,
      status: "paid",
      updatedAt: new Date(),
    });
  }

  public markAsPending(): Transaction {
    return new Transaction({
      ...this.props,
      status: "pending",
      updatedAt: new Date(),
    });
  }

  // Getters
  get id() {
    return this.props.id;
  }
  get userId() {
    return this.props.userId;
  }
  get valueCents() {
    return this.props.valueCents;
  }
  /** @deprecated Valor em reais decimais derivado dos centavos (transição). */
  get value() {
    return centsToReais(this.props.valueCents);
  }
  get type() {
    return this.props.type;
  }
  get status() {
    return this.props.status;
  }
  get date() {
    return this.props.date;
  }
  get description() {
    return this.props.description;
  }
  get createdAt() {
    return this.props.createdAt;
  }
  get updatedAt() {
    return this.props.updatedAt;
  }

  public toDTO(): TransactionProps {
    return structuredClone(this.props);
  }
}
