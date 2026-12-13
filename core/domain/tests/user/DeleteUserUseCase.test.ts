import { DeleteUserUseCase } from "../../use-cases/user/DeleteUserUseCase";
import { UserRepository } from "../../../types/repositories";
import { User } from "../../entities";
import { AppError } from "../../../errors";

const mockUserRepository: jest.Mocked<UserRepository> = {
  save: jest.fn(),
  findByUid: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
};

function existingUser() {
  return User.create({
    id: "user-123",
    name: "Humberto Silva",
    email: "humberto@email.com",
  }).value!;
}

describe("DeleteUserUseCase", () => {
  let useCase: DeleteUserUseCase;

  beforeEach(() => {
    jest.resetAllMocks();
    useCase = new DeleteUserUseCase(mockUserRepository);
  });

  it("deve deletar um usuário com sucesso", async () => {
    mockUserRepository.findByUid.mockResolvedValue(existingUser());
    mockUserRepository.delete.mockResolvedValue(undefined);

    const result = await useCase.execute("user-123");

    expect(result.isSuccess).toBe(true);
    expect(result.value).toBe("Deleted successfully");
    expect(mockUserRepository.findByUid).toHaveBeenCalledWith("user-123");
    expect(mockUserRepository.delete).toHaveBeenCalledWith("user-123");
  });

  it("deve retornar erro se o usuário não for encontrado", async () => {
    mockUserRepository.findByUid.mockRejectedValue(
      new AppError("Usuário não encontrado", 404)
    );

    const result = await useCase.execute("invalid-uid");

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(AppError);
    expect(result.error?.message).toBe("Usuário não encontrado");
    expect(result.error?.statusCode).toBe(404);
    expect(mockUserRepository.delete).not.toHaveBeenCalled();
  });

  it("deve retornar erro se o repositório lançar exceção ao deletar", async () => {
    mockUserRepository.findByUid.mockResolvedValue(existingUser());
    mockUserRepository.delete.mockRejectedValue(new Error("DB error"));

    const result = await useCase.execute("user-123");

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(AppError);
    expect(result.error?.message).toContain("Erro ao tentar deletar: DB error");
  });
});
