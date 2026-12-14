import {
  contractInfoOf,
  contractPeriods,
  installmentInfoFor,
  isMonthInContract,
  renewContractFields,
} from "../../../application/contract/contract";
import {
  PricingSettings,
  buildPricingPlan,
  calculateTerminationSettlement,
  defaultPricingSettings,
  installmentsRemaining,
  suggestInstallmentCents,
} from "../../../application/pricing/pricing";
import { Student } from "../../entities";
import { GRADES } from "../../../types/entities";

/**
 * Cobrança por parcelas do semestre letivo: o contrato vale do
 * primeiro dia de aula (ou da entrada) até o fim das aulas do
 * semestre — 7 parcelas iguais jan–jul com julho cheio, nunca
 * escorregando para agosto. Vencimentos: entrante paga a primeira
 * no primeiro dia de aula; antigo paga no dia de vencimento.
 */

const SEMESTER_1 = {
  name: "1º semestre",
  startDate: "2026-01-18",
  endDate: "2026-07-15",
  note: "Julho: aulas até 15/07; após essa data, colônia de férias.",
};

const SEMESTER_2 = {
  name: "2º semestre",
  startDate: "2026-08-01",
  endDate: "2026-12-15",
  note: "",
};

/** Configuração padrão com o calendário letivo fixado em 2026. */
function settings2026() {
  const settings = defaultPricingSettings("dono-1");
  settings.semesters = settings.semesters.map((semester) =>
    semester.name === "1º semestre"
      ? { ...semester, startDate: "2026-01-18", endDate: "2026-07-15" }
      : { ...semester, startDate: "2026-08-01", endDate: "2026-12-15" }
  );
  return settings;
}

function parcelasFields(overrides: Record<string, unknown> = {}) {
  return {
    contractBillingMode: "parcelas-semestre" as const,
    contractSemester: SEMESTER_1,
    contractStartDate: "2026-01-18",
    contractInstallments: 7,
    contractEntryKind: "entrante" as const,
    ...overrides,
  };
}

function makeParcelasStudent(overrides: Record<string, unknown> = {}) {
  const result = Student.create({
    id: "s1",
    userId: "user-1",
    classId: "class-1",
    name: "Aluno Parcelas",
    birthDate: "2015-01-01",
    grade: GRADES[0],
    schoolName: "Escola",
    guardianName: "Responsável",
    phone: "11999999999",
    supportStartDate: "2026-01-18",
    monthlyPaymentCents: 14000,
    paymentDay: 18,
    ...parcelasFields(),
    ...overrides,
  });
  if (!result.isSuccess) throw result.error;
  return result.value!;
}

