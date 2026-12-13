import {
  dataConsentStatus,
  isDataConsentPending,
  PRIVACY_POLICY_VERSION,
} from "../../../application/privacy/privacyPolicy";

describe("privacyPolicy (consentimento de tratamento)", () => {
  it("ausente = pendente", () => {
    expect(dataConsentStatus(undefined)).toBe("pending");
    expect(dataConsentStatus(null)).toBe("pending");
    expect(isDataConsentPending(undefined)).toBe(true);
  });

  it("concedido na versão atual = granted", () => {
    const consent = { granted: true, policyVersion: PRIVACY_POLICY_VERSION };
    expect(dataConsentStatus(consent)).toBe("granted");
    expect(isDataConsentPending(consent)).toBe(false);
  });

  it("concedido em versão anterior = outdated (reconsentimento pendente)", () => {
    const consent = { granted: true, policyVersion: "2026-01-01" };
    expect(dataConsentStatus(consent)).toBe("outdated");
    expect(isDataConsentPending(consent)).toBe(true);
  });

  it("concedido sem versão registrada = outdated", () => {
    expect(dataConsentStatus({ granted: true })).toBe("outdated");
  });

  it("revogado = revoked (não é pendência de coleta)", () => {
    const consent = { granted: false, policyVersion: PRIVACY_POLICY_VERSION };
    expect(dataConsentStatus(consent)).toBe("revoked");
    expect(isDataConsentPending(consent)).toBe(false);
  });
});
