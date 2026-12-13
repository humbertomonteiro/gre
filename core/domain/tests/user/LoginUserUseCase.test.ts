import { LoginUserUseCase } from "../../use-cases/user/LoginUserUseCase";
import { AppError } from "../../../errors";
import { User } from "../../entities";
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

describe("LoginUserUseCase", () => {
  let useCase: LoginUserUseCase;

  beforeEach(() => {
    jest.resetAllMocks();
    useCase = new LoginUserUseCase(mockUserRepository, mockAuth);
    mockAuth.login.mockResolvedValue({ userId: "user-123" });
    mockAuth.logout.mockResolvedValue(undefined);
  });

  const validUserProps = {
    id: "user-123",
    name: "Humberto Silva",
    email: "humberto@email.com",
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const validLoginData = {
    email: "humberto@email.com",
    password: "plain-password",
  };

  it("deve fazer login com sucesso e retornar o perfil pelo UID", async () => {
    const user = User.create(validUserProps).value!;
    mockUserRepository.findByUid.mockResolvedValue(user);

    const result = await useCase.execute(validLoginData);

    expect(result.isSuccess).toBe(true);
    expect(result.value).toBe(user);
    expect(mockAuth.login).toHaveBeenCalledWith(
      validLoginData.email,
      validLoginData.password
    );
    expect(mockUserRepository.findByUid).toHaveBeenCalledWith("user-123");
    expect(result.value?.toDTO()).not.toHaveProperty("passwordHash");
  });

  it("deve retornar erro se o perfil não for encontrado e encerrar a sessão", async () => {
    mockUserRepository.findByUid.mockRejectedValue(
      new AppError("Usuário não encontrado", 404)
    );

    const result = await useCase.execute(validLoginData);

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(AppError);
    expect(result.error?.message).toBe("Perfil de usuário não encontrado.");
    expect(result.error?.statusCode).toBe(404);
    expect(mockAuth.logout).toHaveBeenCalledTimes(1);
  });

  it("deve retornar erro se as credenciais forem inválidas", async () => {
    mockAuth.login.mockRejectedValue(
      new AppError("E-mail ou senha incorretos.", 401)
    );

    const result = await useCase.execute(validLoginData);

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(AppError);
    expect(result.error?.message).toBe("E-mail ou senha incorretos.");
    expect(result.error?.statusCode).toBe(401);
    expect(mockUserRepository.findByUid).not.toHaveBeenCalled();
  });

  it("deve propagar erro inesperado do provedor de autenticação", async () => {
    mockAuth.login.mockRejectedValue(new Error("network down"));

    const result = await useCase.execute(validLoginData);

    expect(result.isSuccess).toBe(false);
    expect(result.error).toBeInstanceOf(AppError);
    expect(result.error?.message).toBe("network down");
  });
});
