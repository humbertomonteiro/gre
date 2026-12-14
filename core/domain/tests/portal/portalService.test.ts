import { PortalService } from "../../../application/portal/portalService";
import { evaluatePortalRateLimit } from "../../../application/portal/portalSecurity";
import type {
  PortalAccessLogRecord,
  PortalClassRecord,
  PortalPaymentRecord,
  PortalPublicationRecord,
  PortalRepository,
  PortalSettingsRecord,
  PortalStudentRecord,
  PortalTokenRecord,
} from "../../../application/portal/portalRepository";
import type { EmailProvider } from "../../../application/providers/EmailProvider";
import {
  DEFAULT_LATE_FEE_CONFIG,
  type LateFeeConfig,
  type LateFeeConfigReader,
} from "../../../application/finance/financeSettings";

const SECRET = "segredo-de-teste-com-pelo-menos-32-caracteres";
const NOW = new Date("2026-12-13T15:00:00-03:00").getTime();

function student(overrides: Partial<PortalStudentRecord>): PortalStudentRecord {
  return {
    id: "aluno-1",
    userId: "professor-1",
    classId: "turma-1",
    name: "Aluno Um",
    grade: "Quinto Ano",
    schoolName: "Escola Exemplo",
    guardianName: "Responsável Um",
    guardianEmail: "mae@exemplo.com",
    // Início em outubro: novembro é uma competência válida.
    supportStartDate: "2026-10-01",
    monthlyPaymentCents: 12000,
    paymentDay: 10,
    ...overrides,
  };
}

/** Repositório em memória para testar o serviço sem Firestore. */
class FakePortalRepository implements PortalRepository {
  students: PortalStudentRecord[] = [
    student({}),
    student({
      id: "aluno-2",
      name: "Aluno Dois",
      guardianEmail: "pai@exemplo.com",
    }),
  ];
  settings = new Map<string, PortalSettingsRecord>();
  tokens: PortalTokenRecord[] = [];
  rateLimits = new Map<string, { count: number; windowStart: number }>();
  log: PortalAccessLogRecord[] = [];
  publications: PortalPublicationRecord[] = [];
  payments: PortalPaymentRecord[] = [
    {
      id: "pag-1",
      studentId: "aluno-1",
      userId: "professor-1",
      month: 12,
      year: 2026,
      dueDay: 10,
      dueDate: "2026-12-10",
      expectedValueCents: 12000,
      paidValueCents: 12000,
      status: "paid",
      paidAtDate: "2026-12-09",
    },
    {
      id: "pag-2",
      studentId: "aluno-1",
      userId: "professor-1",
      month: 11,
      year: 2026,
      dueDay: 10,
      dueDate: "2026-11-10",
      expectedValueCents: 12000,
      status: "overdue",
      overdueSinceDate: "2026-11-10",
    },
  ];

