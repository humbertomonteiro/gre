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
