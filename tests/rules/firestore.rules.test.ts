import { readFileSync } from "fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";

const PROJECT_ID = "demo-gre";
const OWNER = "professor-1";
const OTHER = "professor-2";

const DATA_COLLECTIONS = [
  "students",
  "class",
  "repositories",
  "notes",
  "monthlyPayments",
] as const;

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync("firestore.rules", "utf8"),
      host: "127.0.0.1",
      // Porta configurável para rodar suítes em paralelo (worktrees).
      port: Number(process.env.FIRESTORE_EMULATOR_PORT ?? 8080),
    },
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

function ownerDb() {
  return testEnv.authenticatedContext(OWNER).firestore();
}

function otherDb() {
  return testEnv.authenticatedContext(OTHER).firestore();
}

function anonDb() {
  return testEnv.unauthenticatedContext().firestore();
}

async function seedDoc(collectionName: string, id: string, userId: string) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), collectionName, id), {
      userId,
      name: "Documento de teste",
    });
  });
}

describe("users/{uid}", () => {
  it("dono cria, lê, atualiza e apaga o próprio perfil", async () => {
    const db = ownerDb();
    const ref = doc(db, "users", OWNER);

    await assertSucceeds(
      setDoc(ref, { name: "Professor Um", email: "um@exemplo.com" })
    );
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(updateDoc(ref, { name: "Professor Um Silva" }));
    await assertSucceeds(deleteDoc(ref));
  });

  it("rejeita perfil com passwordHash", async () => {
    const db = ownerDb();
    await assertFails(
      setDoc(doc(db, "users", OWNER), {
        name: "Professor Um",
        email: "um@exemplo.com",
        passwordHash: "hash-legado",
      })
    );
  });

  it("outro usuário não lê nem escreve o perfil alheio", async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "users", OWNER), {
        name: "Professor Um",
        email: "um@exemplo.com",
      });
    });

    const db = otherDb();
    await assertFails(getDoc(doc(db, "users", OWNER)));
    await assertFails(
      setDoc(doc(db, "users", OWNER), {
        name: "Invasor",
        email: "invasor@exemplo.com",
      })
    );
    await assertFails(deleteDoc(doc(db, "users", OWNER)));
  });

  it("não autenticado não acessa perfis", async () => {
    const db = anonDb();
    await assertFails(getDoc(doc(db, "users", OWNER)));
    await assertFails(
      setDoc(doc(db, "users", OWNER), {
        name: "Anônimo",
        email: "anon@exemplo.com",
      })
    );
  });

  it("listagem de perfis é negada até para o dono", async () => {
    const db = ownerDb();
    await assertFails(getDocs(collection(db, "users")));
  });
});

describe.each(DATA_COLLECTIONS)("coleção %s", (collectionName) => {
  it("dono cria, lê, lista escopado, atualiza e apaga", async () => {
    const db = ownerDb();
    const ref = doc(db, collectionName, "doc-1");

    await assertSucceeds(setDoc(ref, { userId: OWNER, name: "Meu dado" }));
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(
      getDocs(
        query(
          collection(db, collectionName),
          where("userId", "==", OWNER)
        )
      )
    );
    await assertSucceeds(updateDoc(ref, { name: "Meu dado atualizado" }));
    await assertSucceeds(deleteDoc(ref));
  });

  it("outro usuário não lê, lista, atualiza nem apaga", async () => {
    await seedDoc(collectionName, "doc-1", OWNER);
    const db = otherDb();
    const ref = doc(db, collectionName, "doc-1");

    await assertFails(getDoc(ref));
    await assertFails(getDocs(collection(db, collectionName)));
    await assertFails(updateDoc(ref, { name: "Adulterado" }));
    await assertFails(deleteDoc(ref));
  });

  it("não autenticado não acessa", async () => {
    await seedDoc(collectionName, "doc-1", OWNER);
    const db = anonDb();

    await assertFails(getDoc(doc(db, collectionName, "doc-1")));
    await assertFails(getDocs(collection(db, collectionName)));
    await assertFails(
      setDoc(doc(db, collectionName, "doc-2"), { userId: OWNER })
    );
  });

  it("criar documento em nome de outro dono é negado", async () => {
    const db = ownerDb();
    await assertFails(
      setDoc(doc(db, collectionName, "doc-x"), { userId: OTHER, name: "X" })
    );
  });

  it("trocar o dono numa atualização é negado", async () => {
    await seedDoc(collectionName, "doc-1", OWNER);
    const db = ownerDb();
    await assertFails(
      updateDoc(doc(db, collectionName, "doc-1"), { userId: OTHER })
    );
  });

  it("documento inexistente devolve 'não existe', sem erro de permissão", async () => {
    const db = ownerDb();
    const snap = await assertSucceeds(
      getDoc(doc(db, collectionName, "nao-existe"))
    );
    expect(snap.exists()).toBe(false);
  });
});

