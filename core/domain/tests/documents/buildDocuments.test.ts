import {
  DocumentContext,
  buildDocument,
  openPayments,
  receiptPayments,
} from "../../../application/documents/buildDocuments";
import {
  DocumentModel,
  GAP,
} from "../../../application/documents/documentTypes";
import { amountInWords } from "../../../application/money/amountInWords";
import { formatCents } from "../../../application/money/money";
import { StudentProps } from "../../../types/entities/studentTypes";
import { SchoolSettings } from "../../../types/entities/schoolSettingsTypes";
import { MonthlyPaymentProps } from "../../../types/entities/monthlyPaymentTypes";
import { defaultPricingSettings } from "../../../application/pricing/pricing";

/**
 * Construtores dos documentos imprimíveis: os textos refletem os
 * dados cadastrados (nunca inventam), lacunas aparecem só onde
 * falta dado, e os valores da notificação/recibo batem com as
 * mensalidades reais.
 */

const TODAY = "2026-12-13";

const school: SchoolSettings = {
  userId: "dono-1",
  schoolName: "Reforço Escolar Formando Futuros",
  legalResponsible: "Fernanda Santiago",
  documentId: "12.345.678/0001-90",
  address: "Rua das Flores, 123",
  phone: "85999990000",
  email: "contato@formandofuturos.example",
  city: "Fortaleza",
  state: "CE",
};

const student: StudentProps = {
  id: "aluno-1",
  userId: "dono-1",
  classId: "turma-1",
  name: "João Silva",
  birthDate: "2015-06-10",
  grade: "Quinto Ano",
  schoolName: "Escola Municipal",
  guardianName: "Maria Silva",
  phone: "85988887777",
  guardianEmail: "maria@example.com",
  guardianEmailConsent: { granted: true },
  guardianWhatsappConsent: { granted: true },
  guardianDataConsent: { granted: true },
  address: "Rua A, 45",
  supportStartDate: "2026-12-13",
  monthlyPaymentCents: 20000,
  paymentDay: 10,
  contractDurationMonths: 6,
  contractStartDate: "2026-12-13",
  healthProfile: { allergies: [], medications: [] },
  cognitiveDifficulty: null,
  schoolDifficulty: [],
};

function payment(
  partial: Partial<MonthlyPaymentProps>
): MonthlyPaymentProps {
  return {
    id: "pag-1",
    studentId: "aluno-1",
    userId: "dono-1",
    month: 12,
    year: 2026,
    dueDay: 10,
    dueDate: "2026-12-10",
    expectedValueCents: 20000,
    status: "pending",
    createdAt: new Date("2026-12-01T12:00:00Z"),
    ...partial,
  };
}

function ctx(partial: Partial<DocumentContext> = {}): DocumentContext {
  return {
    student,
    className: "Turma da Tarde",
    school,
    payments: [],
    lateFeeRule: { kind: "percent", percent: 2 },
    pricing: defaultPricingSettings("dono-1"),
    today: TODAY,
    ...partial,
  };
}

/** Texto das seções (sem assinaturas), com espaços normalizados. */
function sectionsText(doc: DocumentModel): string {
  const parts: string[] = [];
  for (const section of doc.sections) {
    if (section.heading) parts.push(section.heading);
    parts.push(...(section.paragraphs ?? []));
    for (const field of section.fields ?? []) {
      parts.push(field.label, field.value);
    }
    parts.push(...(section.items ?? []));
    if (section.table) {
      parts.push(...section.table.headers);
      for (const row of section.table.rows) parts.push(...row);
      if (section.table.total) {
        parts.push(section.table.total.label, section.table.total.value);
      }
    }
  }
  return parts.join("\n").replace(/\u00A0/g, " ");
}

function tableOf(doc: DocumentModel) {
  return doc.sections.find((section) => section.table)?.table;
}

