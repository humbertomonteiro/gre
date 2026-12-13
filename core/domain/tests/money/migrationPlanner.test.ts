/**
 * Testes do planejador puro do script de migração
 * (scripts/migrate-money-dates.mjs): conversão, sinalização de
 * casos ambíguos e idempotência, sem tocar no Firestore.
 *
 * O script é ESM (.mjs) e o Jest roda em CommonJS, então o
 * planejador é exercitado num processo Node filho que imprime os
 * planos em JSON.
 */
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

interface Plan {
  update: Record<string, unknown>;
  changes: string[];
  flags: string[];
  centsTotal: number | null;
}

function runPlanner(cases: Record<string, unknown>): Record<string, Plan> {
  const scriptPath = resolve(
    __dirname,
    "../../../../scripts/migrate-money-dates.mjs"
  );
  const runner = `
    import { planStudent, planMonthlyPayment, planTransaction } from ${JSON.stringify(
      "file://" + scriptPath
    )};
    const cases = JSON.parse(process.env.PLANNER_CASES);
    const revive = (v) => {
      if (v && typeof v === "object") {
        if (v.__date) return new Date(v.__date);
        for (const k of Object.keys(v)) v[k] = revive(v[k]);
      }
      return v;
    };
    const out = {};
    for (const [name, c] of Object.entries(cases)) {
      const data = revive(c.data);
      out[name] =
        c.kind === "student"
          ? planStudent(data)
          : c.kind === "payment"
            ? planMonthlyPayment(data)
            : planTransaction(data);
    }
    process.stdout.write(JSON.stringify(out));
  `;
  const stdout = execFileSync(
    process.execPath,
    ["--input-type=module", "-e", runner],
    {
      env: { ...process.env, PLANNER_CASES: JSON.stringify(cases) },
      encoding: "utf8",
    }
  );
  return JSON.parse(stdout) as Record<string, Plan>;
}

const d = (iso: string) => ({ __date: iso });