describe("whatsappSettings/{uid}", () => {
  const validSettings = {
    userId: OWNER,
    phoneNumberId: "1234567890",
    wabaId: "9876543210",
    enabled: true,
  };

  it("dono cria, lê, atualiza e apaga a própria configuração", async () => {
    const db = ownerDb();
    const ref = doc(db, "whatsappSettings", OWNER);

    await assertSucceeds(setDoc(ref, validSettings));
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(updateDoc(ref, { enabled: false }));
    await assertSucceeds(deleteDoc(ref));
  });

  it("outro usuário não lê nem escreve a configuração alheia", async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(
        doc(context.firestore(), "whatsappSettings", OWNER),
        validSettings
      );
    });
    const db = otherDb();
    const ref = doc(db, "whatsappSettings", OWNER);

    await assertFails(getDoc(ref));
    await assertFails(updateDoc(ref, { enabled: false }));
    await assertFails(deleteDoc(ref));
    await assertFails(
      setDoc(doc(db, "whatsappSettings", OTHER), {
        ...validSettings,
        userId: OWNER,
      })
    );
  });

  it("não autenticado não acessa", async () => {
    const db = anonDb();

    await assertFails(getDoc(doc(db, "whatsappSettings", OWNER)));
    await assertFails(setDoc(doc(db, "whatsappSettings", OWNER), validSettings));
  });

  it("gravar token de acesso é negado (token vive só no servidor)", async () => {
    const db = ownerDb();
    const ref = doc(db, "whatsappSettings", OWNER);

    await assertFails(setDoc(ref, { ...validSettings, accessToken: "x" }));
    await assertFails(setDoc(ref, { ...validSettings, token: "x" }));

    await assertSucceeds(setDoc(ref, validSettings));
    await assertFails(updateDoc(ref, { accessToken: "x" }));
  });

  it("listagem de configurações é negada", async () => {
    const db = ownerDb();
    await assertFails(getDocs(collection(db, "whatsappSettings")));
  });
});

describe("financeSettings/{uid}", () => {
  const validFinance = {
    userId: OWNER,
    lateFeeMode: "percent",
    lateFeePercentBps: 200,
    lateFeeFixedCents: 2000,
  };

  it("dono cria, lê, atualiza e apaga a própria configuração financeira", async () => {
    const db = ownerDb();
    const ref = doc(db, "financeSettings", OWNER);

    await assertSucceeds(setDoc(ref, validFinance));
    await assertSucceeds(getDoc(ref));
    await assertSucceeds(
      setDoc(ref, { ...validFinance, lateFeeMode: "fixed", lateFeeFixedCents: 1500 }, { merge: true })
    );
    await assertSucceeds(deleteDoc(ref));
  });

  it("outro usuário e anônimo não acessam a configuração financeira alheia", async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "financeSettings", OWNER), validFinance);
    });

    await assertFails(getDoc(doc(otherDb(), "financeSettings", OWNER)));
    await assertFails(
      setDoc(doc(otherDb(), "financeSettings", OWNER), validFinance)
    );
    await assertFails(getDoc(doc(anonDb(), "financeSettings", OWNER)));
    await assertFails(getDocs(collection(ownerDb(), "financeSettings")));
  });

  it("regra de cancelamento válida é aceita; fora do formato é negada", async () => {
    const db = ownerDb();
    const ref = doc(db, "financeSettings", OWNER);

    await assertSucceeds(
      setDoc(ref, {
        ...validFinance,
        cancellationMode: "percentual-restante",
        cancellationPercentBps: 1000,
        cancellationFixedCents: 10000,
      })
    );
    await assertFails(
      setDoc(ref, { ...validFinance, cancellationMode: "multa" })
    );
    await assertFails(
      setDoc(ref, { ...validFinance, cancellationPercentBps: 10001 })
    );
    await assertFails(
      setDoc(ref, { ...validFinance, cancellationFixedCents: -1 })
    );
  });

  it("multa fora do formato é negada (modo, percentual e centavos)", async () => {
    const db = ownerDb();
    const ref = doc(db, "financeSettings", OWNER);

    await assertFails(setDoc(ref, { ...validFinance, lateFeeMode: "juros" }));
    await assertFails(setDoc(ref, { ...validFinance, lateFeePercentBps: 10001 }));
    await assertFails(setDoc(ref, { ...validFinance, lateFeePercentBps: 2.5 }));
    await assertFails(setDoc(ref, { ...validFinance, lateFeeFixedCents: -1 }));
    await assertFails(setDoc(ref, { ...validFinance, userId: OTHER }));
  });
});

