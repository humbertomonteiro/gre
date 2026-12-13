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
      port: 8080,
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

describe("coleções desconhecidas", () => {
  it("são negadas por padrão", async () => {
    const db = ownerDb();
    await assertFails(
      setDoc(doc(db, "colecao-inventada", "doc-1"), { userId: OWNER })
    );
    await assertFails(getDocs(collection(db, "colecao-inventada")));
  });
});
