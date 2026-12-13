/**
 * @jest-environment jsdom
 *
 * Regressão do modal de detalhes do aluno no mobile: a faixa de
 * abas colapsava (overflow-x-auto zera o tamanho mínimo automático
 * do item flex) e os rótulos ficavam escondidos atrás do conteúdo
 * rolável. jsdom não mede layout, então o teste trava a estrutura
 * que impede o colapso: cabeçalho/abas/rodapé com shrink-0 e área
 * rolável com min-h-0 — a medição visual fica no Playwright
 * (scripts/verificar-detalhes-mobile.mjs).
 */
import { fireEvent, render, screen } from "@testing-library/react";

// jsdom não traz structuredClone (usado por Student.toDTO).
if (typeof globalThis.structuredClone !== "function") {
  globalThis.structuredClone = (value: unknown) =>
    JSON.parse(JSON.stringify(value));
}
// jsdom também não traz fetch (exigido na importação do Firebase Auth
// via cadeia de imports do StudentDetailsCard).
if (typeof globalThis.fetch !== "function") {
  globalThis.fetch = (() =>
    Promise.reject(new Error("fetch não disponível no teste"))) as typeof fetch;
}
import { Student } from "@/core/domain/entities";
import { StudentProps } from "@/core/types/entities";
import { ToastProvider } from "@/app/components/feedback/Toast";
import StudentDetailsCard from "@/app/components/StudentDetailsCard";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock("@/core/main/factories/student/makeUpdateStudentUseCase", () => ({
  makeUpdateStudentUseCase: () => ({ execute: jest.fn() }),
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

jest.mock("@/app/contexts/PricingSettingsContext", () => ({
  usePricingSettings: () => ({
    settings: {
      userId: "dono-1",
      semesters: [],
      onTimeDiscountCents: 2000,
      contractClauses: [],
    },
    save: jest.fn(),
  }),
}));

jest.mock("@/app/contexts/StudentsContext", () => ({
  useStudent: () => ({ updateStudent: jest.fn() }),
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

jest.mock("@/app/contexts/MonthlyPaymentContext", () => ({
  useMonthlyPayment: () => ({ lateFeeConfig: null }),
}));

jest.mock("@/app/contexts/usePaymentHistory", () => ({
  usePaymentHistory: () => ({
    history: [],
    isLoading: false,
    loadError: null,
    loadHistory: jest.fn(),
  }),
}));

const props: StudentProps = {
  id: "aluno-1",
  userId: "dono-1",
  name: "Maria Silva",
  birthDate: "2015-03-10",
  classId: "turma-1",
  grade: "Quinto Ano",
  schoolName: "Escola Demo",
  guardianName: "Ana Silva",
  phone: "(85) 99999-0001",
  address: "Rua Exemplo, 123",
  cognitiveDifficulty: "Nenhuma",
  reportHistory: [],
  healthProfile: { allergies: [], medications: [] },
  supportStartDate: "2026-01-05",
  monthlyPaymentCents: 30000,
  paymentDay: 10,
  createdAt: new Date(),
  updatedAt: new Date(),
};

function renderCard() {
  const student = Student.create(props).value!;
  return render(
    <ToastProvider>
      <StudentDetailsCard student={student} isOpen onClose={jest.fn()} />
    </ToastProvider>
  );
}

describe("StudentDetailsCard — abas no mobile", () => {
  it("faixa de abas não pode colapsar: shrink-0 na tablist e min-h-0 na área rolável", () => {
    renderCard();
    const tablist = screen.getByRole("tablist");
    expect(tablist.className).toContain("shrink-0");
    expect(tablist.className).toContain("overflow-x-auto");

    const panel = screen.getByRole("tabpanel");
    const scroller = panel.closest(".overflow-y-auto");
    expect(scroller?.className).toContain("min-h-0");
    expect(scroller?.className).toContain("flex-1");
  });

  it("cabeçalho e rodapé também são shrink-0", () => {
    renderCard();
    const dialog = screen.getByRole("dialog");
    const header = dialog.querySelector(".border-b");
    expect(header?.className).toContain("shrink-0");
    const footer = screen.getByText("Fechar").closest(".border-t");
    expect(footer?.className).toContain("shrink-0");
  });

  it("abas trocam por clique e pelas setas do teclado", () => {
    renderCard();
    const anotacoes = screen.getByRole("tab", { name: /Anotações/ });
    fireEvent.click(anotacoes);
    expect(anotacoes.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tabpanel").id).toBe("student-panel-anotacoes");

    fireEvent.keyDown(anotacoes, { key: "ArrowRight" });
    const pagamentos = screen.getByRole("tab", { name: /Pagamentos/ });
    expect(pagamentos.getAttribute("aria-selected")).toBe("true");

    fireEvent.keyDown(pagamentos, { key: "ArrowLeft" });
    expect(anotacoes.getAttribute("aria-selected")).toBe("true");
  });

  it("todas as abas têm alvo de toque de pelo menos 44px (min-h-11)", () => {
    renderCard();
    for (const tab of screen.getAllByRole("tab")) {
      expect(tab.className).toContain("min-h-11");
    }
  });
});
