import { friendlyErrorMessage } from "@/app/lib/friendlyError";
import { AppError } from "@/core/errors/AppErrors";

describe("friendlyErrorMessage", () => {
  it("traduz códigos do Firestore para pt-BR", () => {
    const error = Object.assign(new Error("Missing or insufficient permissions."), {
      code: "permission-denied",
    });
    expect(friendlyErrorMessage(error)).toContain("permissão");
  });

  it("traduz códigos com prefixo firestore/", () => {
    const error = Object.assign(new Error("unavailable"), {
      code: "firestore/unavailable",
    });
    expect(friendlyErrorMessage(error)).toContain("indisponível");
  });

  it("traduz códigos do Firebase Auth", () => {
    const error = Object.assign(
      new Error("Firebase: Error (auth/invalid-credential)."),
      { code: "auth/invalid-credential" }
    );
    expect(friendlyErrorMessage(error)).toBe("E-mail ou senha incorretos.");
  });

  it("não vaza a mensagem crua de permissão do Firestore", () => {
    const result = friendlyErrorMessage(
      new Error("Missing or insufficient permissions.")
    );
    expect(result).not.toContain("Missing");
    expect(result).toContain("permissão");
  });

  it("traduz falha de rede em texto", () => {
    expect(friendlyErrorMessage(new Error("Failed to fetch"))).toContain(
      "conexão"
    );
    expect(
      friendlyErrorMessage(new Error("NetworkError when attempting to fetch"))
    ).toContain("conexão");
  });

  it("preserva mensagens de domínio (AppError < 500)", () => {
    const error = new AppError("A mensalidade deve ser maior que zero.", 400);
    expect(friendlyErrorMessage(error)).toBe(
      "A mensalidade deve ser maior que zero."
    );
  });

  it("não preserva AppError 500 com mensagem técnica", () => {
    const error = new AppError(
      "FirebaseError: PERMISSION_DENIED at firestore/collection",
      500
    );
    const result = friendlyErrorMessage(error, "Fallback amigável.");
    expect(result).toBe("Fallback amigável.");
  });

  it("usa o fallback para erros desconhecidos", () => {
    expect(friendlyErrorMessage(null)).toBe("Algo deu errado. Tente novamente.");
    expect(friendlyErrorMessage(undefined, "Tente de novo.")).toBe(
      "Tente de novo."
    );
    expect(friendlyErrorMessage({})).toBe("Algo deu errado. Tente novamente.");
  });

  it("preserva mensagens curtas já amigáveis", () => {
    expect(friendlyErrorMessage("Turma não encontrada.")).toBe(
      "Turma não encontrada."
    );
  });

  it("substitui mensagens longas/técnicas pelo fallback", () => {
    const technical = `Cannot read properties of undefined (reading 'x') ${"a".repeat(300)}`;
    expect(friendlyErrorMessage(new Error(technical))).toBe(
      "Algo deu errado. Tente novamente."
    );
  });
});