describe("contrato", () => {
  it("com escola completa: sem lacunas nas seções, com período e multa de 2%", () => {
    const doc = buildDocument("contrato", ctx());
    const text = sectionsText(doc);
    expect(text).not.toContain(GAP);
    expect(text).toContain("13 de dezembro de 2026");
    expect(text).toContain("12 de junho de 2027");
    expect(text).toContain("2%");
    expect(text).toContain("Reforço Escolar Formando Futuros");
    expect(text).toContain("Maria Silva");
    expect(doc.placeAndDate).toBe("Fortaleza, 13 de dezembro de 2026.");
    expect(doc.signatures.map((s) => s.role)).toEqual([
      "CONTRATADA",
      "CONTRATANTE — responsável pelo aluno",
      "Testemunha",
    ]);
  });

  it("com escola ausente: lacunas nos dados da escola e no foro", () => {
    const doc = buildDocument("contrato", ctx({ school: null }));
    const text = sectionsText(doc);
    expect(text).toContain(GAP);
    expect(doc.placeAndDate).toContain(GAP);
  });

  it("multa fixa aparece no contrato", () => {
    const doc = buildDocument(
      "contrato",
      ctx({ lateFeeRule: { kind: "fixed", amountCents: 1000 } })
    );
    expect(sectionsText(doc)).toContain("R$ 10,00");
  });

  it("contrato rescindido é mencionado na vigência", () => {
    const doc = buildDocument(
      "contrato",
      ctx({
        student: {
          ...student,
          contractTerminatedAt: "2026-12-10",
          contractTerminationReason: "Mudança de cidade",
        },
      })
    );
    const text = sectionsText(doc);
    expect(text).toContain("rescindido desde 10 de dezembro de 2026");
    expect(text).toContain("Mudança de cidade");
  });
});

describe("notificação de inadimplência", () => {
  // Aluno que começou em setembro/2026 (contrato de 6 meses):
  // outubro e novembro são débitos reais dentro do contrato.
  const debtor: StudentProps = {
    ...student,
    supportStartDate: "2026-09-01",
    contractStartDate: "2026-09-01",
  };
  const payments: MonthlyPaymentProps[] = [
    payment({
      id: "pag-pago",
      month: 9,
      dueDate: "2026-09-10",
      status: "paid",
      paidValueCents: 20000,
      paidAtDate: "2026-09-09",
    }),
    payment({
      id: "pag-futuro",
      month: 1,
      year: 2027,
      dueDate: "2027-01-10",
      status: "pending",
    }),
    payment({ id: "pag-nov", month: 11, dueDate: "2026-11-10" }),
    payment({
      id: "pag-out",
      month: 10,
      dueDate: "2026-10-10",
      status: "overdue",
      overdueSinceDate: "2026-10-10",
    }),
  ];

  it("openPayments com aluno ignora antes do início e fora do contrato", () => {
    const list = [
      payment({ id: "antes", month: 11, year: 2026, dueDate: "2026-11-10" }),
      payment({ id: "dentro", month: 6, year: 2027, dueDate: "2027-06-10" }),
      payment({ id: "fora", month: 7, year: 2027, dueDate: "2027-07-10" }),
    ];
    // Contrato de 6 meses desde 13/12/2026: termina em 12/06/2027.
    expect(openPayments(list, "2027-08-01", student).map((p) => p.id)).toEqual([
      "dentro",
    ]);
  });

  it("openPayments ignora pago e futuro e ordena por vencimento", () => {
    expect(openPayments(payments, TODAY).map((p) => p.id)).toEqual([
      "pag-out",
      "pag-nov",
    ]);
  });

  it("lista só os débitos reais, com total atualizado correto", () => {
    const doc = buildDocument(
      "notificacao-inadimplencia",
      ctx({ payments, student: debtor })
    );
    const table = tableOf(doc);
    expect(table).toBeDefined();
    expect(table!.rows).toHaveLength(2);
    // 2% de R$ 200,00 = R$ 4,00 por mês corrido: outubro acumula
    // 3 meses (out/nov/dez) = R$ 12,00; novembro, 2 meses = R$ 8,00.
    expect(table!.rows[0]).toContain(formatCents(1200));
    expect(table!.rows[1]).toContain(formatCents(800));
    expect(table!.total?.value).toBe(formatCents(42000));
    const text = sectionsText(doc);
    expect(text).toContain("Outubro de 2026");
    expect(text).toContain("Novembro de 2026");
    expect(text).not.toContain("Setembro de 2026");
    expect(text).not.toContain("Janeiro de 2027");
    // Prazo padrão de 10 dias a partir de 13/12/2026.
    expect(text).toContain("23 de dezembro de 2026");
    expect(text).toContain("desconsidere");
  });

  it("multa fixa aparece na cláusula e na tabela", () => {
    const doc = buildDocument(
      "notificacao-inadimplencia",
      ctx({
        payments,
        student: debtor,
        lateFeeRule: { kind: "fixed", amountCents: 1000 },
      })
    );
    const text = sectionsText(doc);
    expect(text).toContain("R$ 10,00");
    const table = tableOf(doc);
    expect(table!.total?.value).toBe(formatCents(42000));
  });

  it("sem débitos, declara que não há mensalidades em aberto", () => {
    const doc = buildDocument("notificacao-inadimplencia", ctx());
    expect(tableOf(doc)).toBeUndefined();
    expect(sectionsText(doc)).toContain(
      "não há mensalidades em aberto"
    );
  });
});

