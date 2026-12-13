import { Student } from "../../entities/Student";
import { GRADES, StudentProps } from "../../../types/entities";

function makeProps(overrides: Partial<StudentProps> = {}): StudentProps {
  return {
    id: "s1",
    userId: "user-1",
    classId: "class-1",
    name: "Aluno Teste",
    birthDate: "2015-01-01",
    grade: GRADES[0],
    schoolName: "Escola",
    guardianName: "Responsável",
    phone: "11999999999",
    supportStartDate: "2026-12-13",
    monthlyPaymentCents: 20000,
    paymentDay: 10,
    ...overrides,
  };
}

describe("Student — contrato", () => {
  it("cria aluno com contrato de 6 meses e calcula o término", () => {
    const result = Student.create(
      makeProps({ contractDurationMonths: 6, contractStartDate: "2026-12-13" })
    );
    expect(result.isSuccess).toBe(true);
    const student = result.value!;
    expect(student.contractEndDate).toBe("2027-06-12");
    expect(student.contractStatus).toBe("vigente");
    expect(student.isMonthInContract(12, 2026)).toBe(true);
    expect(student.isMonthInContract(7, 2027)).toBe(false);
  });

  it("sem campos de contrato, assume indefinido desde o início do atendimento", () => {
    const student = Student.create(makeProps()).value!;
    expect(student.contractDurationMonths).toBeNull();
    expect(student.contractStartDate).toBe("2026-12-13");
    expect(student.contractEndDate).toBeNull();
    expect(student.isMonthInContract(1, 2030)).toBe(true);
  });

  it("rejeita duração de contrato inválida", () => {
    const result = Student.create(
      makeProps({
        contractDurationMonths: 25 as StudentProps["contractDurationMonths"],
      })
    );
    expect(result.isSuccess).toBe(false);
  });

  it("renova o contrato e registra no histórico", () => {
    const student = Student.create(
      makeProps({ contractDurationMonths: 6, contractStartDate: "2026-12-13" })
    ).value!;
    const renewed = student.renewContract(12);
    expect(renewed.isSuccess).toBe(true);
    expect(renewed.value!.contractRenewals).toHaveLength(1);
    expect(renewed.value!.contractEndDate).toBe("2028-06-12");
  });

  it("rescinde o contrato e limita a cobrança ao mês da rescisão", () => {
    const student = Student.create(
      makeProps({ contractDurationMonths: 12, contractStartDate: "2026-12-13" })
    ).value!;
    const terminated = student.terminateContract("2027-02-15", "mudança");
    expect(terminated.isSuccess).toBe(true);
    expect(terminated.value!.contractStatus).toBe("rescindido");
    expect(terminated.value!.isMonthInContract(2, 2027)).toBe(true);
    expect(terminated.value!.isMonthInContract(3, 2027)).toBe(false);
  });

  it("editar início/duração recalcula o término", () => {
    const student = Student.create(
      makeProps({ contractDurationMonths: 6, contractStartDate: "2026-12-13" })
    ).value!;
    const updated = student.update({ contractDurationMonths: 12 });
    expect(updated.isSuccess).toBe(true);
    expect(updated.value!.contractEndDate).toBe("2027-12-12");
  });
});