describe("centavos inteiros e datas civis", () => {
  it("aluno com monthlyPaymentCents válido e datas civis é aceito", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "students", "aluno-1"), {
        userId: OWNER,
        monthlyPaymentCents: 20000,
        monthlyPayment: 200,
        birthDate: "2015-06-10",
        supportStartDate: "2024-01-01",
      })
    );
  });

  it("pré-matrícula: início e contrato futuros são aceitos (só o formato é validado)", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "students", "aluno-2027"), {
        userId: OWNER,
        monthlyPaymentCents: 14000,
        monthlyPayment: 140,
        birthDate: "2019-06-10",
        supportStartDate: "2027-01-05",
        contractStartDate: "2027-01-05",
        contractEndDate: "2027-08-04",
        contractDurationMonths: 7,
      })
    );
  });

  it("aluno legado (decimal + timestamp) continua aceito na transição", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "students", "aluno-legado"), {
        userId: OWNER,
        monthlyPayment: 199.9,
        birthDate: new Date("2015-06-10T00:00:00Z"),
        supportStartDate: new Date("2024-01-01T00:00:00Z"),
      })
    );
  });

  it("monthlyPaymentCents fracionário, zero ou negativo é negado", async () => {
    const db = ownerDb();
    for (const bad of [200.5, 0, -100, "20000"]) {
      await assertFails(
        setDoc(doc(db, "students", `aluno-${String(bad)}`), {
          userId: OWNER,
          monthlyPaymentCents: bad,
        })
      );
    }
  });

  it("birthDate em formato inválido é negado", async () => {
    const db = ownerDb();
    await assertFails(
      setDoc(doc(db, "students", "aluno-data"), {
        userId: OWNER,
        monthlyPaymentCents: 20000,
        birthDate: "10/06/2015",
      })
    );
  });

  it("mensalidade com centavos e dueDate civil é aceita", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "monthlyPayments", "mp-1"), {
        userId: OWNER,
        expectedValueCents: 20000,
        paidValueCents: 0,
        dueDate: "2026-03-10",
        paidAtDate: "2026-03-12",
        overdueSinceDate: "2026-03-10",
      })
    );
  });

  it("mensalidade com expectedValueCents inválido ou dueDate inválida é negada", async () => {
    const db = ownerDb();
    await assertFails(
      setDoc(doc(db, "monthlyPayments", "mp-2"), {
        userId: OWNER,
        expectedValueCents: 0,
      })
    );
    await assertFails(
      setDoc(doc(db, "monthlyPayments", "mp-3"), {
        userId: OWNER,
        expectedValueCents: 20000,
        paidValueCents: -1,
      })
    );
    await assertFails(
      setDoc(doc(db, "monthlyPayments", "mp-4"), {
        userId: OWNER,
        expectedValueCents: 20000,
        dueDate: "10/03/2026",
      })
    );
  });

  it("transação com valueCents válido e data civil é aceita; inválida é negada", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "repositories", "tx-1"), {
        userId: OWNER,
        valueCents: 12345,
        value: 123.45,
        date: "2026-03-15",
      })
    );
    await assertFails(
      setDoc(doc(db, "repositories", "tx-2"), {
        userId: OWNER,
        valueCents: 12.5,
        date: "2026-03-15",
      })
    );
    await assertFails(
      setDoc(doc(db, "repositories", "tx-3"), {
        userId: OWNER,
        valueCents: 12345,
        date: 20260315,
      })
    );
  });

  it("atualizar documento legado sem tocar nos campos novos continua permitido", async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "students", "aluno-antigo"), {
        userId: OWNER,
        name: "Aluno Antigo",
        monthlyPayment: 200,
        birthDate: new Date("2015-06-10T00:00:00Z"),
      });
    });
    const db = ownerDb();
    await assertSucceeds(
      updateDoc(doc(db, "students", "aluno-antigo"), { name: "Aluno Renomeado" })
    );
  });
});