describe("recibo", () => {
  const payments: MonthlyPaymentProps[] = [
    payment({
      id: "pag-nov",
      month: 11,
      dueDate: "2026-11-10",
      status: "paid",
      paidValueCents: 20000,
      paidAtDate: "2026-11-08",
      notes: "Pix",
    }),
    payment({
      id: "pag-dez",
      month: 12,
      dueDate: "2026-12-10",
      status: "paid",
      paidValueCents: 123456,
      paidAtDate: "2026-12-10",
    }),
  ];

  it("receiptPayments ordena do mais recente ao mais antigo", () => {
    expect(receiptPayments(payments).map((p) => p.id)).toEqual([
      "pag-dez",
      "pag-nov",
    ]);
  });

  it("usa o pagamento pago mais recente, com valor por extenso", () => {
    const doc = buildDocument("recibo", ctx({ payments }));
    const text = sectionsText(doc);
    expect(text).toContain(amountInWords(123456));
    expect(text).toContain("Dezembro de 2026");
    expect(text).toContain("10 de dezembro de 2026");
  });

  it("respeita o receiptPaymentId e a forma de pagamento das notas", () => {
    const doc = buildDocument("recibo", ctx({ payments }), {
      receiptPaymentId: "pag-nov",
    });
    const text = sectionsText(doc);
    expect(text).toContain("Novembro de 2026");
    expect(text).toContain(amountInWords(20000));
    expect(text).toContain("Pix");
  });

  it("sem pagamentos, declara que não há pagamentos registrados", () => {
    const doc = buildDocument("recibo", ctx());
    expect(sectionsText(doc)).toContain("Não há pagamentos registrados");
  });
});

describe("anamnese", () => {
  it("listas vazias viram 'Nenhum(a) registrado(a)' e observações são lacuna", () => {
    const doc = buildDocument("anamnese", ctx());
    const text = sectionsText(doc);
    expect(text).toContain("Nenhum(a) registrado(a)");
    const observations = doc.sections.find(
      (section) => section.heading === "Observações"
    );
    expect(observations?.paragraphs).toContain(GAP);
    expect(text).toContain("consentimento do responsável");
  });

  it("lista alergias e medicamentos registrados", () => {
    const doc = buildDocument(
      "anamnese",
      ctx({
        student: {
          ...student,
          healthProfile: {
            allergies: ["Amendoim"],
            medications: ["Bombinha de asma"],
          },
          schoolDifficulty: ["Leitura"],
        },
      })
    );
    const text = sectionsText(doc);
    expect(text).toContain("Amendoim");
    expect(text).toContain("Bombinha de asma");
    expect(text).toContain("Leitura");
  });
});

describe("matrícula", () => {
  it("reflete dados, contrato e autorizações a partir dos consentimentos", () => {
    const doc = buildDocument("matricula", ctx());
    const text = sectionsText(doc);
    expect(text).toContain("João Silva");
    expect(text).toContain("Turma da Tarde");
    expect(text).toContain("Autorizado");
    expect(text).toContain("Nenhuma informação registrada");
  });

  it("sem consentimentos, autorizações são 'Não autorizado'", () => {
    const doc = buildDocument(
      "matricula",
      ctx({
        student: {
          ...student,
          guardianDataConsent: null,
          guardianWhatsappConsent: { granted: false },
          guardianEmailConsent: null,
        },
      })
    );
    expect(sectionsText(doc)).toContain("Não autorizado");
  });
});

