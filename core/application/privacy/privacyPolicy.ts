import type { GuardianDataConsent } from "../../types/entities";

/**
 * Versão vigente da Política de Privacidade (data de publicação).
 * Consentimentos registrados com versão menor são tratados como
 * pendentes de reconsentimento (LGPD): o sistema sinaliza, mas não
 * apaga dados por isso.
 */
export const PRIVACY_POLICY_VERSION = "2026-12-13";

export type DataConsentStatus =
  | "granted" // consentimento vigente na versão atual da política
  | "outdated" // consentiu, mas numa versão anterior da política
  | "revoked" // consentimento revogado pelo responsável
  | "pending"; // nenhum consentimento registrado

/**
 * Estado do consentimento de tratamento de dados do aluno.
 * Versões são datas ISO ("AAAA-MM-DD"), comparáveis como texto.
 */
export function dataConsentStatus(
  consent: GuardianDataConsent | null | undefined,
  currentVersion: string = PRIVACY_POLICY_VERSION
): DataConsentStatus {
  if (!consent) return "pending";
  if (!consent.granted) return "revoked";
  if (!consent.policyVersion || consent.policyVersion < currentVersion) {
    return "outdated";
  }
  return "granted";
}

/** Pendente = precisa (re)coletar o consentimento (ausente ou desatualizado). */
export function isDataConsentPending(
  consent: GuardianDataConsent | null | undefined,
  currentVersion: string = PRIVACY_POLICY_VERSION
): boolean {
  const status = dataConsentStatus(consent, currentVersion);
  return status === "pending" || status === "outdated";
}