  async findStudentsByGuardianEmail(email: string) {
    return this.students.filter((s) => s.guardianEmail === email);
  }
  async findStudentById(studentId: string) {
    return this.students.find((s) => s.id === studentId) ?? null;
  }
  async findClassById(classId: string): Promise<PortalClassRecord | null> {
    return classId === "turma-1"
      ? { id: "turma-1", name: "Turma A", time: "Seg e Qua, 14h" }
      : null;
  }
  async findPaymentsByStudentId(studentId: string) {
    return this.payments.filter((p) => p.studentId === studentId);
  }
  async getSettings(studentId: string) {
    return this.settings.get(studentId) ?? null;
  }
  async upsertSettings(settings: PortalSettingsRecord) {
    this.settings.set(settings.studentId, { ...settings });
  }
  async createToken(token: PortalTokenRecord) {
    this.tokens.push({ ...token });
  }
  async findTokenByHash(tokenHash: string) {
    return this.tokens.find((t) => t.tokenHash === tokenHash) ?? null;
  }
  async consumeToken(tokenId: string, now: number) {
    const token = this.tokens.find((t) => t.id === tokenId);
    if (!token || token.usedAt !== null || token.revokedAt !== null) return false;
    if (token.expiresAt <= now) return false;
    token.usedAt = now;
    return true;
  }
  async revokeTokensForStudents(studentIds: string[], now: number) {
    for (const token of this.tokens) {
      if (
        token.studentIds.some((id) => studentIds.includes(id)) &&
        token.usedAt === null &&
        token.revokedAt === null
      ) {
        token.revokedAt = now;
      }
    }
  }
  async checkRateLimit(key: string, now: number) {
    const decision = evaluatePortalRateLimit(
      this.rateLimits.get(key) ?? null,
      now
    );
    if (decision.allowed) this.rateLimits.set(key, decision.next);
    return { allowed: decision.allowed };
  }
  async logAccess(entry: PortalAccessLogRecord) {
    this.log.push({ ...entry });
  }
  async listAccessLog(studentId: string, limit: number) {
    return this.log
      .filter((entry) => entry.studentIds.includes(studentId))
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, limit);
  }
  async createPublication(pub: PortalPublicationRecord) {
    this.publications.push({ ...pub });
  }
  async listPublicationsByOwner(userId: string) {
    return this.publications.filter((p) => p.userId === userId);
  }
  async listPublicationsForStudent(studentId: string, classId: string) {
    return this.publications.filter(
      (p) => p.studentId === studentId || (classId !== "" && p.classId === classId)
    );
  }
  async deletePublication(id: string) {
    this.publications = this.publications.filter((p) => p.id !== id);
  }
  async findPublicationById(id: string) {
    return this.publications.find((p) => p.id === id) ?? null;
  }
}

function makeService(
  repo: FakePortalRepository,
  secret: string | null = SECRET,
  lateFee: LateFeeConfig = DEFAULT_LATE_FEE_CONFIG,
  onTimeDiscountCents = 0
) {
  const sent: Array<{ to: string; text: string }> = [];
  const emailProvider: EmailProvider = {
    sendEmail: async (message) => {
      sent.push({ to: message.to, text: message.text });
      return { success: true };
    },
  };
  const lateFeeReader: LateFeeConfigReader = {
    findLateFeeConfig: async () => lateFee,
  };
  const pricingReader = {
    findPricingSettings: async (userId: string) => ({
      userId,
      billingMode: "mensalidades" as const,
      semesters: [],
      onTimeDiscountCents,
      contractClauses: [],
    }),
  };
  return {
    service: new PortalService(repo, emailProvider, secret, lateFeeReader, pricingReader, () => NOW),
    sent,
  };
}

function extractToken(text: string): string {
  const match = text.match(/token=([A-Za-z0-9_-]+)/);
  if (!match) throw new Error("token não encontrado no e-mail");
  return decodeURIComponent(match[1]);
}

