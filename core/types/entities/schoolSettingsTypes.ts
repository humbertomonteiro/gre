/**
 * Configuração da escola (do reforço) usada nos documentos gerados
 * para o aluno (contrato, recibos, notificações...). Um documento
 * por dono em `schoolSettings/{uid}` — sem segredos. Campos
 * ausentes viram lacunas sublinhadas nos documentos, para
 * preenchimento manual; o sistema nunca inventa esses dados.
 */
export interface SchoolSettings {
  /** UID do dono (igual ao id do documento). */
  userId: string;
  /** Nome da escola/reforço (ex.: "Reforço Escolar Formando Futuros"). */
  schoolName: string;
  /** Responsável legal pela escola. */
  legalResponsible: string;
  /** CPF ou CNPJ da escola/responsável. */
  documentId: string;
  address: string;
  phone: string;
  email: string;
  /** Cidade (usada no local de assinatura e no foro do contrato). */
  city: string;
  /** UF (2 letras). */
  state: string;
  updatedAt?: Date;
}

export const EMPTY_SCHOOL_SETTINGS: Omit<SchoolSettings, "userId"> = {
  schoolName: "",
  legalResponsible: "",
  documentId: "",
  address: "",
  phone: "",
  email: "",
  city: "",
  state: "",
};

/** Normaliza uma entrada qualquer para SchoolSettings (strings aparadas). */
export function normalizeSchoolSettings(
  input: Partial<SchoolSettings> | null | undefined,
  userId: string
): SchoolSettings {
  const text = (value: unknown) =>
    typeof value === "string" ? value.trim() : "";
  return {
    userId,
    schoolName: text(input?.schoolName),
    legalResponsible: text(input?.legalResponsible),
    documentId: text(input?.documentId),
    address: text(input?.address),
    phone: text(input?.phone),
    email: text(input?.email).toLowerCase(),
    city: text(input?.city),
    state: text(input?.state).toUpperCase().slice(0, 2),
    updatedAt: input?.updatedAt,
  };
}

/** Campos mínimos para os documentos saírem sem lacunas principais. */
export function missingSchoolSettingsFields(
  settings: SchoolSettings | null
): string[] {
  if (!settings) return ["nome da escola", "responsável legal", "cidade"];
  const missing: string[] = [];
  if (!settings.schoolName) missing.push("nome da escola");
  if (!settings.legalResponsible) missing.push("responsável legal");
  if (!settings.city) missing.push("cidade");
  return missing;
}
