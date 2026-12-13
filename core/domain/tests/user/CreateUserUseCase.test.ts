import { CreateUserUseCase } from "../../use-cases/user/CreateUserUseCase";
import { User } from "../../entities";
import { AppError, UserError } from "../../../errors";
import { UserRepository } from "../../../types/repositories";
import { AuthProvider } from "../../../application/providers/AuthProvider";

const mockUserRepository: jest.Mocked<UserRepository> = {
  save: jest.fn(),
  findByUid: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
};

const mockAuth: jest.Mocked<AuthProvider> = {
  register: jest.fn(),
  login: jest.fn(),
  logout: jest.fn(),
  getCurrentUser: jest.fn(),
  onAuthStateChanged: jest.fn(),
  sendPasswordReset: jest.fn(),
  getIdToken: jest.fn(),
  reauthenticate: jest.fn(),
  deleteCurrentUser: jest.fn(),
};

describe("CreateUserUseCase", () => {
  let useCase: CreateUserUseCase;

  beforeEach(() => {
    jest.resetAllMocks();
    useCase = new CreateUserUseCase(mockUserRepository, mockAuth);
    mockAuth.register.mockResolvedValue({ userId: "uid-123" });
    mockAuth.deleteCurrentUser.mockResolvedValue(undefined);
    mockAuth.logout.mockResolvedValue(undefined);
  });

  const validData = {
    name: "Humberto Silva",
    email: "humberto@email.com",
    password: "strong-password",
  };

  it("deve criar um usuário com sucesso", async () => {
    const result = await useCase.execute(validData);

    expect(result.isSuccess).toBe(true);
    expect(result.value).toBeInstanceOf(User);
    expect(result.value?.id).toBe("uid-123");
    expect(result.value?.email).toBe(validData.email);
    expect(mockAuth.register).toHaveBeenCalledWith(
      validData.email,
      validData.password
    );
    expect(mockUserRepository.save).toHaveBeenCalledTimes(1);
    expect(mockUserRepository.save).toHaveBeenCalledWith(result.value);
  });

  it("não deve persistir nenhum dado de senha", async () => {
    const result = await useCase.execute(validData);

    const dto = result.value?.toDTO();
    expect(dto).not.toHaveProperty("passwordHash");
    expect(dto).not.toHaveProperty("password");
    expect(JSON.stringify(dto)).not.toContain(validData.password);
  });

  it("deve retornar erro se o nome for inválido, sem criar conta no Auth", async () => {
    const invalidData = { ...validData, name: "A" };

    const result = await useCase.execute(invalidData);

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(UserError);
    expect(mockAuth.register).not.toHaveBeenCalled();
    expect(mockUserRepository.save).not.toHaveBeenCalled();
  });

  it("deve retornar erro se o email for inválido, sem criar conta no Auth", async () => {
    const invalidData = { ...validData, email: "invalid-email" };

    const result = await useCase.execute(invalidData);

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(UserError);
    expect(mockAuth.register).not.toHaveBeenCalled();
    expect(mockUserRepository.save).not.toHaveBeenCalled();
  });

  it("deve propagar erro do provedor de autenticação", async () => {
    mockAuth.register.mockRejectedValue(
      new AppError("Este e-mail já está cadastrado.", 409)
    );

    const result = await useCase.execute(validData);

    expect(result.isSuccess).toBe(false);
    expect(result.error?.message).toBe("Este e-mail já está cadastrado.");
    expect(result.error?.statusCode).toBe(409);
    expect(mockUserRepository.save).not.toHaveBeenCalled();
  });

  it("deve apagar a conta do Auth se o perfil não salvar", async () => {
    mockUserRepository.save.mockRejectedValue(new Error("DB error"));

    const result = await useCase.execute(validData);

    expect(result.isSuccess).toBe(false);
    expect(result.error?.message).toBe("DB error");
    expect(mockAuth.deleteCurrentUser).toHaveBeenCalledTimes(1);
  });
});