describe("permissão de saída", () => {
  it("padrão: o próprio responsável, numerado", () => {
    const doc = buildDocument("permissao-saida", ctx());
    const section = doc.sections.find((s) => s.items);
    expect(section?.items).toEqual(["1. Maria Silva"]);
    expect(sectionsText(doc)).toContain(GAP); // validade não informada
  });

  it("lista as pessoas autorizadas informadas", () => {
    const doc = buildDocument("permissao-saida", ctx(), {
      authorizedPersons: ["Carlos Silva (pai)", "Ana Silva (tia)"],
      pickupValidity: "Até 31 de dezembro de 2027",
    });
    const section = doc.sections.find((s) => s.items);
    expect(section?.items).toEqual([
      "1. Carlos Silva (pai)",
      "2. Ana Silva (tia)",
    ]);
    expect(sectionsText(doc)).toContain("Até 31 de dezembro de 2027");
  });

  it("lista vazia vira lacuna", () => {
    const doc = buildDocument("permissao-saida", ctx(), {
      authorizedPersons: [],
    });
    const section = doc.sections.find((s) => s.items);
    expect(section?.items).toEqual([GAP]);
  });
});

describe("renovação", () => {
  it("sem histórico, declara que nenhuma renovação foi registrada", () => {
    const doc = buildDocument("renovacao", ctx());
    const text = sectionsText(doc);
    expect(text).toContain("Não há renovação registrada");
    expect(text).toContain("tela do aluno");
  });

  it("com histórico, mostra a última renovação e o novo término", () => {
    const doc = buildDocument(
      "renovacao",
      ctx({
        student: {
          ...student,
          contractRenewals: [
            {
              renewedAt: "2027-05-20",
              durationMonths: 6,
              previousEndDate: "2027-06-12",
              newEndDate: "2027-12-12",
            },
          ],
        },
      })
    );
    const text = sectionsText(doc);
    expect(text).toContain("20 de maio de 2027");
    expect(text).toContain("12/12/2027");
    expect(text).not.toContain("Não há renovação registrada");
  });
});

describe("rescisão", () => {
  it("com pendências, lista os valores em aberto", () => {
    const doc = buildDocument(
      "rescisao",
      ctx({
        student: {
          ...student,
          supportStartDate: "2026-09-01",
          contractStartDate: "2026-09-01",
        },
        payments: [
          payment({ id: "pag-nov", month: 11, dueDate: "2026-11-10" }),
        ],
      }),
      { terminationDate: "2026-12-13", terminationReason: "Mudança de cidade" }
    );
    const text = sectionsText(doc);
    expect(text).toContain("Mudança de cidade");
    expect(text).toContain("permanecem devidas");
    expect(tableOf(doc)).toBeDefined();
    expect(text).toContain("dezembro de 2026");
  });

  it("sem pendências, declara a quitação", () => {
    const doc = buildDocument("rescisao", ctx());
    const text = sectionsText(doc);
    expect(tableOf(doc)).toBeUndefined();
    expect(text).toContain("quitadas");
    expect(text).toContain("Não constam mensalidades em aberto");
  });

  it("usa a data e o motivo registrados no contrato", () => {
    const doc = buildDocument(
      "rescisao",
      ctx({
        student: {
          ...student,
          contractTerminatedAt: "2026-12-01",
          contractTerminationReason: "Solicitação do responsável",
        },
      })
    );
    const text = sectionsText(doc);
    expect(text).toContain("1 de dezembro de 2026");
    expect(text).toContain("Solicitação do responsável");
  });
});

