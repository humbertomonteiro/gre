import {
  buildWhatsAppLink,
  guardianGreetingMessage,
  overdueWhatsAppMessage,
} from "../../../application/whatsapp/whatsappLink";
import { formatCents } from "../../../application/money/money";

describe("Contato rápido por WhatsApp (wa.me)", () => {
  it("normaliza o número e codifica a mensagem", () => {
    const link = buildWhatsAppLink("(11) 99999-9999", "Olá, tudo bem?");
    expect(link).not.toBeNull();
    expect(link!.phone).toBe("5511999999999");
    expect(link!.href).toBe(
      "https://wa.me/5511999999999?text=Ol%C3%A1%2C%20tudo%20bem%3F"
    );
  });

  it("retorna null sem telefone válido (botão desabilitado)", () => {
    expect(buildWhatsAppLink("", "oi")).toBeNull();
    expect(buildWhatsAppLink(null, "oi")).toBeNull();
    expect(buildWhatsAppLink("123", "oi")).toBeNull();
    expect(buildWhatsAppLink(undefined, "oi")).toBeNull();
  });

  it("mensagem de saudação usa o primeiro nome do responsável e o aluno", () => {
    const message = guardianGreetingMessage({
      guardianName: "Maria Silva",
      studentName: "João Silva",
    });
    expect(message).toContain("Olá, Maria!");
    expect(message).toContain("João Silva");
  });

  it("mensagem de atraso inclui competência e valor em aberto", () => {
    const message = overdueWhatsAppMessage({
      guardianName: "Maria Silva",
      studentName: "João Silva",
      month: 12,
      year: 2026,
      amountDueCents: 22000,
    });
    expect(message).toContain("dezembro de 2026");
    expect(message).toContain(formatCents(22000));
    expect(message).toContain("desconsidere");
  });
});
