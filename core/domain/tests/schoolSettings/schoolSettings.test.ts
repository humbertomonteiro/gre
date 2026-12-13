import {
  EMPTY_SCHOOL_SETTINGS,
  missingSchoolSettingsFields,
  normalizeSchoolSettings,
  SchoolSettings,
} from "../../../types/entities/schoolSettingsTypes";

describe("normalizeSchoolSettings", () => {
  it("apara espaços de todos os campos de texto", () => {
    const result = normalizeSchoolSettings(
      {
        schoolName: "  Reforço Escolar Formando Futuros  ",
        legalResponsible: "  Maria Silva ",
        documentId: " 123.456.789-00 ",
        address: " Rua A, 100 ",
        phone: " (85) 99999-9999 ",
        city: " Fortaleza ",
      },
      "user-1"
    );

    expect(result.schoolName).toBe("Reforço Escolar Formando Futuros");
    expect(result.legalResponsible).toBe("Maria Silva");
    expect(result.documentId).toBe("123.456.789-00");
    expect(result.address).toBe("Rua A, 100");
    expect(result.phone).toBe("(85) 99999-9999");
    expect(result.city).toBe("Fortaleza");
    expect(result.userId).toBe("user-1");
  });

  it("coloca a UF em maiúsculas e trunca em 2 letras", () => {
    expect(normalizeSchoolSettings({ state: "ce" }, "u").state).toBe("CE");
    expect(normalizeSchoolSettings({ state: " ceará " }, "u").state).toBe(
      "CE"
    );
    expect(normalizeSchoolSettings({ state: "SP" }, "u").state).toBe("SP");
  });

  it("coloca o e-mail em minúsculas e aparado", () => {
    const result = normalizeSchoolSettings(
      { email: "  Contato@Escola.COM.br " },
      "u"
    );
    expect(result.email).toBe("contato@escola.com.br");
  });

  it("entrada nula ou indefinida vira configuração vazia com o userId", () => {
    const fromNull = normalizeSchoolSettings(null, "user-9");
    expect(fromNull).toEqual({
      userId: "user-9",
      ...EMPTY_SCHOOL_SETTINGS,
      updatedAt: undefined,
    });

    const fromUndefined = normalizeSchoolSettings(undefined, "user-9");
    expect(fromUndefined.userId).toBe("user-9");
    expect(fromUndefined.schoolName).toBe("");
    expect(fromUndefined.state).toBe("");
  });

  it("valores não-texto viram string vazia e updatedAt é preservado", () => {
    const updatedAt = new Date("2026-12-13T10:00:00.000Z");
    const result = normalizeSchoolSettings(
      {
        schoolName: 42 as unknown as string,
        updatedAt,
      },
      "u"
    );
    expect(result.schoolName).toBe("");
    expect(result.updatedAt).toBe(updatedAt);
  });
});

describe("missingSchoolSettingsFields", () => {
  const complete: SchoolSettings = {
    userId: "user-1",
    schoolName: "Reforço Escolar Formando Futuros",
    legalResponsible: "Maria Silva",
    documentId: "",
    address: "",
    phone: "",
    email: "",
    city: "Fortaleza",
    state: "CE",
  };

  it("configuração ausente lista os três campos principais", () => {
    expect(missingSchoolSettingsFields(null)).toEqual([
      "nome da escola",
      "responsável legal",
      "cidade",
    ]);
  });

  it("configuração completa não falta nada", () => {
    expect(missingSchoolSettingsFields(complete)).toEqual([]);
  });

  it("lista apenas os campos principais vazios", () => {
    expect(
      missingSchoolSettingsFields({ ...complete, city: "" })
    ).toEqual(["cidade"]);
    expect(
      missingSchoolSettingsFields({
        ...complete,
        schoolName: "",
        legalResponsible: "",
      })
    ).toEqual(["nome da escola", "responsável legal"]);
  });

  it("campos secundários vazios não contam como falta", () => {
    expect(
      missingSchoolSettingsFields({
        ...complete,
        documentId: "",
        address: "",
        phone: "",
        email: "",
        state: "",
      })
    ).toEqual([]);
  });
});
