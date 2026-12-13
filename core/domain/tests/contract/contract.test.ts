import {
  contractEndFor,
  contractInfoOf,
  isMonthInContract,
  normalizeContractFields,
  renewContractFields,
  terminateContractFields,
} from "../../../application/contract/contract";
import { addMonthsCivil } from "../../../application/dates/civilDate";

describe("Contrato do aluno", () => {
  it("soma meses com clamp de fim de mês", () => {
    expect(addMonthsCivil("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsCivil("2026-12-13", 6)).toBe("2027-06-13");
  });

  it("término de 6 meses é início + 6 meses − 1 dia", () => {
    expect(contractEndFor("2026-12-13", 6)).toBe("2027-06-12");
    expect(contractEndFor("2026-12-13", 12)).toBe("2027-12-12");
    expect(contractEndFor("2026-12-13", null)).toBeNull();
  });

  it("aluno antigo sem contrato é indefinido desde o início do atendimento", () => {
    const normalized = normalizeContractFields({}, "2025-03-10", "2026-12-13");
    expect(normalized.contractDurationMonths).toBeNull();
    expect(normalized.contractStartDate).toBe("2025-03-10");
    expect(normalized.contractEndDate).toBeNull();
    expect(normalized.contractStatus).toBe("vigente");
  });

  it("status vencido quando hoje passa do término", () => {
    const info = contractInfoOf(
      { contractDurationMonths: 6, contractStartDate: "2026-01-10" },
      "2026-01-10",
      "2026-08-01"
    );
    expect(info.endDate).toBe("2026-07-09");
    expect(info.status).toBe("vencido");
    expect(info.needsAttention).toBe(true);
  });

  it("avisa quando vence em até 30 dias", () => {
    const info = contractInfoOf(
      { contractDurationMonths: 6, contractStartDate: "2026-01-10" },
      "2026-01-10",
      "2026-06-20"
    );
    expect(info.status).toBe("vigente");
    expect(info.daysToEnd).toBe(19);
    expect(info.needsAttention).toBe(true);
  });

  it("mês dentro/fora do contrato de 6 meses", () => {
    const fields = {
      contractDurationMonths: 6 as const,
      contractStartDate: "2026-12-13",
    };
    expect(isMonthInContract(fields, "2026-12-13", 11, 2026)).toBe(false);
    expect(isMonthInContract(fields, "2026-12-13", 12, 2026)).toBe(true);
    // Mês do término (junho/2027) entra inteiro.
    expect(isMonthInContract(fields, "2026-12-13", 6, 2027)).toBe(true);
    expect(isMonthInContract(fields, "2026-12-13", 7, 2027)).toBe(false);
  });

  it("contrato indefinido não tem limite final", () => {
    expect(isMonthInContract({}, "2026-12-13", 1, 2030)).toBe(true);
    expect(isMonthInContract({}, "2026-12-13", 11, 2026)).toBe(false);
  });

  it("renovação vigente estende a partir do término atual", () => {
    const renewed = renewContractFields(
      { contractDurationMonths: 6, contractStartDate: "2026-12-13" },
      "2026-12-13",
      6,
      "2027-05-01"
    );
    expect(renewed.contractEndDate).toBe("2027-12-12");
    expect(renewed.contractRenewals).toHaveLength(1);
    expect(renewed.contractRenewals[0].previousEndDate).toBe("2027-06-12");
    expect(renewed.contractStatus).toBe("vigente");
    // Recalcular a partir dos campos gravados reproduz o término.
    expect(
      normalizeContractFields(renewed, "2026-12-13", "2027-05-01")
        .contractEndDate
    ).toBe("2027-12-12");
  });

  it("renovação de contrato vencido começa hoje", () => {
    const renewed = renewContractFields(
      { contractDurationMonths: 6, contractStartDate: "2026-01-10" },
      "2026-01-10",
      12,
      "2026-09-15"
    );
    expect(renewed.contractEndDate).toBe("2027-09-14");
    expect(renewed.contractStatus).toBe("vigente");
  });

  it("renovar para indefinido remove o término", () => {
    const renewed = renewContractFields(
      { contractDurationMonths: 6, contractStartDate: "2026-12-13" },
      "2026-12-13",
      null,
      "2027-01-10"
    );
    expect(renewed.contractEndDate).toBeNull();
    expect(isMonthInContract(renewed, "2026-12-13", 1, 2035)).toBe(true);
  });

  it("rescisão limita a cobrança ao mês da rescisão", () => {
    const terminated = terminateContractFields(
      { contractDurationMonths: 12, contractStartDate: "2026-12-13" },
      "2026-12-13",
      "2027-03-20",
      "mudança de cidade",
      "2027-03-20"
    );
    expect(terminated.contractStatus).toBe("rescindido");
    expect(terminated.contractTerminationReason).toBe("mudança de cidade");
    expect(isMonthInContract(terminated, "2026-12-13", 3, 2027)).toBe(true);
    expect(isMonthInContract(terminated, "2026-12-13", 4, 2027)).toBe(false);
  });

  it("renovar contrato rescindido reativa a partir de hoje", () => {
    const terminated = terminateContractFields(
      { contractDurationMonths: 12, contractStartDate: "2026-12-13" },
      "2026-12-13",
      "2027-03-20",
      null,
      "2027-03-20"
    );
    const renewed = renewContractFields(
      terminated,
      "2026-12-13",
      6,
      "2027-05-10"
    );
    expect(renewed.contractStatus).toBe("vigente");
    expect(renewed.contractTerminatedAt).toBeNull();
    expect(renewed.contractEndDate).toBe("2027-11-09");
    expect(isMonthInContract(renewed, "2026-12-13", 5, 2027)).toBe(true);
  });
});
