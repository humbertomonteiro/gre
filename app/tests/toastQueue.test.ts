import {
  createToast,
  dismissToast,
  enqueueToast,
  MAX_TOASTS,
  TOAST_DURATION_MS,
} from "@/app/lib/toastQueue";

describe("toastQueue", () => {
  it("cria toasts com ids crescentes", () => {
    const a = createToast("success", "Salvo.");
    const b = createToast("error", "Falhou.");
    expect(b.id).toBeGreaterThan(a.id);
    expect(a).toMatchObject({ type: "success", message: "Salvo." });
  });

  it("adiciona ao fim da fila", () => {
    const a = createToast("info", "Um");
    const b = createToast("info", "Dois");
    expect(enqueueToast([a], b)).toEqual([a, b]);
  });

  it("não duplica mensagens idênticas consecutivas", () => {
    const a = createToast("success", "Pagamento registrado.");
    const dup = createToast("success", "Pagamento registrado.");
    expect(enqueueToast([a], dup)).toEqual([a]);
  });

  it("permite a mesma mensagem se o tipo for diferente", () => {
    const a = createToast("info", "Aviso");
    const b = createToast("error", "Aviso");
    expect(enqueueToast([a], b)).toHaveLength(2);
  });

  it(`limita a fila a ${MAX_TOASTS} toasts, removendo os mais antigos`, () => {
    let queue = [] as ReturnType<typeof createToast>[];
    for (let i = 1; i <= MAX_TOASTS + 2; i++) {
      queue = enqueueToast(queue, createToast("info", `Mensagem ${i}`));
    }
    expect(queue).toHaveLength(MAX_TOASTS);
    expect(queue[0].message).toBe("Mensagem 3");
    expect(queue[queue.length - 1].message).toBe(`Mensagem ${MAX_TOASTS + 2}`);
  });

  it("remove um toast pelo id", () => {
    const a = createToast("success", "A");
    const b = createToast("success", "B");
    expect(dismissToast([a, b], a.id)).toEqual([b]);
    expect(dismissToast([a, b], 999999)).toEqual([a, b]);
  });

  it("erros ficam mais tempo na tela que sucessos", () => {
    expect(TOAST_DURATION_MS.error).toBeGreaterThan(TOAST_DURATION_MS.success);
    expect(TOAST_DURATION_MS.success).toBe(5000);
    expect(TOAST_DURATION_MS.error).toBe(8000);
  });
});