describe("contrato do aluno", () => {
  it("aluno com contrato válido (6 meses) é aceito", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "students", "aluno-contrato"), {
        userId: OWNER,
        monthlyPaymentCents: 20000,
        contractDurationMonths: 6,
        contractStartDate: "2026-12-13",
        contractEndDate: "2027-06-12",
        contractStatus: "vigente",
        contractTerminatedAt: null,
        contractRenewals: [],
      })
    );
  });

  it("contrato indefinido (null) é aceito", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "students", "aluno-indefinido"), {
        userId: OWNER,
        monthlyPaymentCents: 20000,
        contractDurationMonths: null,
        contractEndDate: null,
        contractStatus: "vigente",
      })
    );
  });

  it("duração qualquer de 1 a 24 meses é aceita; fora da faixa, negada", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "students", "aluno-7meses"), {
        userId: OWNER,
        monthlyPaymentCents: 14000,
        contractDurationMonths: 7,
        educationLevel: "Educação Infantil",
        pricingPlan: {
          semesterName: "1º semestre",
          level: "Educação Infantil",
          months: 7,
          tableMonthlyCents: 14000,
          chargedMonthlyCents: 14000,
          fromTable: true,
          tiers: [{ months: 7, monthlyCents: 14000 }],
        },
      })
    );
    await assertFails(
      setDoc(doc(db, "students", "aluno-c0"), {
        userId: OWNER,
        monthlyPaymentCents: 20000,
        contractDurationMonths: 25,
      })
    );
    await assertFails(
      setDoc(doc(db, "students", "aluno-c00"), {
        userId: OWNER,
        monthlyPaymentCents: 20000,
        contractDurationMonths: 0,
      })
    );
    await assertFails(
      setDoc(doc(db, "students", "aluno-c01"), {
        userId: OWNER,
        monthlyPaymentCents: 20000,
        pricingPlan: { semesterName: "1º semestre" },
      })
    );
  });

  it("status ou datas de contrato inválidos são negados", async () => {
    const db = ownerDb();
    await assertFails(
      setDoc(doc(db, "students", "aluno-c2"), {
        userId: OWNER,
        monthlyPaymentCents: 20000,
        contractStatus: "ativo",
      })
    );
    await assertFails(
      setDoc(doc(db, "students", "aluno-c3"), {
        userId: OWNER,
        monthlyPaymentCents: 20000,
        contractStartDate: "13/12/2026",
      })
    );
    await assertFails(
      setDoc(doc(db, "students", "aluno-c4"), {
        userId: OWNER,
        monthlyPaymentCents: 20000,
        contractRenewals: "muitas",
      })
    );
  });
});

