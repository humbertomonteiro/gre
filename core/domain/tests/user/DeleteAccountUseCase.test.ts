import {
  AccountDataEraser,
  AuthUserEraser,
  DeleteAccountUseCase,
} from "../../use-cases/user/DeleteAccountUseCase";

describe("DeleteAccountUseCase", () => {
  const accountData: jest.Mocked<AccountDataEraser> = {
    deleteAllUserData: jest.fn(),
  };
  const authUsers: jest.Mocked<AuthUserEraser> = {
    deleteUser: jest.fn(),
  };

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("apaga os dados do dono e depois o usuário do Auth", async () => {
    accountData.deleteAllUserData.mockResolvedValue({
      students: 2,
      notes: 5,
      users: 1,
    });
    const useCase = new DeleteAccountUseCase(accountData, authUsers);

    const result = await useCase.execute("dono-1");

    expect(result.isSuccess).toBe(true);
    expect(result.value?.deletedByCollection.students).toBe(2);
    expect(accountData.deleteAllUserData).toHaveBeenCalledWith("dono-1");
    expect(authUsers.deleteUser).toHaveBeenCalledWith("dono-1");
    const dataOrder =
      accountData.deleteAllUserData.mock.invocationCallOrder[0];
    const authOrder = authUsers.deleteUser.mock.invocationCallOrder[0];
    expect(dataOrder).toBeLessThan(authOrder);
  });

  it("só apaga dados do uid autenticado (nunca de outro dono)", async () => {
    accountData.deleteAllUserData.mockResolvedValue({});
    const useCase = new DeleteAccountUseCase(accountData, authUsers);

    await useCase.execute("dono-1");

    expect(accountData.deleteAllUserData).toHaveBeenCalledTimes(1);
    expect(accountData.deleteAllUserData).not.toHaveBeenCalledWith("dono-2");
    expect(authUsers.deleteUser).not.toHaveBeenCalledWith("dono-2");
  });

  it("se a eliminação dos dados falhar, o usuário do Auth não é apagado", async () => {
    accountData.deleteAllUserData.mockRejectedValue(new Error("falha"));
    const useCase = new DeleteAccountUseCase(accountData, authUsers);

    const result = await useCase.execute("dono-1");

    expect(result.isSuccess).toBe(false);
    expect(authUsers.deleteUser).not.toHaveBeenCalled();
  });
});
