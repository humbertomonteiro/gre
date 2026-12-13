import { UpdateUserProps, UserProps } from "../../types/entities";
import { AppError, Result, UserError } from "../../errors";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Perfil do usuário (professor). As credenciais vivem exclusivamente no
 * Firebase Auth — nenhum dado de senha (nem hash) é guardado aqui ou no
 * Firestore.
 */
export class User {
  private constructor(private props: UserProps) {}

  public static create(props: UserProps): Result<User> {
    const error = this.validateProps(props);
    if (error) return Result.failure<User>(error);

    const now = new Date();

    // Constrói a partir de campos conhecidos: qualquer campo legado
    // (ex.: passwordHash de documentos antigos) é descartado aqui e
    // nunca volta a ser persistido.
    const validatedProps: UserProps = {
      id: props.id,
      name: props.name,
      email: props.email,
      createdAt: props.createdAt ?? now,
      updatedAt: props.updatedAt ?? now,
    };

    return Result.success(new User(validatedProps));
  }

  public update(updates: UpdateUserProps): Result<User> {
    const updateProps: UserProps = {
      ...this.props,
      ...updates,
      id: this.props.id,
      updatedAt: new Date(),
    };

    const error = User.validateProps(updateProps);
    if (error) return Result.failure<User>(error);

    return Result.success(new User(updateProps));
  }

  /** Valida nome/e-mail sem precisar instanciar a entidade. */
  public static validateProps(props: Partial<UserProps>): AppError | null {
    if (props.name !== undefined && props.name.trim().length < 3) {
      return new UserError("name", "Nome deve ter pelo menos 3 caracteres");
    }

    if (props.email !== undefined && !EMAIL_REGEX.test(props.email)) {
      return new UserError("email", "E-mail inválido");
    }

    return null;
  }

  get id() {
    return this.props.id;
  }
  get name() {
    return this.props.name;
  }
  get email() {
    return this.props.email;
  }
  get createdAt() {
    return new Date(this.props.createdAt ?? Date.now());
  }
  get updatedAt() {
    return new Date(this.props.updatedAt ?? Date.now());
  }

  toDTO(): UserProps {
    return { ...this.props };
  }
}