describe("PortalService — pedido de link", () => {
  it("e-mail inexistente: resposta genérica sem token nem e-mail", async () => {
    const repo = new FakePortalRepository();
    const { service, sent } = makeService(repo);
    const result = await service.requestLink(
      "ninguem@exemplo.com",
      "1.2.3.4",
      "https://gre.exemplo"
    );
    expect(result.rateLimited).toBe(false);
    expect(repo.tokens).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it("aluno sem acesso habilitado não gera link", async () => {
    const repo = new FakePortalRepository();
    const { service, sent } = makeService(repo);
    await service.requestLink("mae@exemplo.com", "1.2.3.4", "https://gre.exemplo");
    expect(repo.tokens).toHaveLength(0);
    expect(sent).toHaveLength(0);
  });

  it("e-mail cadastrado e habilitado recebe link com token de uso único", async () => {
    const repo = new FakePortalRepository();
    const { service, sent } = makeService(repo);
    await service.setEnabled("professor-1", "aluno-1", true);
    await service.requestLink("mae@exemplo.com", "1.2.3.4", "https://gre.exemplo");
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe("mae@exemplo.com");
    expect(repo.tokens).toHaveLength(1);
    // No banco fica só o hash — nunca o token puro.
    expect(repo.tokens[0].tokenHash).not.toContain(extractToken(sent[0].text));
  });

  it("aplica o limite de pedidos por e-mail", async () => {
    const repo = new FakePortalRepository();
    const { service } = makeService(repo);
    await service.setEnabled("professor-1", "aluno-1", true);
    let limited = false;
    for (let i = 0; i < 7; i++) {
      const result = await service.requestLink(
        "mae@exemplo.com",
        "1.2.3.4",
        "https://gre.exemplo"
      );
      limited = limited || result.rateLimited;
    }
    expect(limited).toBe(true);
  });

  it("sem segredo configurado o portal fica indisponível", async () => {
    const repo = new FakePortalRepository();
    const { service } = makeService(repo, null);
    await expect(
      service.requestLink("mae@exemplo.com", "1.2.3.4", "https://gre.exemplo")
    ).rejects.toMatchObject({ statusCode: 503 });
  });
});

describe("PortalService — sessão e acesso", () => {
  async function login(
    lateFee: LateFeeConfig = DEFAULT_LATE_FEE_CONFIG,
    mutate?: (repo: FakePortalRepository) => void,
    onTimeDiscountCents = 0
  ) {
    const repo = new FakePortalRepository();
    mutate?.(repo);
    const { service, sent } = makeService(repo, SECRET, lateFee, onTimeDiscountCents);
    await service.setEnabled("professor-1", "aluno-1", true);
    await service.requestLink("mae@exemplo.com", "1.2.3.4", "https://gre.exemplo");
    const token = extractToken(sent[0].text);
    const exchanged = await service.exchangeToken(token);
    if (!exchanged) throw new Error("troca de token falhou");
    const context = await service.getSessionContext(exchanged.cookieValue);
    if (!context) throw new Error("sessão inválida");
    return { repo, service, token, exchanged, context };
  }

  it("token é de uso único", async () => {
    const { service, token } = await login();
    expect(await service.exchangeToken(token)).toBeNull();
  });

  it("token expirado ou desconhecido é recusado", async () => {
    const repo = new FakePortalRepository();
    const { service } = makeService(repo);
    expect(await service.exchangeToken("token-qualquer")).toBeNull();
  });

  it("sessão só enxerga o aluno vinculado; outro aluno → 403", async () => {
    const { service, context } = await login();
    const detail = await service.getStudentDetail(context, "aluno-1");
    expect(detail.student.name).toBe("Aluno Um");
    await expect(
      service.getStudentDetail(context, "aluno-2")
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("detalhe traz pagamentos com multa e totais corretos", async () => {
    const { service, context } = await login();
    const detail = await service.getStudentDetail(context, "aluno-1");
    expect(detail.totals.paidCents).toBe(12000);
    // Novembro vencido e ainda aberto em dezembro: 2 meses corridos de
    // multa de R$ 20,00 → R$ 160,00.
    expect(detail.totals.overdueCents).toBe(16000);
    const overdue = detail.payments.find((p) => p.id === "pag-2");
    expect(overdue?.statusLabel).toBe("Atrasado");
    expect(overdue?.amountDueCents).toBe(16000);
  });

  it("mensalidade em dia mostra o valor com desconto de pontualidade", async () => {
    const { service, context } = await login(
      DEFAULT_LATE_FEE_CONFIG,
      (repo) => {
        repo.payments.push({
          id: "pag-3",
          studentId: "aluno-1",
          userId: "professor-1",
          month: 1,
          year: 2027,
          dueDay: 10,
          dueDate: "2027-01-10",
          expectedValueCents: 14000,
          status: "pending",
        });
      },
      2000
    );
    const detail = await service.getStudentDetail(context, "aluno-1");
    const jan = detail.payments.find((p) => p.id === "pag-3");
    expect(jan?.onTimeDiscountCents).toBe(2000);
    expect(jan?.amountDueCents).toBe(12000);
    expect(jan?.isSettlementCharge).toBe(false);
  });

  it("acerto de rescisão aparece no portal mesmo fora do período do contrato", async () => {
    const { service, context } = await login(
      DEFAULT_LATE_FEE_CONFIG,
      (repo) => {
        repo.payments.push({
          id: "acerto-1",
          studentId: "aluno-1",
          userId: "professor-1",
          month: 1,
          year: 2027,
          dueDay: 10,
          dueDate: "2027-01-10",
          expectedValueCents: 12000,
          status: "pending",
          kind: "acerto-rescisao",
          label: "Acerto de rescisão",
        });
      },
      2000
    );
    const detail = await service.getStudentDetail(context, "aluno-1");
    const charge = detail.payments.find((p) => p.id === "acerto-1");
    expect(charge?.isSettlementCharge).toBe(true);
    expect(charge?.label).toBe("Acerto de rescisão");
    // Sem desconto de pontualidade no acerto.
    expect(charge?.onTimeDiscountCents).toBe(0);
    expect(charge?.amountDueCents).toBe(12000);
  });

  it("recibo traz o desconto de pontualidade concedido", async () => {
    const { service, context } = await login(
      DEFAULT_LATE_FEE_CONFIG,
      (repo) => {
        const dec = repo.payments.find((p) => p.id === "pag-1");
        if (dec) {
          dec.expectedValueCents = 14000;
          dec.paidValueCents = 12000;
          dec.discountCents = 2000;
        }
      },
      2000
    );
    const receipt = await service.getReceipt(context, "aluno-1", "pag-1");
    expect(receipt.discountCents).toBe(2000);
    expect(receipt.expectedValueCents).toBe(14000);
    expect(receipt.amountCents).toBe(12000);
    expect(receipt.isSettlementCharge).toBe(false);
  });

  it("multa percentual configurada vale no portal (2% → R$ 124,80)", async () => {
    const { service, context } = await login({
      mode: "percent",
      percentBps: 200,
      fixedCents: 2000,
    });
    const detail = await service.getStudentDetail(context, "aluno-1");
    // 2% de R$ 120,00 = R$ 2,40/mês × 2 meses corridos = R$ 124,80.
    expect(detail.totals.overdueCents).toBe(12480);
    const overdue = detail.payments.find((p) => p.id === "pag-2");
    expect(overdue?.amountDueCents).toBe(12480);
    // Pagamento registrado não é recalculado.
    expect(detail.totals.paidCents).toBe(12000);
  });

  it("multa fixa configurada vale no portal (R$ 5,00/mês → R$ 130,00)", async () => {
    const { service, context } = await login({
      mode: "fixed",
      percentBps: 200,
      fixedCents: 500,
    });
    const detail = await service.getStudentDetail(context, "aluno-1");
    expect(detail.totals.overdueCents).toBe(13000);
  });

  it("pendente vencido conta como atrasado (status efetivo do financeiro)", async () => {
    const { service, context } = await login(DEFAULT_LATE_FEE_CONFIG, (repo) => {
      const nov = repo.payments.find((p) => p.id === "pag-2");
      if (nov) {
        nov.status = "pending";
        delete nov.overdueSinceDate;
      }
    });
    const detail = await service.getStudentDetail(context, "aluno-1");
    const nov = detail.payments.find((p) => p.id === "pag-2");
    expect(nov?.status).toBe("overdue");
    expect(nov?.statusLabel).toBe("Atrasado");
    expect(nov?.amountDueCents).toBe(16000);
    expect(detail.totals.overdueCents).toBe(16000);
    expect(detail.totals.openCents).toBe(0);
  });

  it("mensalidade anterior ao início do aluno não aparece no portal", async () => {
    const { service, context } = await login(DEFAULT_LATE_FEE_CONFIG, (repo) => {
      repo.payments.push(
        {
          id: "pag-pre-atraso",
          studentId: "aluno-1",
          userId: "professor-1",
          month: 9,
          year: 2026,
          dueDay: 10,
          dueDate: "2026-09-10",
          expectedValueCents: 12000,
          status: "overdue",
          overdueSinceDate: "2026-09-10",
        },
        {
          id: "pag-pre-pago",
          studentId: "aluno-1",
          userId: "professor-1",
          month: 8,
          year: 2026,
          dueDay: 10,
          dueDate: "2026-08-10",
          expectedValueCents: 12000,
          paidValueCents: 12000,
          status: "paid",
          paidAtDate: "2026-08-09",
        }
      );
    });
    const detail = await service.getStudentDetail(context, "aluno-1");
    // Registros reais primeiro; o restante é o cronograma previsto.
    expect(
      detail.payments.filter((p) => p.status !== "scheduled").map((p) => p.id)
    ).toEqual(["pag-2", "pag-1"]);
    expect(detail.totals.overdueCents).toBe(16000);
    expect(detail.totals.paidCents).toBe(12000);
    await expect(
      service.getReceipt(context, "aluno-1", "pag-pre-pago")
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("mensalidade fora do período do contrato não aparece no portal e o status é derivado", async () => {
    const { service, context } = await login(DEFAULT_LATE_FEE_CONFIG, (repo) => {
      // Contrato de 6 meses a partir de outubro/2026: termina em
      // março/2027. Abril/2027 está fora do contrato.
      repo.students[0] = student({
        contractDurationMonths: 6,
        contractStartDate: "2026-10-01",
        contractEndDate: "2027-03-31",
      });
      repo.payments.push({
        id: "pag-fora-contrato",
        studentId: "aluno-1",
        userId: "professor-1",
        month: 4,
        year: 2027,
        dueDay: 10,
        dueDate: "2027-04-10",
        expectedValueCents: 12000,
        status: "overdue",
        overdueSinceDate: "2027-04-10",
      });
    });
    const detail = await service.getStudentDetail(context, "aluno-1");
    // Registros reais + cronograma previsto até o término (mar/2027).
    expect(detail.payments.map((p) => p.id)).toEqual([
      "pag-2",
      "pag-1",
      "scheduled-2027-01",
      "scheduled-2027-02",
      "scheduled-2027-03",
    ]);
    expect(detail.totals.overdueCents).toBe(16000);
    expect(detail.contract.endDate).toBe("2027-03-31");
    expect(detail.contract.statusLabel).toBe("Vigente");
    await expect(
      service.getReceipt(context, "aluno-1", "pag-fora-contrato")
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("pré-matrícula: família vê início programado, cronograma previsto e tabela do plano, sem cobrança vencida", async () => {
    const { service, context } = await login(DEFAULT_LATE_FEE_CONFIG, (repo) => {
      repo.students[0] = student({
        supportStartDate: "2027-01-05",
        monthlyPaymentCents: 14000,
        contractDurationMonths: 7,
        contractStartDate: "2027-01-05",
        contractEndDate: "2027-08-04",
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
      });
      repo.payments = [];
    }, 2000);

    const session = await service.getSessionView(context);
    expect(session.students[0].notStarted).toBe(true);
    expect(session.students[0].supportStartDate).toBe("2027-01-05");

    const detail = await service.getStudentDetail(context, "aluno-1");
    expect(detail.contract.notStarted).toBe(true);
    expect(detail.contract.statusLabel).toBe("Inicia em jan/2027");
    // Cronograma completo do contrato: jan–ago/2027, tudo previsto.
    expect(detail.payments.map((p) => p.id)).toEqual([
      "scheduled-2027-01",
      "scheduled-2027-02",
      "scheduled-2027-03",
      "scheduled-2027-04",
      "scheduled-2027-05",
      "scheduled-2027-06",
      "scheduled-2027-07",
      "scheduled-2027-08",
    ]);
    expect(detail.payments.every((p) => p.status === "scheduled")).toBe(true);
    expect(detail.payments[0].dueDate).toBe("2027-01-10");
    expect(detail.totals).toEqual({
      openCents: 0,
      overdueCents: 0,
      paidCents: 0,
    });
    // Tabela do plano para a família conferir (com pagamento em dia).
    expect(detail.contract.pricingPlan?.tiers).toHaveLength(7);
    expect(detail.contract.pricingPlan?.tiers[6]).toEqual({
      months: 7,
      monthlyCents: 14000,
      onTimeCents: 12000,
    });
  });

  it("recibo só para mensalidade paga do aluno vinculado", async () => {
    const { service, context } = await login();
    const receipt = await service.getReceipt(context, "aluno-1", "pag-1");
    expect(receipt.amountCents).toBe(12000);
    expect(receipt.competenceLabel).toBe("dezembro de 2026");
    await expect(
      service.getReceipt(context, "aluno-1", "pag-2")
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      service.getReceipt(context, "aluno-2", "pag-1")
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("desabilitar corta a sessão aberta imediatamente", async () => {
    const { service, exchanged } = await login();
    await service.setEnabled("professor-1", "aluno-1", false);
    expect(await service.getSessionContext(exchanged.cookieValue)).toBeNull();
  });

  it("revogar invalida sessões e links pendentes", async () => {
    const { repo, service, exchanged } = await login();
    await service.requestLink("mae@exemplo.com", "5.6.7.8", "https://gre.exemplo");
    await service.revokeAccess("professor-1", "aluno-1");
    expect(await service.getSessionContext(exchanged.cookieValue)).toBeNull();
    expect(
      repo.tokens.every((t) => t.usedAt !== null || t.revokedAt !== null)
    ).toBe(true);
  });

  it("sessão adulterada é recusada", async () => {
    const { service, exchanged } = await login();
    const tampered = `${exchanged.cookieValue.split(".")[0]}.assinatura-falsa`;
    expect(await service.getSessionContext(tampered)).toBeNull();
  });
});

describe("PortalService — gestão pela escola", () => {
  it("professor não dono não gerencia o aluno", async () => {
    const repo = new FakePortalRepository();
    const { service } = makeService(repo);
    await expect(
      service.setEnabled("professor-2", "aluno-1", true)
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("não habilita sem e-mail do responsável", async () => {
    const repo = new FakePortalRepository();
    repo.students[0].guardianEmail = null;
    const { service } = makeService(repo);
    await expect(
      service.setEnabled("professor-1", "aluno-1", true)
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("copiar link gera link utilizável sem enviar e-mail", async () => {
    const repo = new FakePortalRepository();
    const { service, sent } = makeService(repo);
    await service.setEnabled("professor-1", "aluno-1", true);
    const { link } = await service.createShareableLink(
      "professor-1",
      "aluno-1",
      "https://gre.exemplo"
    );
    expect(sent).toHaveLength(0);
    const exchanged = await service.exchangeToken(extractToken(link));
    expect(exchanged?.studentIds).toEqual(["aluno-1"]);
  });

  it("publicações aparecem para o aluno e para a turma, e podem ser removidas", async () => {
    const repo = new FakePortalRepository();
    const { service } = makeService(repo);
    await service.setEnabled("professor-1", "aluno-1", true);
    await service.createPublication("professor-1", {
      kind: "relatorio",
      title: "Relatório de dezembro",
      body: "Progresso consistente em leitura.",
      studentId: "aluno-1",
    });
    await service.createPublication("professor-1", {
      kind: "comunicado",
      title: "Recesso de fim de ano",
      body: "Não haverá aulas na última semana de dezembro.",
      classId: "turma-1",
    });

    const { link } = await service.createShareableLink(
      "professor-1",
      "aluno-1",
      "https://gre.exemplo"
    );
    const exchanged = await service.exchangeToken(extractToken(link));
    const context = await service.getSessionContext(exchanged!.cookieValue);
    const detail = await service.getStudentDetail(context!, "aluno-1");
    expect(detail.publications.map((p) => p.title)).toEqual(
      expect.arrayContaining([
        "Relatório de dezembro",
        "Recesso de fim de ano",
      ])
    );

    const pubs = await service.listAdminPublications("professor-1");
    await service.deletePublication("professor-1", pubs[0].id);
    expect(await service.listAdminPublications("professor-1")).toHaveLength(1);
    await expect(
      service.deletePublication("professor-2", pubs[1].id)
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
