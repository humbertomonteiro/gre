/**
 * @jest-environment jsdom
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ContractSignaturePage from "../contrato/assinar/[token]/page";

jest.mock("next/navigation", () => ({
  useParams: () => ({ token: "token-de-teste-com-mais-de-32-caracteres" }),
}));

const publicContract = {
  studentName: "João Silva",
  guardianName: "Maria Silva",
  roleLabel: "Mãe",
  schoolName: "Reforço Formando Futuros",
  version: 1,
  contractHash: "abcdef1234567890",
  snapshot: {
    id: "contrato",
    title: "Contrato de Prestação de Serviços Educacionais",
    subtitle: "Reforço Formando Futuros",
    studentName: "João Silva",
    sections: [
      {
        heading: "1. Das partes",
        paragraphs: ["Texto do contrato para leitura completa."],
      },
    ],
    placeAndDate: "Fortaleza, 29 de dezembro de 2026.",
    signatures: [],
  },
  summary: {
    amountCents: 14000,
    amountLabel: "R$ 140,00",
    paymentDay: 10,
    durationLabel: "6 meses",
    startDate: "2027-01-18",
    endDate: "2027-07-18",
    cancellationRule: "Recálculo pela tabela, aviso de 15 dias.",
  },
  status: "visualizado",
  signedAt: null,
  signerName: null,
  disagreeWhatsAppUrl: "https://wa.me/5585999990000?text=oi",
};

describe("página pública de assinatura", () => {
  beforeEach(() => {
    jest.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    jest.spyOn(window, "scrollTo").mockImplementation(() => {});
    const context = {
      scale: jest.fn(),
      beginPath: jest.fn(),
      moveTo: jest.fn(),
      lineTo: jest.fn(),
      stroke: jest.fn(),
      save: jest.fn(),
      restore: jest.fn(),
      setTransform: jest.fn(),
      clearRect: jest.fn(),
      lineCap: "",
      lineJoin: "",
      lineWidth: 1,
      strokeStyle: "",
    };
    jest
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(context as never);
    jest
      .spyOn(HTMLCanvasElement.prototype, "toDataURL")
      .mockReturnValue("data:image/png;base64,assinatura");
    Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
      configurable: true,
      value: jest.fn(),
    });
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => publicContract,
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          signedAtLabel: "29/12/2026, 12:00",
          signerName: "Maria Silva",
          summary: publicContract.summary,
          copyLink: "/api/contract-signatures/copy/token",
          copyDeliveryMode: "manual_whatsapp",
          copyDeliveryState: "preparado",
        }),
      }) as never;
  });

  afterEach(() => jest.restoreAllMocks());

  it("só libera depois de rolar até o fim e exige aceite, nome e desenho", async () => {
    render(<ContractSignaturePage />);
    expect(await screen.findByText("Contrato de João Silva")).toBeTruthy();

    const checkbox = screen.getByLabelText("Li e concordo com o contrato");
    const signButton = screen.getByRole("button", { name: "Assinar e aceitar" });
    expect((checkbox as HTMLInputElement).disabled).toBe(true);
    expect((signButton as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("link", { name: /Não concordo/ })).toBeTruthy();

    const scroller = screen.getByTestId("contract-scroll");
    Object.defineProperties(scroller, {
      scrollHeight: { configurable: true, value: 1000 },
      clientHeight: { configurable: true, value: 400 },
      scrollTop: { configurable: true, value: 600, writable: true },
    });
    fireEvent.scroll(scroller);

    await waitFor(() =>
      expect((checkbox as HTMLInputElement).disabled).toBe(false)
    );
    fireEvent.click(checkbox);
    expect((signButton as HTMLButtonElement).disabled).toBe(true);

    const canvas = screen.getByTestId("signature-canvas");
    jest.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
      left: 0,
      top: 0,
      width: 350,
      height: 180,
      right: 350,
      bottom: 180,
      x: 0,
      y: 0,
      toJSON: () => {},
    } as DOMRect);
    const pointer = (type: string, x: number, y: number) => {
      const event = new window.MouseEvent(type, {
        bubbles: true,
        clientX: x,
        clientY: y,
      });
      Object.defineProperty(event, "pointerId", { value: 1 });
      fireEvent(canvas, event);
    };
    pointer("pointerdown", 20, 90);
    pointer("pointermove", 180, 70);
    pointer("pointerup", 180, 70);

    await waitFor(() =>
      expect((signButton as HTMLButtonElement).disabled).toBe(false)
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Limpar e assinar de novo/ })
    );
    expect((signButton as HTMLButtonElement).disabled).toBe(true);

    pointer("pointerdown", 20, 90);
    pointer("pointermove", 220, 80);
    pointer("pointerup", 220, 80);
    await waitFor(() =>
      expect((signButton as HTMLButtonElement).disabled).toBe(false)
    );
    fireEvent.click(signButton);

    expect(await screen.findByText("Contrato assinado")).toBeTruthy();
    expect(screen.getByText(/Valor: R\$ 140,00/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Baixar cópia em PDF/ })).toBeTruthy();
  });
});