describe("desconto de pontualidade e acerto de rescisão", () => {
  const paymentBase = {
    userId: OWNER,
    studentId: "aluno-1",
    month: 1,
    year: 2027,
    dueDay: 10,
    dueDate: "2027-01-10",
    expectedValueCents: 14000,
    status: "pending",
  };

  it("pagamento com desconto válido é aceito; desconto negativo é negado", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "monthlyPayments", "pag-desconto"), {
        ...paymentBase,
        status: "paid",
        paidValueCents: 12000,
        paidAtDate: "2027-01-09",
        discountCents: 2000,
      })
    );
    await assertFails(
      setDoc(doc(db, "monthlyPayments", "pag-desconto-neg"), {
        ...paymentBase,
        discountCents: -100,
      })
    );
  });

  it("acerto de rescisão válido é aceito; kind desconhecido é negado", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "monthlyPayments", "pag-acerto"), {
        ...paymentBase,
        month: 4,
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
      })
    );
    await assertFails(
      setDoc(doc(db, "monthlyPayments", "pag-kind"), {
        ...paymentBase,
        kind: "outro",
      })
    );
  });

  it("forma de pagamento e demonstrativo da taxa são validados", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "monthlyPayments", "pag-metodo"), {
        ...paymentBase,
        status: "paid",
        paidValueCents: 14000,
        paidAtDate: "2027-01-10",
        paymentMethod: "pix",
      })
    );
    await assertFails(
      setDoc(doc(db, "monthlyPayments", "pag-metodo-invalido"), {
        ...paymentBase,
        paymentMethod: "cheque",
      })
    );
    await assertSucceeds(
      setDoc(doc(db, "monthlyPayments", "pag-taxa-percentual"), {
        ...paymentBase,
        month: 4,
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
      })
    );
    await assertFails(
      setDoc(doc(db, "monthlyPayments", "pag-taxa-regra-invalida"), {
        ...paymentBase,
        kind: "acerto-rescisao",
        settlement: {
          terminationDate: "2027-03-20",
          usedMonths: 3,
          contractedMonths: 7,
          usedMonthlyCents: 0,
          chargedMonthlyCents: 14000,
          monthlyDifferenceCents: 0,
          rule: "juros",
        },
      })
    );
  });

  it("demonstrativo da taxa no aluno é validado", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "students", "aluno-rescindido"), {
        userId: OWNER,
        monthlyPaymentCents: 14000,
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
      })
    );
    await assertFails(
      setDoc(doc(db, "students", "aluno-rescindido-invalido"), {
        userId: OWNER,
        monthlyPaymentCents: 14000,
        contractTerminationFee: { rule: "juros", amountCents: 100 },
      })
    );
  });
});

describe("pricingSettings/{uid}", () => {
  const validPricing = {
    userId: OWNER,
    onTimeDiscountCents: 2000,
    semesters: [
      {
        name: "1º semestre",
        startMonth: 1,
        endMonth: 7,
        levels: [
          {
            name: "Educação Infantil",
            tiers: [{ months: 7, monthlyCents: 14000 }],
          },
        ],
      },
    ],
    contractClauses: [{ title: "Regras comerciais", body: "Texto." }],
  };

  it("dono grava e lê as próprias tabelas", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "pricingSettings", OWNER), validPricing)
    );
    await assertSucceeds(getDoc(doc(db, "pricingSettings", OWNER)));
  });

  it("outro usuário não lê nem grava; listagem é negada", async () => {
    const db = otherDb();
    await assertFails(getDoc(doc(db, "pricingSettings", OWNER)));
    await assertFails(
      setDoc(doc(db, "pricingSettings", OWNER), {
        ...validPricing,
        userId: OTHER,
      })
    );
    await assertFails(getDocs(collection(ownerDb(), "pricingSettings")));
  });

  it("desconto negativo ou userId divergente são negados", async () => {
    const db = ownerDb();
    await assertFails(
      setDoc(doc(db, "pricingSettings", OWNER), {
        ...validPricing,
        onTimeDiscountCents: -1,
      })
    );
    await assertFails(
      setDoc(doc(db, "pricingSettings", OWNER), {
        ...validPricing,
        userId: OTHER,
      })
    );
  });
});