describe("tabelas de preços nos documentos", () => {
  const planStudent: StudentProps = {
    ...student,
    supportStartDate: "2027-01-05",
    contractStartDate: "2027-01-05",
    contractDurationMonths: 7,
    monthlyPaymentCents: 14000,
    educationLevel: "Educação Infantil",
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
  };

  it("contrato inclui o plano contratado, a tabela e as cláusulas editáveis", () => {
    const doc = buildDocument("contrato", ctx({ student: planStudent }));
    const text = sectionsText(doc);
    expect(text).toContain("Plano contratado");
    expect(text).toContain("Educação Infantil");
    expect(text).toContain("1º semestre");
    expect(text).toContain("R$ 140,00");
    expect(text).toContain("R$ 120,00"); // com desconto de pontualidade
    expect(text).toContain("Regras comerciais");
    expect(text).toContain("desconto de pontualidade");
    expect(text).not.toContain(GAP);
  });

  it("tabela completa do nível com a faixa contratada destacada e rescisão referenciando a tabela", () => {
    const doc = buildDocument("contrato", ctx({ student: planStudent }));
    const section = doc.sections.find((s) => s.heading === "Plano contratado")!;
    const table = section.table!;

    // Tabela completa da EI no 1º semestre: 1–7 meses, com a
    // coluna de pagamento em dia (R$ 20 a menos em cada faixa).
    expect(table.headers).toEqual(["Duração", "Mensalidade", "Pagamento em dia"]);
    expect(table.rows).toHaveLength(7);
    expect(table.rows[0]).toEqual([
      "1 mês",
      formatCents(20000),
      formatCents(18000),
    ]);
    expect(table.rows[6]).toEqual([
      "7 meses (contratado)",
      formatCents(14000),
      formatCents(12000),
    ]);
    expect(table.highlightRowIndex).toBe(6);

    const text = sectionsText(doc);
    // Cláusula de rescisão amarrada à tabela do contrato.
    expect(text).toContain(
      "recalculado conforme a tabela de preços do plano contratado constante neste contrato"
    );
    // Pré-matrícula: vigência futura explicitada no documento.
    expect(text).toContain("Trata-se de pré-matrícula");
    expect(text).toContain("5 de janeiro de 2027");
  });

  it("contrato sem configuração de preços mostra lacuna nas cláusulas", () => {
    const doc = buildDocument(
      "contrato",
      ctx({ student: planStudent, pricing: null })
    );
    expect(sectionsText(doc)).toContain(GAP);
  });

  it("matrícula mostra o plano e o nível", () => {
    const doc = buildDocument("matricula", ctx({ student: planStudent }));
    const text = sectionsText(doc);
    expect(text).toContain("Educação Infantil");
    expect(text).toContain("1º semestre");
  });

  it("rescisão antecipada mostra o demonstrativo do acerto de R$ 120", () => {
    const doc = buildDocument(
      "rescisao",
      ctx({
        student: {
          ...planStudent,
          contractTerminatedAt: "2027-03-20",
        },
        payments: [
          payment({
            id: "acerto-1",
            month: 4,
            year: 2027,
            dueDay: 10,
            dueDate: "2027-04-10",
            expectedValueCents: 12000,
            kind: "acerto-rescisao",
            label: "Acerto de rescisão",
            settlement: {
              terminationDate: "2027-03-20",
              usedMonths: 3,
              contractedMonths: 7,
              usedMonthlyCents: 18000,
              chargedMonthlyCents: 14000,
              monthlyDifferenceCents: 4000,
            },
          }),
        ],
      })
    );
    const text = sectionsText(doc);
    expect(text).toContain("Recálculo do período utilizado");
    expect(text).toContain("R$ 180,00");
    expect(text).toContain("R$ 120,00");
    expect(text).toContain("acerto de rescisão");
  });

  it("rescisão com percentual registra a regra e o demonstrativo no termo", () => {
    const doc = buildDocument(
      "rescisao",
      ctx({
        student: {
          ...planStudent,
          contractTerminatedAt: "2027-03-20",
          contractTerminationFee: {
            rule: "percentual-restante",
            amountCents: 5600,
            earlyTermination: true,
            usedMonths: 3,
            contractedMonths: 7,
            remainingMonths: 4,
            remainingValueCents: 56000,
            chargedMonthlyCents: 14000,
            usedMonthlyCents: null,
            monthlyDifferenceCents: null,
            fixedCents: null,
            percentBps: 1000,
            manualCents: null,
          },
        },
        payments: [
          payment({
            id: "taxa-1",
            month: 4,
            year: 2027,
            dueDay: 10,
            dueDate: "2027-04-10",
            expectedValueCents: 5600,
            kind: "acerto-rescisao",
            label: "Taxa de cancelamento",
            settlement: {
              terminationDate: "2027-03-20",
              usedMonths: 3,
              contractedMonths: 7,
              usedMonthlyCents: 0,
              chargedMonthlyCents: 14000,
              monthlyDifferenceCents: 0,
              rule: "percentual-restante",
              amountCents: 5600,
              remainingMonths: 4,
              remainingValueCents: 56000,
              percentBps: 1000,
            },
          }),
        ],
      })
    );
    const text = sectionsText(doc);
    expect(text).toContain("Percentual sobre o valor restante do contrato");
    expect(text).toContain("R$ 560,00");
    expect(text).toContain("10%");
    expect(text).toContain("R$ 56,00");
    expect(text).toContain("Vencimento da taxa");
  });

  it("rescisão sem taxa declara que nenhum valor é devido", () => {
    const doc = buildDocument(
      "rescisao",
      ctx({
        student: {
          ...planStudent,
          contractTerminatedAt: "2027-03-20",
          contractTerminationFee: {
            rule: "sem-taxa",
            amountCents: 0,
            earlyTermination: true,
            usedMonths: 3,
            contractedMonths: 7,
            remainingMonths: 4,
            remainingValueCents: 56000,
            chargedMonthlyCents: 14000,
            usedMonthlyCents: null,
            monthlyDifferenceCents: null,
            fixedCents: null,
            percentBps: null,
            manualCents: null,
          },
        },
        payments: [],
      })
    );
    const text = sectionsText(doc);
    expect(text).toContain("Sem taxa de cancelamento");
    expect(text).toContain("nenhum valor é devido");
  });

  it("recibo mostra a forma de pagamento registrada", () => {
    const doc = buildDocument(
      "recibo",
      ctx({
        student: planStudent,
        payments: [
          payment({
            id: "pag-fev",
            month: 2,
            year: 2027,
            dueDate: "2027-02-10",
            expectedValueCents: 14000,
            status: "paid",
            paidValueCents: 14000,
            paidAtDate: "2027-02-10",
            paymentMethod: "transferencia",
          }),
        ],
      })
    );
    expect(sectionsText(doc)).toContain("Transferência");
  });

  it("recibo mostra o desconto de pontualidade concedido", () => {
    const doc = buildDocument(
      "recibo",
      ctx({
        student: planStudent,
        payments: [
          payment({
            id: "pag-jan",
            month: 1,
            year: 2027,
            dueDate: "2027-01-10",
            expectedValueCents: 14000,
            status: "paid",
            paidValueCents: 12000,
            paidAtDate: "2027-01-09",
            discountCents: 2000,
          }),
        ],
      })
    );
    const text = sectionsText(doc);
    expect(text).toContain("Desconto de pontualidade");
    expect(text).toContain("R$ 20,00");
    expect(text).toContain(amountInWords(12000));
  });
});

