import {
  buildAccountExport,
  buildStudentExport,
  exportFileName,
} from "../../../application/privacy/exportData";
import { PRIVACY_POLICY_VERSION } from "../../../application/privacy/privacyPolicy";
import {
  GRADES,
  StudentProps,
} from "../../../types/entities";

const student: StudentProps = {
  id: "aluno-1",
  userId: "dono-1",
  classId: "turma-1",
  name: "João da Silva",
  birthDate: "2015-06-10",
  grade: GRADES[2],
  schoolName: "Escola Alegria",
  guardianName: "Maria Silva",
  phone: "(11) 99999-9999",
  guardianEmail: "maria@exemplo.com",
  guardianDataConsent: {
    granted: true,
    at: "2026-12-13T10:00:00.000Z",
    source: "cadastro",
    policyVersion: PRIVACY_POLICY_VERSION,
  },
  healthProfile: { allergies: ["Amendoim"], medications: [] },
  monthlyPaymentCents: 80000,
  paymentDay: 10,
  supportStartDate: "2024-01-01",
  createdAt: new Date("2026-01-05"),
  updatedAt: new Date("2026-01-05"),
};

describe("exportData (LGPD — portabilidade)", () => {
  it("exportação do aluno reúne cadastro, anotações e mensalidades", () => {
    const data = buildStudentExport({
      student,
      notes: [
        {
          id: "nota-1",
          studentId: "aluno-1",
          userId: "dono-1",
          content: "Progresso em leitura",
          createdAt: new Date("2026-12-01"),
        },
      ],
      payments: [
        {
          id: "pag-1",
          studentId: "aluno-1",
          userId: "dono-1",
          month: 12,
          year: 2026,
          dueDay: 10,
    dueDate: "2026-03-10",
          expectedValueCents: 80000,
          status: "paid",
          paidValueCents: 80000,
          paidAtDate: "2026-12-09",
          createdAt: new Date("2026-12-01"),
        },
      ],
      exportedAt: new Date("2026-12-13T12:00:00.000Z"),
    });

    expect(data.exportadoEm).toBe("2026-12-13T12:00:00.000Z");
    expect(data.versaoPoliticaPrivacidade).toBe(PRIVACY_POLICY_VERSION);
    expect(data.aluno.name).toBe("João da Silva");
    expect(data.aluno.healthProfile?.allergies).toEqual(["Amendoim"]);
    expect(data.aluno.guardianDataConsent?.granted).toBe(true);
    expect(data.anotacoes).toHaveLength(1);
    expect(data.mensalidades[0].status).toBe("paid");
    // Datas civis já são strings; instantes viram ISO no JSON final.
    expect(data.aluno.birthDate).toBe("2015-06-10");
    expect(() => JSON.stringify(data)).not.toThrow();
  });

  it("exportação da conta reúne perfil e todas as coleções do dono", () => {
    const data = buildAccountExport({
      profile: {
        id: "dono-1",
        name: "Professora Demo",
        email: "prof@exemplo.com",
        createdAt: new Date("2026-01-01"),
        updatedAt: new Date("2026-01-01"),
      },
      students: [student],
      classes: [
        {
          id: "turma-1",
          userId: "dono-1",
          name: "Turma da Manhã",
          time: "Seg/Qua 9h",
          isActive: true,
          createdAt: new Date("2026-01-01"),
          updatedAt: new Date("2026-01-01"),
        },
      ],
      transactions: [
        {
          id: "tx-1",
          userId: "dono-1",
          type: "income",
          status: "paid",
          valueCents: 80000,
          date: "2026-12-09",
          description: "Mensalidade João",
          createdAt: new Date("2026-12-09"),
          updatedAt: new Date("2026-12-09"),
        },
      ],
      notes: [],
      payments: [],
      exportedAt: new Date("2026-12-13T12:00:00.000Z"),
    });

    expect(data.perfil.email).toBe("prof@exemplo.com");
    expect(data.alunos).toHaveLength(1);
    expect(data.turmas[0].name).toBe("Turma da Manhã");
    expect(data.transacoes[0].valueCents).toBe(80000);
    expect(data.anotacoes).toEqual([]);
    expect(data.mensalidades).toEqual([]);
  });

  it("nome do arquivo leva prefixo limpo e a data", () => {
    expect(exportFileName("dados-João da Silva", new Date("2026-12-13"))).toBe(
      "dados-joao-da-silva-2026-12-13.json"
    );
    expect(exportFileName("meus-dados-gre", new Date("2026-12-13"))).toBe(
      "meus-dados-gre-2026-12-13.json"
    );
  });
});