describe("schoolSettings/{uid}", () => {
  const validSettings = {
    userId: OWNER,
    schoolName: "Reforço Formando Futuros",
    legalResponsible: "Fernanda Santiago",
    documentId: "123.456.789-00",
    address: "Rua Exemplo, 100",
    phone: "(85) 99999-9999",
    email: "contato@exemplo.com",
    city: "Fortaleza",
    state: "CE",
  };

  it("dono grava e lê a própria configuração", async () => {
    const db = ownerDb();
    const ref = doc(db, "schoolSettings", OWNER);
    await assertSucceeds(setDoc(ref, validSettings));
    await assertSucceeds(getDoc(ref));
  });

  it("outro usuário não lê nem grava a configuração alheia", async () => {
    const db = otherDb();
    await assertFails(getDoc(doc(db, "schoolSettings", OWNER)));
    await assertFails(
      setDoc(doc(db, "schoolSettings", OWNER), validSettings)
    );
  });

  it("userId divergente do documento é negado", async () => {
    const db = ownerDb();
    await assertFails(
      setDoc(doc(db, "schoolSettings", OWNER), {
        ...validSettings,
        userId: OTHER,
      })
    );
  });

  it("campos com tipo inválido são negados", async () => {
    const db = ownerDb();
    await assertFails(
      setDoc(doc(db, "schoolSettings", OWNER), {
        ...validSettings,
        state: "Ceará",
      })
    );
    await assertFails(
      setDoc(doc(db, "schoolSettings", OWNER), {
        ...validSettings,
        schoolName: 42,
      })
    );
  });

  it("sem autenticação é negado e listagem é negada", async () => {
    const db = anonDb();
    await assertFails(getDoc(doc(db, "schoolSettings", OWNER)));
    await assertFails(getDocs(collection(ownerDb(), "schoolSettings")));
  });
});

describe("coleções desconhecidas", () => {
  it("são negadas por padrão", async () => {
    const db = ownerDb();
    await assertFails(
      setDoc(doc(db, "colecao-inventada", "doc-1"), { userId: OWNER })
    );
    await assertFails(getDocs(collection(db, "colecao-inventada")));
  });
});

describe("Área do Responsável (portal)", () => {
  const PORTAL_COLLECTIONS = [
    "portalAccessTokens",
    "portalSettings",
    "portalAccessLog",
    "portalPublications",
    "portalRateLimits",
  ] as const;

  it("coleções do portal são inacessíveis ao cliente, mesmo autenticado", async () => {
    // Semeia documentos como o servidor (Admin SDK) faria.
    await testEnv.withSecurityRulesDisabled(async (context) => {
      for (const name of PORTAL_COLLECTIONS) {
        await setDoc(doc(context.firestore(), name, "doc-1"), {
          userId: OWNER,
          tokenHash: "hash-de-teste",
        });
      }
    });

    for (const db of [ownerDb(), otherDb()]) {
      for (const name of PORTAL_COLLECTIONS) {
        await assertFails(getDoc(doc(db, name, "doc-1")));
        await assertFails(getDocs(collection(db, name)));
        await assertFails(setDoc(doc(db, name, "doc-2"), { userId: OWNER }));
        await assertFails(updateDoc(doc(db, name, "doc-1"), { enabled: true }));
        await assertFails(deleteDoc(doc(db, name, "doc-1")));
      }
    }
  });

  it("cliente sem login também não acessa o portal", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    for (const name of PORTAL_COLLECTIONS) {
      await assertFails(getDoc(doc(db, name, "doc-1")));
      await assertFails(setDoc(doc(db, name, "doc-1"), { enabled: true }));
    }
  });
});