describe("migrate-money-dates (planejador)", () => {
  const plans = runPlanner({
    alunoLegado: {
      kind: "student",
      data: {
        monthlyPayment: 199.9,
        birthDate: d("2015-06-10T12:00:00Z"),
        supportStartDate: d("2024-01-01T12:00:00Z"),
      },
    },
    meiaNoiteUtc: {
      kind: "student",
      data: {
        monthlyPayment: 200,
        birthDate: d("2015-06-10T00:00:00Z"),
        supportStartDate: "2024-01-01",
      },
    },
    tresHorasUtc: {
      kind: "student",
      data: {
        monthlyPayment: 200,
        birthDate: d("2015-06-10T03:00:00Z"),
        supportStartDate: "2024-01-01",
      },
    },
    umaHoraUtc: {
      kind: "student",
      data: {
        monthlyPayment: 200,
        birthDate: d("2015-06-10T01:00:00Z"),
        supportStartDate: "2024-01-01",
      },
    },
    pagamentoMeiaNoiteUtc: {
      kind: "payment",
      data: {
        month: 3,
        year: 2026,
        dueDay: 10,
        expectedValue: 200,
        status: "paid",
        paidAt: d("2026-03-12T00:00:00Z"),
      },
    },
    tresCasas: {
      kind: "student",
      data: {
        monthlyPayment: 199.999,
        birthDate: "2015-06-10",
        supportStartDate: "2024-01-01",
      },
    },
    negativo: {
      kind: "transaction",
      data: { value: -50, date: "2026-03-15" },
    },
    divergente: {
      kind: "student",
      data: {
        monthlyPayment: 200,
        monthlyPaymentCents: 15000,
        birthDate: "2015-06-10",
        supportStartDate: "2024-01-01",
      },
    },
    jaMigrado: {
      kind: "payment",
      data: {
        month: 3,
        year: 2026,
        dueDay: 10,
        dueDate: "2026-03-10",
        expectedValue: 200,
        expectedValueCents: 20000,
        paidValue: 180.5,
        paidValueCents: 18050,
        paidAt: d("2026-03-12T12:00:00Z"),
        paidAtDate: "2026-03-12",
        status: "paid",
      },
    },
    fevereiro31: {
      kind: "payment",
      data: {
        month: 2,
        year: 2026,
        dueDay: 31,
        expectedValue: 200,
        status: "pending",
      },
    },
    atrasoLegado: {
      kind: "payment",
      data: {
        month: 3,
        year: 2026,
        dueDay: 10,
        expectedValue: 200,
        status: "overdue",
        overdueSince: d("2026-03-10T12:00:00Z"),
      },
    },
    historico: {
      kind: "student",
      data: {
        monthlyPayment: 200,
        birthDate: "2015-06-10",
        supportStartDate: "2024-01-01",
        paymentHistory: [
          { month: 1, year: 2026, value: 200, date: d("2026-01-10T12:00:00Z") },
        ],
      },
    },
  });

  it("converte aluno legado completo", () => {
    const plan = plans.alunoLegado;
    expect(plan.update.monthlyPaymentCents).toBe(19990);
    expect(plan.update.birthDate).toBe("2015-06-10");
    expect(plan.update.supportStartDate).toBe("2024-01-01");
    expect(plan.flags).toEqual([]);
    expect(plan.centsTotal).toBe(19990);
  });

  it("meia-noite UTC preserva a data digitada e sinaliza o bug de exibição", () => {
    const plan = plans.meiaNoiteUtc;
    expect(plan.update.birthDate).toBe("2015-06-10");
    expect(plan.flags.some((f) => f.includes("meia-noite UTC"))).toBe(true);
    expect(plan.flags.some((f) => f.includes("data digitada 2015-06-10"))).toBe(
      true
    );
    expect(plan.flags.some((f) => f.includes("2015-06-09"))).toBe(true);
  });

  it("03:00Z é o mesmo dia em Fortaleza, sem sinalização indevida", () => {
    const plan = plans.tresHorasUtc;
    expect(plan.update.birthDate).toBe("2015-06-10");
    expect(plan.flags).toEqual([]);
  });

  it("01:00Z converte para o dia anterior em Fortaleza, com sinalização", () => {
    const plan = plans.umaHoraUtc;
    expect(plan.update.birthDate).toBe("2015-06-09");
    expect(plan.flags.some((f) => f.includes("Fortaleza"))).toBe(true);
    expect(plan.flags.some((f) => f.includes("meia-noite UTC"))).toBe(false);
  });

  it("paidAt em meia-noite UTC preserva a data digitada em paidAtDate", () => {
    const plan = plans.pagamentoMeiaNoiteUtc;
    expect(plan.update.paidAtDate).toBe("2026-03-12");
    expect(plan.flags.some((f) => f.includes("meia-noite UTC"))).toBe(true);
  });

  it("não converte valor com mais de 2 casas decimais nem negativo", () => {
    expect(plans.tresCasas.update.monthlyPaymentCents).toBeUndefined();
    expect(plans.tresCasas.flags.length).toBeGreaterThan(0);
    expect(plans.negativo.update.valueCents).toBeUndefined();
    expect(plans.negativo.flags.length).toBeGreaterThan(0);
  });

  it("sinaliza centavos divergentes do legado sem sobrescrever", () => {
    const plan = plans.divergente;
    expect(plan.update.monthlyPaymentCents).toBeUndefined();
    expect(plan.centsTotal).toBe(15000);
    expect(plan.flags.some((f) => f.includes("diverge"))).toBe(true);
  });

  it("é idempotente: documento já migrado não gera mudanças", () => {
    expect(plans.jaMigrado.update).toEqual({});
    expect(plans.jaMigrado.flags).toEqual([]);
  });

  it("gera dueDate com clamp e sinaliza dueDay 31 em fevereiro", () => {
    expect(plans.fevereiro31.update.dueDate).toBe("2026-02-28");
    expect(
      plans.fevereiro31.flags.some((f) => f.includes("dueDay 31"))
    ).toBe(true);
  });

  it("converte overdueSince legado para data civil", () => {
    expect(plans.atrasoLegado.update.overdueSinceDate).toBe("2026-03-10");
    expect(plans.atrasoLegado.update.expectedValueCents).toBe(20000);
  });

  it("converte paymentHistory embutido preservando o legado", () => {
    const history = plans.historico.update.paymentHistory as Array<
      Record<string, unknown>
    >;
    expect(history[0].valueCents).toBe(20000);
    expect(history[0].date).toBe("2026-01-10");
    expect(history[0].value).toBe(200);
  });
});