describe("contrato por parcelas do semestre", () => {
  it("7 parcelas 18/01–15/07: término em 15/07, sem escorregar para agosto", () => {
    const info = contractInfoOf(parcelasFields(), "2026-01-18", "2026-02-01");
    expect(info.billingMode).toBe("parcelas-semestre");
    expect(info.endDate).toBe("2026-07-15");
    expect(info.installments).toBe(7);
    expect(info.periods).toHaveLength(1);
    expect(info.periods[0]).toMatchObject({
      startDate: "2026-01-18",
      endDate: "2026-07-15",
      installments: 7,
    });
  });

  it("gera 7 cobranças jan–jul (julho cheio) e nenhuma em agosto", () => {
    const fields = parcelasFields();
    for (let month = 1; month <= 7; month++) {
      expect(isMonthInContract(fields, "2026-01-18", month, 2026)).toBe(true);
      expect(installmentInfoFor(fields, "2026-01-18", month, 2026)).toMatchObject(
        { index: month, total: 7 }
      );
    }
    expect(isMonthInContract(fields, "2026-01-18", 8, 2026)).toBe(false);
    expect(installmentInfoFor(fields, "2026-01-18", 8, 2026)).toBeNull();
  });

  it("entrante vence a primeira parcela no primeiro dia de aula e as demais no dia 18", () => {
    const student = makeParcelasStudent();
    expect(student.dueDateInMonth(1, 2026)).toBe("2026-01-18");
    expect(student.dueDateInMonth(2, 2026)).toBe("2026-02-18");
    expect(student.dueDateInMonth(7, 2026)).toBe("2026-07-18");
    expect(student.dueDateInMonth(8, 2026)).toBeNull();
  });

  it("antigo com vencimento dia 10 vence 18/01 na primeira e dia 10 nas demais", () => {
    const student = makeParcelasStudent({
      paymentDay: 10,
      contractEntryKind: "antigo",
    });
    expect(student.dueDateInMonth(1, 2026)).toBe("2026-01-18");
    expect(student.dueDateInMonth(2, 2026)).toBe("2026-02-10");
    expect(student.dueDateInMonth(7, 2026)).toBe("2026-07-10");
  });

  it("antigo com vencimento depois do início vence no próprio dia já na primeira", () => {
    const student = makeParcelasStudent({
      paymentDay: 25,
      contractEntryKind: "antigo",
    });
    expect(student.dueDateInMonth(1, 2026)).toBe("2026-01-25");
  });

  it("entrada em março gera 5 parcelas com preço da faixa de 5", () => {
    const settings = settings2026();
    const semester = settings.semesters.find((s) => s.name === "1º semestre")!;
    expect(installmentsRemaining(semester, "2026-03-05")).toBe(5);
    const suggestion = suggestInstallmentCents(
      settings,
      "2026-03-05",
      "Educação Infantil",
      5
    );
    expect(suggestion?.monthlyCents).toBe(16000);

    const fields = parcelasFields({
      contractStartDate: "2026-03-05",
      contractInstallments: 5,
    });
    expect(installmentInfoFor(fields, "2026-03-05", 3, 2026)).toMatchObject({
      index: 1,
      total: 5,
    });
    expect(installmentInfoFor(fields, "2026-03-05", 7, 2026)).toMatchObject({
      index: 5,
      total: 5,
    });
    expect(isMonthInContract(fields, "2026-03-05", 2, 2026)).toBe(false);
  });

  it("renovação matricula no semestre seguinte como aluno antigo", () => {
    const renewed = renewContractFields(
      parcelasFields(),
      "2026-01-18",
      5,
      "2026-07-01",
      { semester: SEMESTER_2 }
    );
    expect(renewed.contractEndDate).toBe("2026-12-15");
    const periods = contractPeriods(renewed, "2026-01-18");
    expect(periods).toHaveLength(2);
    expect(periods[1]).toMatchObject({
      startDate: "2026-08-01",
      endDate: "2026-12-15",
      installments: 5,
      entryKind: "antigo",
    });
    expect(installmentInfoFor(renewed, "2026-01-18", 8, 2026)).toMatchObject({
      index: 1,
      total: 5,
    });
  });

  it("renovar contrato de mensalidades com semestre converte para parcelas", () => {
    const renewed = renewContractFields(
      { contractDurationMonths: 6, contractStartDate: "2026-01-10" },
      "2026-01-10",
      7,
      "2026-01-05",
      { semester: SEMESTER_1, entryKind: "entrante" }
    );
    expect(renewed.contractBillingMode).toBe("parcelas-semestre");
    expect(renewed.contractEndDate).toBe("2026-07-15");
    const periods = contractPeriods(renewed, "2026-01-10");
    expect(periods).toHaveLength(1);
    expect(periods[0].installments).toBe(7);
    // Recalcular a partir dos campos gravados reproduz o término.
    expect(
      contractInfoOf(renewed, "2026-01-10", "2026-02-01").endDate
    ).toBe("2026-07-15");
  });

  it("rescisão com 3 parcelas usadas acerta pela tabela: (180−140)×3 = R$ 120", () => {
    const settings = settings2026();
    const suggestion = suggestInstallmentCents(
      settings,
      "2026-01-18",
      "Educação Infantil",
      7
    )!;
    const plan = buildPricingPlan(suggestion, 14000);
    const settlement = calculateTerminationSettlement({
      plan,
      contractStartDate: "2026-01-18",
      contractEndDate: "2026-07-15",
      terminatedAt: "2026-03-20",
      chargedMonthlyCents: 14000,
    });
    expect(settlement).toMatchObject({
      usedMonths: 3,
      usedMonthlyCents: 18000,
      monthlyDifferenceCents: 4000,
      amountCents: 12000,
    });
  });

  it("calendário segue a configuração: editar o fim das aulas de 15/07 para 16/07 reflete no contrato", () => {
    const settings = settings2026();
    settings.billingMode = "parcelas-semestre";
    const fields = parcelasFields();

    const before = contractInfoOf(fields, "2026-01-18", "2026-02-01", settings);
    expect(before.endDate).toBe("2026-07-15");
    expect(before.semesterSource).toBe("config");

    // A escola edita o fim das aulas na configuração — nenhum
    // aluno é editado.
    const edited: PricingSettings = {
      ...settings,
      semesters: settings.semesters.map((semester) =>
        semester.name === "1º semestre"
          ? { ...semester, endDate: "2026-07-16" }
          : semester
      ),
    };
    const after = contractInfoOf(fields, "2026-01-18", "2026-02-01", edited);
    expect(after.endDate).toBe("2026-07-16");
    expect(after.semester?.endDate).toBe("2026-07-16");
    expect(after.installments).toBe(7);
    expect(after.semesterSource).toBe("config");
    expect(after.periods[0]).toMatchObject({
      endDate: "2026-07-16",
      installments: 7,
      semesterSource: "config",
    });
    expect(isMonthInContract(fields, "2026-01-18", 7, 2026, edited)).toBe(true);
    expect(isMonthInContract(fields, "2026-01-18", 8, 2026, edited)).toBe(false);
    expect(
      installmentInfoFor(fields, "2026-01-18", 7, 2026, edited)
    ).toMatchObject({ index: 7, total: 7 });
  });

  it("semestre removido da configuração: vale o snapshot gravado, com origem missing", () => {
    const settings = settings2026();
    settings.billingMode = "parcelas-semestre";
    const withoutSemester: PricingSettings = {
      ...settings,
      semesters: settings.semesters.filter(
        (semester) => semester.name !== "1º semestre"
      ),
    };
    const info = contractInfoOf(
      parcelasFields(),
      "2026-01-18",
      "2026-02-01",
      withoutSemester
    );
    expect(info.endDate).toBe("2026-07-15");
    expect(info.semesterSource).toBe("missing");
    expect(info.installments).toBe(7);
    expect(isMonthInContract(parcelasFields(), "2026-01-18", 7, 2026, withoutSemester)).toBe(true);
  });

  it("leitura sem configuração usa o snapshot (origem snapshot)", () => {
    const info = contractInfoOf(parcelasFields(), "2026-01-18", "2026-02-01");
    expect(info.endDate).toBe("2026-07-15");
    expect(info.semesterSource).toBe("snapshot");
  });

  it("conversão do contrato legado de 2027: término 17/08 vira 16/07 com 7 parcelas", () => {
    // Cenário do relato: pré-matrícula criada no modo mensalidades
    // (início 18/01/2027, 7 meses → término 17/08/2027) e a escola
    // já no modo parcelas com aulas até 16/07/2027.
    const settings = defaultPricingSettings("dono-1", 2027);
    settings.billingMode = "parcelas-semestre";
    settings.semesters = settings.semesters.map((semester) =>
      semester.name === "1º semestre"
        ? { ...semester, startDate: "2027-01-18", endDate: "2027-07-16" }
        : { ...semester, startDate: "2027-08-01", endDate: "2027-12-15" }
    );
    const suggestion = suggestInstallmentCents(
      settings,
      "2027-01-18",
      "Educação Infantil",
      7
    )!;
    const legacy = Student.create({
      id: "s-legado",
      userId: "user-1",
      classId: "class-1",
      name: "Aluno Legado",
      birthDate: "2020-05-01",
      grade: GRADES[0],
      schoolName: "Escola",
      guardianName: "Responsável",
      phone: "11999999999",
      supportStartDate: "2027-01-18",
      monthlyPaymentCents: 14000,
      paymentDay: 18,
      educationLevel: "Educação Infantil",
      contractDurationMonths: 7,
      contractStartDate: "2027-01-18",
      pricingPlan: buildPricingPlan(suggestion, 14000),
    });
    if (!legacy.isSuccess) throw legacy.error;
    const before = legacy.value!.contractInfo("2026-12-14", settings);
    expect(before.billingMode).toBe("mensalidades");
    expect(before.endDate).toBe("2027-08-17");

    // Payload da conversão guiada (o mesmo da tela de edição).
    const semester = settings.semesters[0];
    const converted = legacy.value!.update({
      contractBillingMode: "parcelas-semestre",
      contractSemester: {
        name: semester.name,
        startDate: semester.startDate,
        endDate: semester.endDate,
        note: semester.note,
      },
      contractInstallments: 7,
      contractEntryKind: "entrante",
      contractDurationMonths: 7,
      contractStartDate: "2027-01-18",
      pricingPlan: buildPricingPlan(suggestion, 14000),
    });
    if (!converted.isSuccess) throw converted.error;
    const student = converted.value!;
    const info = student.contractInfo("2026-12-14", settings);
    expect(info.billingMode).toBe("parcelas-semestre");
    expect(info.endDate).toBe("2027-07-16");
    expect(info.installments).toBe(7);
    expect(info.semesterSource).toBe("config");
    expect(student.isMonthInContract(7, 2027, settings)).toBe(true);
    expect(student.isMonthInContract(8, 2027, settings)).toBe(false);
    expect(student.installmentInfo(7, 2027, settings)).toMatchObject({
      index: 7,
      total: 7,
    });
    expect(student.dueDateInMonth(1, 2027, settings)).toBe("2027-01-18");
    expect(student.dueDateInMonth(7, 2027, settings)).toBe("2027-07-18");
    expect(student.dueDateInMonth(8, 2027, settings)).toBeNull();
  });

  it("modo mensalidades segue intacto (sem parcelas nem semestre)", () => {
    const info = contractInfoOf(
      { contractDurationMonths: 7, contractStartDate: "2026-01-18" },
      "2026-01-18",
      "2026-02-01"
    );
    expect(info.billingMode).toBe("mensalidades");
    expect(info.periods).toEqual([]);
    expect(info.installments).toBeNull();
    // Comportamento antigo: 7 meses a partir de 18/01 terminam em agosto.
    expect(info.endDate).toBe("2026-08-17");
  });
});