describe("parcelas do semestre e descontos promocionais", () => {
  const parcelasStudent = {
    userId: OWNER,
    monthlyPaymentCents: 14000,
    contractDurationMonths: 7,
    contractStartDate: "2026-01-18",
    contractEndDate: "2026-07-15",
    contractStatus: "vigente",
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
  };

  it("aluno em modo parcelas com semestre e desconto válidos é aceito", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "students", "aluno-parcelas"), parcelasStudent)
    );
  });

  it("modo de cobrança, parcelas ou entrada inválidos são negados", async () => {
    const db = ownerDb();
    await assertFails(
      setDoc(doc(db, "students", "aluno-p1"), {
        ...parcelasStudent,
        contractBillingMode: "semestral",
      })
    );
    await assertFails(
      setDoc(doc(db, "students", "aluno-p2"), {
        ...parcelasStudent,
        contractInstallments: 25,
      })
    );
    await assertFails(
      setDoc(doc(db, "students", "aluno-p3"), {
        ...parcelasStudent,
        contractEntryKind: "novo",
      })
    );
    await assertFails(
      setDoc(doc(db, "students", "aluno-p4"), {
        ...parcelasStudent,
        contractSemester: {
          ...parcelasStudent.contractSemester,
          endDate: "15/07/2026",
        },
      })
    );
  });

  it("lista de descontos promocionais acima de 20 é negada", async () => {
    const db = ownerDb();
    await assertFails(
      setDoc(doc(db, "students", "aluno-p5"), {
        ...parcelasStudent,
        promotionalDiscounts: Array.from({ length: 21 }, (_, i) => ({
          id: `promo-${i}`,
          description: "Desconto",
          kind: "fixed",
          fixedCents: 100,
          scope: { type: "all" },
          active: true,
        })),
      })
    );
  });

  it("pagamento com demonstrativo promocional e parcela válidos é aceito; inválidos negados", async () => {
    const db = ownerDb();
    const payment = {
      userId: OWNER,
      studentId: "aluno-parcelas",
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
        { description: "Promoção matrícula antecipada", amountCents: 1000 },
      ],
      installmentIndex: 1,
      installmentTotal: 7,
    };
    await assertSucceeds(
      setDoc(doc(db, "monthlyPayments", "pag-parcela"), payment)
    );
    await assertFails(
      setDoc(doc(db, "monthlyPayments", "pag-p1"), {
        ...payment,
        promoDiscountCents: -100,
      })
    );
    await assertFails(
      setDoc(doc(db, "monthlyPayments", "pag-p2"), {
        ...payment,
        installmentIndex: 25,
      })
    );
  });

  it("pricingSettings aceita billingMode válido e nega desconhecido", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "pricingSettings", OWNER), {
        userId: OWNER,
        billingMode: "parcelas-semestre",
        semesters: [],
        onTimeDiscountCents: 2000,
        contractClauses: [],
      })
    );
    await assertFails(
      setDoc(doc(db, "pricingSettings", OWNER), {
        userId: OWNER,
        billingMode: "anual",
        semesters: [],
        onTimeDiscountCents: 2000,
        contractClauses: [],
      })
    );
  });
});

describe("assinatura de contrato", () => {
  it("coleções de assinatura são somente do servidor", async () => {
    for (const collectionName of [
      "contractSignatureEnvelopes",
      "contractSignatureFiles",
      "contractSignatureRateLimits",
    ]) {
      await seedDoc(collectionName, "doc-1", OWNER);
      await assertFails(getDoc(doc(ownerDb(), collectionName, "doc-1")));
      await assertFails(
        setDoc(doc(ownerDb(), collectionName, "doc-2"), { userId: OWNER })
      );
      await assertFails(getDoc(doc(anonDb(), collectionName, "doc-1")));
    }
  });

  it("aluno aceita mãe/pai de assinatura com nome e telefone limitados", async () => {
    const db = ownerDb();
    await assertSucceeds(
      setDoc(doc(db, "students", "aluno-assinatura"), {
        userId: OWNER,
        name: "João Silva",
        monthlyPaymentCents: 14000,
        birthDate: "2015-06-10",
        supportStartDate: "2027-01-18",
        contractGuardians: {
          mother: { name: "Maria Silva", phone: "85988887777" },
          father: { name: "José Silva", phone: "85977776666" },
        },
      })
    );
    await assertFails(
      setDoc(doc(db, "students", "aluno-assinatura-invalida"), {
        userId: OWNER,
        name: "João Silva",
        monthlyPaymentCents: 14000,
        birthDate: "2015-06-10",
        supportStartDate: "2027-01-18",
        contractGuardians: {
          mother: { name: "Maria Silva", phone: "x".repeat(31) },
        },
      })
    );
  });
});
