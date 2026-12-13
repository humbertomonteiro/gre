/**
 * @jest-environment jsdom
 */
import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ToastProvider, useToast } from "@/app/components/feedback/Toast";
import FormField from "@/app/components/ui/FormField";
import Modal from "@/app/components/ui/Modal";
import SubmitButton from "@/app/components/ui/SubmitButton";
import ErrorState from "@/app/components/feedback/ErrorState";
import EmptyState from "@/app/components/feedback/EmptyState";
import { Users } from "lucide-react";

describe("Toast", () => {
  function Harness() {
    const toast = useToast();
    return (
      <div>
        <button onClick={() => toast.success("Aluno cadastrado.")}>
          sucesso
        </button>
        <button onClick={() => toast.error("Não foi possível salvar.")}>
          erro
        </button>
      </div>
    );
  }

  it("sucesso usa role=status e erro usa role=alert", () => {
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>
    );
    fireEvent.click(screen.getByText("sucesso"));
    expect(screen.getByRole("status").textContent).toContain(
      "Aluno cadastrado."
    );

    fireEvent.click(screen.getByText("erro"));
    expect(screen.getByRole("alert").textContent).toContain(
      "Não foi possível salvar."
    );
  });

  it("botão de fechar remove o aviso", () => {
    render(
      <ToastProvider>
        <Harness />
      </ToastProvider>
    );
    fireEvent.click(screen.getByText("sucesso"));
    fireEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("some sozinho após a duração", () => {
    jest.useFakeTimers();
    try {
      render(
        <ToastProvider>
          <Harness />
        </ToastProvider>
      );
      fireEvent.click(screen.getByText("sucesso"));
      expect(screen.getByRole("status")).toBeTruthy();
      act(() => {
        jest.advanceTimersByTime(5000);
      });
      expect(screen.queryByRole("status")).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("FormField", () => {
  it("associa label ao campo e injeta id", () => {
    render(
      <FormField name="email" label="E-mail">
        <input type="email" />
      </FormField>
    );
    const input = screen.getByLabelText("E-mail");
    expect(input.id).toBe("field-email");
  });

  it("liga o erro com aria-invalid e aria-describedby", () => {
    render(
      <FormField name="email" label="E-mail" error="E-mail inválido.">
        <input type="email" />
      </FormField>
    );
    const input = screen.getByLabelText("E-mail");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe("field-email-error");
    const error = screen.getByRole("alert");
    expect(error.id).toBe("field-email-error");
    expect(error.textContent).toBe("E-mail inválido.");
  });

  it("referencia dica e erro ao mesmo tempo", () => {
    render(
      <FormField
        name="password"
        label="Senha"
        hint="Pelo menos 6 caracteres."
        error="Senha muito curta."
      >
        <input type="password" />
      </FormField>
    );
    const input = screen.getByLabelText("Senha");
    expect(input.getAttribute("aria-describedby")).toBe(
      "field-password-error field-password-hint"
    );
    expect(document.getElementById("field-password-hint")?.textContent).toBe(
      "Pelo menos 6 caracteres."
    );
  });

  it("injeta os atributos no controle dentro de uma div com ícone", () => {
    render(
      <FormField name="paidValue" label="Valor pago" error="Informe um valor.">
        <div className="relative">
          <span aria-hidden="true">R$</span>
          <input type="number" />
        </div>
      </FormField>
    );
    const input = screen.getByLabelText("Valor pago");
    expect(input.id).toBe("field-paidValue");
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("marca campos obrigatórios com aria-required", () => {
    render(
      <FormField name="name" label="Nome" required>
        <input type="text" />
      </FormField>
    );
    expect(screen.getByLabelText(/Nome/).getAttribute("aria-required")).toBe(
      "true"
    );
  });
});

describe("Modal", () => {
  function Harness({ onClose }: { onClose: () => void }) {
    const [open, setOpen] = useState(false);
    return (
      <div>
        <button onClick={() => setOpen(true)}>abrir</button>
        {open && (
          <Modal
            titleId="modal-title"
            onClose={() => {
              setOpen(false);
              onClose();
            }}
          >
            <h2 id="modal-title">Confirmar exclusão</h2>
            <button data-autofocus onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button>Excluir</button>
          </Modal>
        )}
      </div>
    );
  }

  it("expõe role=dialog, aria-modal e o título", () => {
    render(<Harness onClose={jest.fn()} />);
    fireEvent.click(screen.getByText("abrir"));
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe("modal-title");
  });

  it("foco inicial vai para [data-autofocus]", () => {
    render(<Harness onClose={jest.fn()} />);
    fireEvent.click(screen.getByText("abrir"));
    expect(document.activeElement?.textContent).toBe("Cancelar");
  });

  it("Esc fecha e o foco volta para quem abriu", () => {
    const onClose = jest.fn();
    render(<Harness onClose={onClose} />);
    const opener = screen.getByText("abrir");
    opener.focus();
    fireEvent.click(opener);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("Tab no último elemento não sai do diálogo", () => {
    render(<Harness onClose={jest.fn()} />);
    fireEvent.click(screen.getByText("abrir"));
    const last = screen.getByText("Excluir");
    last.focus();
    const notPrevented = fireEvent.keyDown(document, { key: "Tab" });
    // O trap chama preventDefault e mantém o foco dentro do diálogo.
    expect(notPrevented).toBe(false);
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(
      true
    );
  });
});

describe("SubmitButton", () => {
  it("em envio: desabilitado, aria-busy e rótulo de carregamento", () => {
    render(
      <SubmitButton type="submit" loading loadingLabel="Salvando...">
        Salvar
      </SubmitButton>
    );
    const button = screen.getByRole("button", { name: /Salvando/ });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.getAttribute("aria-busy")).toBe("true");
  });

  it("fora do envio: habilitado com o rótulo normal", () => {
    render(<SubmitButton type="submit">Salvar</SubmitButton>);
    const button = screen.getByRole("button", { name: "Salvar" });
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("ErrorState e EmptyState", () => {
  it("ErrorState anuncia com role=alert e tenta de novo", () => {
    const onRetry = jest.fn();
    render(<ErrorState message="Falha ao carregar." onRetry={onRetry} />);
    expect(screen.getByRole("alert").textContent).toContain(
      "Falha ao carregar."
    );
    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/ }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("EmptyState mostra título, descrição e ação", () => {
    render(
      <EmptyState
        icon={Users}
        title="Nenhum aluno ainda"
        description="Cadastre o primeiro aluno."
        action={{ label: "Cadastrar aluno", href: "/dashboard/student/new-student" }}
      />
    );
    expect(screen.getByText("Nenhum aluno ainda")).toBeTruthy();
    expect(screen.getByText("Cadastre o primeiro aluno.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Cadastrar aluno" });
    expect(link.getAttribute("href")).toBe("/dashboard/student/new-student");
  });
});