describe("parcelas do semestre e descontos promocionais", () => {
  const parcelasStudent: StudentProps = {
    ...student,
    supportStartDate: "2026-01-18",
    monthlyPaymentCents: 14000,
    paymentDay: 18,
    contractDurationMonths: 7,
    contractStartDate: "2026-01-18",
    contractBillingMode: "parcelas-semestre",
    contractSemester: {
      name: "1º semestre",
      startDate: "2026-01-18",
      endDate: "2026-07-15",
      note: "Julho: aulas até 15/07; após essa data, colônia de férias.",
    },
    contractInstallments: 7,
    contractEntryKind: "entrante",
    promotionalDiscounts: [
      {
        id: "promo-1",
        description: "Promoção matrícula antecipada",
        kind: "fixed",
        fixedCents: 1000,
        scope: { type: "all" },
        active: true,
      },
    ],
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
  };

  it("contrato mostra calendário letivo, cronograma de parcelas e descontos concedidos", () => {
    const doc = buildDocument("contrato", ctx({ student: parcelasStudent }));
    const text = sectionsText(doc);
    expect(text).toContain("1º semestre");
    expect(text).toContain("colônia de férias");
    expect(text).toContain("Parcela 1 de 7");
    expect(text).toContain("Parcela 7 de 7");
    // Valor líquido com o promocional de R$ 10 em todas.
    expect(text).toContain("R$ 130,00");
    expect(text).toContain("Promoção matrícula antecipada");
    expect(text).toContain("Descontos concedidos");
  });

  it("vigência fala em parcelas com término no fim das aulas, sem 'mensalidade'", () => {
    const doc = buildDocument("contrato", ctx({ student: parcelasStudent }));
    const text = sectionsText(doc);
    expect(text).toContain(
      "com término no fim das aulas do semestre, em 15 de julho de 2026, totalizando 7 parcelas"
    );
    expect(text).toContain("Valor da parcela");
    expect(text).toContain(
      "As parcelas são devidas mensalmente dentro do período letivo"
    );
    expect(text).toContain("Efetuar o pagamento da parcela");
    expect(text).toContain("pagamento das parcelas referentes aos meses");
    expect(text).not.toContain("Mensalidade do plano");
    expect(text.toLowerCase()).not.toContain("mensalidade");
  });

  it("pré-matrícula em parcelas não fala em mensalidades devidas", () => {
    const future: StudentProps = {
      ...parcelasStudent,
      supportStartDate: "2027-01-18",
      contractStartDate: "2027-01-18",
      contractSemester: {
        name: "1º semestre",
        startDate: "2027-01-18",
        endDate: "2027-07-15",
        note: "Julho: aulas até 15/07; após essa data, colônia de férias.",
      },
    };
    const doc = buildDocument("contrato", ctx({ student: future }));
    const text = sectionsText(doc);
    expect(text).toContain("não havendo parcelas devidas antes dela");
    expect(text).not.toContain("mensalidades devidas");
  });

  it("término do documento segue o calendário configurado (15/07 → 16/07)", () => {
    const future: StudentProps = {
      ...parcelasStudent,
      supportStartDate: "2027-01-18",
      contractStartDate: "2027-01-18",
      contractSemester: {
        name: "1º semestre",
        startDate: "2027-01-18",
        endDate: "2027-07-15",
        note: "Julho: aulas até 15/07; após essa data, colônia de férias.",
      },
    };
    const pricing = defaultPricingSettings("dono-1", 2027);
    pricing.billingMode = "parcelas-semestre";
    pricing.semesters = pricing.semesters.map((semester) =>
      semester.name === "1º semestre"
        ? { ...semester, startDate: "2027-01-18", endDate: "2027-07-16" }
        : semester
    );
    const doc = buildDocument(
      "contrato",
      ctx({ student: future, pricing })
    );
    const text = sectionsText(doc);
    expect(text).toContain(
      "com término no fim das aulas do semestre, em 16 de julho de 2027, totalizando 7 parcelas"
    );
    expect(text).toContain("Parcela 7 de 7");
    expect(text).not.toContain("17 de agosto");
  });

  it("recibo discrimina desconto promocional e de pontualidade", () => {
    const doc = buildDocument(
      "recibo",
      ctx({
        student: parcelasStudent,
        payments: [
          payment({
            id: "pag-jan",
            month: 1,
            year: 2026,
            dueDay: 18,
            dueDate: "2026-01-18",
            expectedValueCents: 14000,
            status: "paid",
            paidValueCents: 11000,
            paidAtDate: "2026-01-18",
            discountCents: 2000,
            promoDiscountCents: 1000,
            promoDiscountsApplied: [
              {
                description: "Promoção matrícula antecipada",
                amountCents: 1000,
              },
            ],
            installmentIndex: 1,
            installmentTotal: 7,
          }),
        ],
      })
    );
    const text = sectionsText(doc);
    expect(text).toContain("Parcela 1 de 7");
    expect(text).toContain("Valor da parcela");
    expect(text).toContain("R$ 140,00");
    expect(text).toContain("Desconto — Promoção matrícula antecipada");
    expect(text).toContain("R$ 10,00");
    expect(text).toContain("Desconto de pontualidade");
    expect(text).toContain("R$ 20,00");
    expect(text).toContain(amountInWords(11000));
  });
});
