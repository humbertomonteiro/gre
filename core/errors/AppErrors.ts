export class AppError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;

    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Converte um erro desconhecido (catch) em AppError, preservando
 * AppErrors já tipados. Substitui os `catch (error: any)` espalhados
 * pelos casos de uso.
 */
export function toAppError(error: unknown, fallbackMessage: string): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof Error && error.message) {
    return new AppError(error.message, 500);
  }
  return new AppError(fallbackMessage, 500);
}
