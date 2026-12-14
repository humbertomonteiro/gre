/**
 * @jest-environment jsdom
 *
 * Conversão de contrato legado (mensalidades) para parcelas do
 * semestre: com a escola no modo parcelas, a aba Contrato avisa
 * que o contrato ainda está no modo antigo e o botão de conversão
 * abre a edição já em parcelas (semestre do início, parcelas pela
 * tabela, término no fim das aulas). Depois de salvar, a aba
 * mostra as parcelas e o cronograma.
 */
import { useEffect, useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

if (typeof globalThis.structuredClone !== "function") {
  globalThis.structuredClone = (value: unknown) =>
    JSON.parse(JSON.stringify(value));
}
if (typeof globalThis.fetch !== "function") {
  globalThis.fetch = (() =>
    Promise.reject(new Error("fetch não disponível no teste"))) as typeof fetch;
}
import { Student } from "@/core/domain/entities";
import { StudentProps } from "@/core/types/entities";
import { ToastProvider } from "@/app/components/feedback/Toast";
import StudentDetailsCard from "@/app/components/StudentDetailsCard";
import {
  PricingSettings,
  defaultPricingSettings,
} from "@/core/application/pricing/pricing";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

// A conversão salva via use case: o mock emula a atualização
// aplicando os campos sobre o aluno legado.
const executeMock = jest.fn();
jest.mock("@/core/main/factories/student/makeUpdateStudentUseCase", () => ({
  makeUpdateStudentUseCase: () => ({ execute: executeMock }),
}));

jest.mock("@/core/main/factories/auth/makeAuthProvider", () => ({
  makeAuthProvider: () => ({}),
}));

jest.mock("@/core/infra/firebase/repositories/FirebaseNoteRepository", () => ({
  FirebaseNoteRepository: class {},
}));

jest.mock(
  "@/core/infra/firebase/repositories/FirebaseMonthlyPaymentRepository",
  () => ({
    FirebaseMonthlyPaymentRepository: class {},
  })
);

jest.mock("@/app/lib/downloadJson", () => ({
  downloadJson: jest.fn(),
}));

jest.mock("@/app/contexts/ClassesContext", () => ({
  useClasse: () => ({ classes: [] }),
}));

function parcelasSettings(): PricingSettings {
  const settings = defaultPricingSettings("dono-1", 2027);
  settings.billingMode = "parcelas-semestre";
  settings.semesters = settings.semesters.map((semester) =>
    semester.name === "1º semestre"
      ? { ...semester, startDate: "2027-01-18", endDate: "2027-07-16" }
      : { ...semester, startDate: "2027-08-01", endDate: "2027-12-15" }
  );
  return settings;
}

jest.mock("@/app/contexts/PricingSettingsContext", () => ({
  usePricingSettings: () => ({
    settings: parcelasSettings(),
    save: jest.fn(),
  }),
}));

// O pai troca o aluno após a atualização (como na tela real).
const studentSetter: { current: ((student: Student) => void) | null } = {
  current: null,
};
jest.mock("@/app/contexts/StudentsContext", () => ({
  useStudent: () => ({
    updateStudent: (student: Student) => studentSetter.current?.(student),
  }),
}));

jest.mock("@/app/contexts/NotesContext", () => ({
  useNotes: () => ({
    notes: [],
    isLoading: false,
    loadError: null,
    loadNotes: jest.fn(),
    addNote: jest.fn(),
    removeNote: jest.fn(),
  }),
}));

// O contexto real sempre entrega as configurações padrão (nunca
// null); o mock reflete isso para os painéis abrirem como em
// produção.
jest.mock("@/app/contexts/MonthlyPaymentContext", () => ({
  useMonthlyPayment: () => ({
    lateFeeConfig: { mode: "fixed", percentBps: 200, fixedCents: 2000 },
    cancellationFeeConfig: { mode: "tabela", fixedCents: 0, percentBps: 0 },
    reload: jest.fn(),
  }),
}));

jest.mock("@/app/contexts/usePaymentHistory", () => ({
  usePaymentHistory: () => ({
    history: [],
    isLoading: false,
    loadError: null,
    loadHistory: jest.fn(),
  }),
}));

const legacyProps: StudentProps = {
  id: "aluno-legado",
  userId: "dono-1",
  name: "Cauê Cavalcante Araujo",
  birthDate: "2020-05-01",
  classId: "turma-1",
  grade: "Infantil 4",
  schoolName: "Cbpa",
  guardianName: "Responsável",
  phone: "(85) 99999-0001",
  address: "Rua Exemplo, 123",
  cognitiveDifficulty: "Nenhuma",
  reportHistory: [],
  healthProfile: { allergies: [], medications: [] },
  supportStartDate: "2027-01-18",
  monthlyPaymentCents: 14000,
  paymentDay: 18,
  educationLevel: "Educação Infantil",
  contractDurationMonths: 7,
  contractStartDate: "2027-01-18",
  pricingPlan: {
    semesterName: "1º semestre",
    level: "Educação Infantil",
    months: 7,
    tableMonthlyCents: 14000,
    chargedMonthlyCents: 14000,
    fromTable: true,
    tiers: [
      { months: 1, monthlyCents: 20000 },
      { months: 2, monthlyCents: 19000 },
      { months: 3, monthlyCents: 18000 },
      { months: 4, monthlyCents: 17000 },
      { months: 5, monthlyCents: 16000 },
      { months: 6, monthlyCents: 15000 },
      { months: 7, monthlyCents: 14000 },
    ],
  },
  createdAt: new Date(),
  updatedAt: new Date(),
};

function Harness() {
  const [student, setStudent] = useState(() =>
    Student.create(legacyProps).value!
  );
  useEffect(() => {
    studentSetter.current = setStudent;
  }, []);
  return (
    <ToastProvider>
      <StudentDetailsCard student={student} isOpen onClose={jest.fn()} />
    </ToastProvider>
  );
}

describe("StudentDetailsCard — conversão para parcelas", () => {
  // O jsdom não implementa scrollIntoView: o mock registra as
  // chamadas para provar que abrir um painel rola até ele.
  const scrollIntoViewMock = jest.fn();

  beforeEach(() => {
    Element.prototype.scrollIntoView = scrollIntoViewMock;
    scrollIntoViewMock.mockClear();
    executeMock.mockReset();
    executeMock.mockImplementation(
      async (_id: string, updates: Partial<StudentProps>) => {
        const merged = Student.create({ ...legacyProps, ...updates });
        return merged.isSuccess
          ? { isSuccess: true, value: merged.value }
          : { isSuccess: false, error: merged.error };
      }
    );
  });

  it("avisa que o contrato está no modo mensalidades e oferece a conversão", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("tab", { name: /Contrato/ }));

    expect(
      screen.getByText("Este contrato ainda está no modo mensalidades")
    ).toBeTruthy();
    expect(screen.getAllByText(/17\/08\/2027/).length).toBeGreaterThan(0);
    expect(screen.getByText("Mensalidade do plano")).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: /Converter para parcelas do semestre/,
      })
    ).toBeTruthy();
  });

  it("converte: edição em parcelas, salva e a aba mostra 7 parcelas até 16/07/2027", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("tab", { name: /Contrato/ }));
    fireEvent.click(
      screen.getByRole("button", {
        name: /Converter para parcelas do semestre/,
      })
    );

    // Edição já em modo parcelas: semestre do início, 7 parcelas
    // e o valor da tabela aplicado.
    expect(
      screen.getAllByText("Converter para parcelas do semestre").length
    ).toBeGreaterThan(0);
    expect(
      screen.getByText(/o término passa a ser o fim/)
    ).toBeTruthy();
    const semesterSelect = screen.getByLabelText(
      "Semestre letivo"
    ) as HTMLSelectElement;
    expect(semesterSelect.value).toBe("1º semestre");
    const installmentsSelect = screen.getByLabelText(
      "Parcelas do contrato"
    ) as HTMLSelectElement;
    expect(installmentsSelect.value).toBe("7");
    const valueInput = screen.getByLabelText(
      "Valor da parcela (R$)"
    ) as HTMLInputElement;
    expect(valueInput.value).toContain("140");

    fireEvent.click(screen.getByRole("button", { name: /Salvar contrato/ }));

    await waitFor(() => {
      expect(
        screen.queryByText("Este contrato ainda está no modo mensalidades")
      ).toBeNull();
    });
    expect(executeMock).toHaveBeenCalledWith(
      "aluno-legado",
      expect.objectContaining({
        contractBillingMode: "parcelas-semestre",
        contractInstallments: 7,
        contractSemester: expect.objectContaining({
          name: "1º semestre",
          endDate: "2027-07-16",
        }),
      })
    );
    expect(screen.getByText("7 parcelas")).toBeTruthy();
    expect(
      screen.getByText(/16\/07\/2027 \(fim das aulas do semestre\)/)
    ).toBeTruthy();
    expect(screen.getByText("Valor da parcela do plano")).toBeTruthy();
    expect(screen.getByText("Cronograma de parcelas")).toBeTruthy();
    expect(screen.getAllByText(/Parcela 7 de 7/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/17\/08\/2027/)).toBeNull();
  });

  // Regressão (produção, 14/12/2026): o painel de conversão
  // abria abaixo da área visível do modal no celular, sem
  // rolagem nem foco — para o usuário, o toque "não fazia
  // nada". Abrir qualquer ação do contrato deve rolar o painel
  // para a tela e mover o foco para o título dele.
  function expectPanelScrolledAndFocused(title: string) {
    expect(scrollIntoViewMock).toHaveBeenCalledWith(
      expect.objectContaining({ block: "start" })
    );
    expect(document.activeElement?.textContent).toBe(title);
  }

  it("converter rola o painel para a tela e foca o título", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("tab", { name: /Contrato/ }));
    scrollIntoViewMock.mockClear();

    fireEvent.click(
      screen.getByRole("button", {
        name: /Converter para parcelas do semestre/,
      })
    );

    expectPanelScrolledAndFocused("Converter para parcelas do semestre");
    expect(screen.getByLabelText("Semestre letivo")).toBeTruthy();
  });

  it("editar rola o painel para a tela e foca o título", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("tab", { name: /Contrato/ }));
    scrollIntoViewMock.mockClear();

    fireEvent.click(screen.getByRole("button", { name: /Editar contrato/ }));

    expectPanelScrolledAndFocused("Editar contrato");
  });

  it("renovar rola o painel para a tela e foca o título", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("tab", { name: /Contrato/ }));
    scrollIntoViewMock.mockClear();

    fireEvent.click(screen.getByRole("button", { name: /^Renovar$/ }));

    expectPanelScrolledAndFocused("Renovar contrato");
  });

  it("rescindir rola o painel para a tela e foca o título", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("tab", { name: /Contrato/ }));
    scrollIntoViewMock.mockClear();

    fireEvent.click(screen.getByRole("button", { name: /^Rescindir$/ }));

    expectPanelScrolledAndFocused("Rescindir contrato");
  });

  it("respeita prefers-reduced-motion rolando sem animação", () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = jest.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    })) as typeof window.matchMedia;
    try {
      render(<Harness />);
      fireEvent.click(screen.getByRole("tab", { name: /Contrato/ }));
      scrollIntoViewMock.mockClear();

      fireEvent.click(
        screen.getByRole("button", {
          name: /Converter para parcelas do semestre/,
        })
      );

      expect(scrollIntoViewMock).toHaveBeenCalledWith(
        expect.objectContaining({ block: "start", behavior: "auto" })
      );
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
