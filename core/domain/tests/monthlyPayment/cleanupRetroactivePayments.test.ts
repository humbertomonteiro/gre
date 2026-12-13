/**
 * Testes do planejador puro do script de limpeza de mensalidades
 * retroativas (scripts/cleanup-retroactive-payments.mjs), via
 * processo Node filho (o script é ESM e o Jest roda em CommonJS).
 */
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

interface CleanupPlan {
  action: "delete" | "fix-due-date" | "keep";
  update: Record<string, unknown>;
  clearFields: string[];
  reasons: string[];
}

function runPlanner(
  cases: Record<string, { payment: unknown; student: unknown; today: string }>
): Record<string, CleanupPlan> {
  const scriptPath = resolve(
    __dirname,
    "../../../../scripts/cleanup-retroactive-payments.mjs"
  );
  const runner = `
    import { planRetroactiveCleanup } from ${JSON.stringify("file://" + scriptPath)};
    const cases = JSON.parse(process.env.PLANNER_CASES);
    const out = {};
    for (const [name, c] of Object.entries(cases)) {
      out[name] = planRetroactiveCleanup(c.payment, c.student, c.today);
    }
    console.log(JSON.stringify(out));
  `;
  const stdout = execFileSync("node", ["--input-type=module", "-e", runner], {
    env: { ...process.env, PLANNER_CASES: JSON.stringify(cases) },
    encoding: "utf-8",
  });
  return JSON.parse(stdout) as Record<string, CleanupPlan>;
}

const STUDENT = { supportStartDate: "2026-12-13", paymentDay: 10 };
const TODAY = "2026-12-20";

describe("cleanup-retroactive-payments (planejador)", () => {
  it("exclui competência anterior ao mês de início", () => {
    const plans = runPlanner({
      novembro: {
        payment: {
          month: 11,
          year: 2026,
          dueDay: 10,
          dueDate: "2026-11-10",
          status: "overdue",
        },
        student: STUDENT,
        today: TODAY,
      },
    });
    expect(plans.novembro.action).toBe("delete");
  });

  it("corrige vencimento do mês de início anterior ao início e recalcula o atraso", () => {
    const plans = runPlanner({
      aindaNaoVenceu: {
        payment: {
          month: 12,
          year: 2026,
          dueDay: 10,
          dueDate: "2026-12-10",
          status: "overdue",
          overdueSinceDate: "2026-12-10",
        },
        student: STUDENT,
        today: "2026-12-13",
      },
      jaVenceu: {
        payment: {
          month: 12,
          year: 2026,
          dueDay: 10,
          dueDate: "2026-12-10",
          status: "overdue",
          overdueSinceDate: "2026-12-10",
        },
        student: STUDENT,
        today: TODAY,
      },
      pago: {
        payment: {
          month: 12,
          year: 2026,
          dueDay: 10,
          dueDate: "2026-12-10",
          status: "paid",
          paidValueCents: 20000,
        },
        student: STUDENT,
        today: TODAY,
      },
    });

    expect(plans.aindaNaoVenceu.action).toBe("fix-due-date");
    expect(plans.aindaNaoVenceu.update).toEqual({
      dueDate: "2026-12-13",
      status: "pending",
    });
    expect(plans.aindaNaoVenceu.clearFields).toContain("overdueSinceDate");

    expect(plans.jaVenceu.action).toBe("fix-due-date");
    expect(plans.jaVenceu.update).toEqual({
      dueDate: "2026-12-13",
      overdueSinceDate: "2026-12-13",
    });

    expect(plans.pago.action).toBe("fix-due-date");
    expect(plans.pago.update).toEqual({ dueDate: "2026-12-13" });
  });

  it("mantém registros válidos e sinaliza aluno ausente sem excluir", () => {
    const plans = runPlanner({
      valido: {
        payment: {
          month: 1,
          year: 2027,
          dueDay: 10,
          dueDate: "2027-01-10",
          status: "pending",
        },
        student: STUDENT,
        today: TODAY,
      },
      semAluno: {
        payment: {
          month: 11,
          year: 2026,
          dueDay: 10,
          dueDate: "2026-11-10",
          status: "overdue",
        },
        student: null,
        today: TODAY,
      },
    });

    expect(plans.valido.action).toBe("keep");
    expect(plans.semAluno.action).toBe("keep");
    expect(plans.semAluno.reasons.length).toBeGreaterThan(0);
  });
});
