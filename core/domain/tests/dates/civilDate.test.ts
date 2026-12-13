import {
  addDaysCivil,
  civilDateFromInstant,
  civilDateFromParts,
  civilDateToLegacyInstant,
  compareCivilDates,
  diffCalendarMonthsCivil,
  diffDaysCivil,
  dueDateFor,
  formatCivilDateBR,
  isCivilDate,
  parseCivilDate,
  todayCivil,
  toCivilDate,
} from "../../../application/dates/civilDate";

describe("civilDate (datas civis YYYY-MM-DD)", () => {
  describe("parseCivilDate / isCivilDate", () => {
    it("aceita datas reais e rejeita impossíveis", () => {
      expect(parseCivilDate("2026-03-10")).toEqual({ year: 2026, month: 3, day: 10 });
      expect(isCivilDate("2026-02-29")).toBe(false); // 2026 não é bissexto
      expect(isCivilDate("2024-02-29")).toBe(true); // 2024 é bissexto
      expect(isCivilDate("2026-13-01")).toBe(false);
      expect(isCivilDate("2026-00-10")).toBe(false);
      expect(isCivilDate("10/03/2026")).toBe(false);
      expect(isCivilDate("2026-3-1")).toBe(false);
      expect(isCivilDate(20260310)).toBe(false);
    });
  });

  describe("dueDateFor (vencimento com clamp)", () => {
    it("dia 31 em fevereiro cai no último dia do mês, sem vazar para março", () => {
      expect(dueDateFor(2026, 2, 31)).toBe("2026-02-28");
      expect(dueDateFor(2024, 2, 31)).toBe("2024-02-29");
      expect(dueDateFor(2026, 4, 31)).toBe("2026-04-30");
      expect(dueDateFor(2026, 1, 31)).toBe("2026-01-31");
      expect(dueDateFor(2026, 3, 10)).toBe("2026-03-10");
    });

    it("civilDateFromParts também faz clamp", () => {
      expect(civilDateFromParts(2026, 2, 30)).toBe("2026-02-28");
      expect(civilDateFromParts(2026, 12, 5)).toBe("2026-12-05");
    });
  });

  describe("todayCivil / civilDateFromInstant (America/Fortaleza)", () => {
    it("instante de madrugada UTC ainda é o dia anterior em Fortaleza", () => {
      // 2026-03-15T02:30Z = 2026-03-14 23:30 em Fortaleza (-03)
      expect(civilDateFromInstant(new Date("2026-03-15T02:30:00Z"))).toBe("2026-03-14");
      // 2026-03-15T03:30Z = 2026-03-15 00:30 em Fortaleza
      expect(civilDateFromInstant(new Date("2026-03-15T03:30:00Z"))).toBe("2026-03-15");
      expect(todayCivil(new Date("2026-01-01T01:00:00Z"))).toBe("2025-12-31");
    });
  });

  describe("toCivilDate (normalização de legado)", () => {
    it("aceita civil, string ISO e Date", () => {
      expect(toCivilDate("2026-03-10")).toBe("2026-03-10");
      expect(toCivilDate(new Date(Date.UTC(2026, 2, 10, 12)))).toBe("2026-03-10");
      expect(toCivilDate("lixo")).toBeNull();
      expect(toCivilDate(undefined)).toBeNull();
    });

    it("meia-noite UTC preserva a data digitada (data UTC)", () => {
      // Timestamp legado de meia-noite UTC (gravado de <input type=date>):
      // a pessoa digitou 10/03; converter em Fortaleza mostraria 09/03.
      expect(toCivilDate("2026-03-10T00:00:00.000Z")).toBe("2026-03-10");
      expect(toCivilDate(new Date(Date.UTC(2023, 11, 16)))).toBe("2023-12-16");
      expect(toCivilDate("2026-12-13T00:00:00Z")).toBe("2026-12-13");
    });

    it("fora da meia-noite UTC, converte no fuso de Fortaleza", () => {
      // 03:00Z = 00:00 em Fortaleza: mesmo dia.
      expect(toCivilDate("2026-03-10T03:00:00.000Z")).toBe("2026-03-10");
      // 01:00Z = 22:00 do dia anterior em Fortaleza.
      expect(toCivilDate("2026-03-10T01:00:00.000Z")).toBe("2026-03-09");
      // 00:00:00.001Z não é meia-noite exata: segue o fuso.
      expect(toCivilDate("2026-03-10T00:00:00.001Z")).toBe("2026-03-09");
    });

    it("civilDateFromInstant não muda: meia-noite UTC é o dia anterior em Fortaleza", () => {
      expect(civilDateFromInstant(new Date("2026-03-10T00:00:00Z"))).toBe(
        "2026-03-09"
      );
    });
  });

  describe("comparações e aritmética", () => {
    it("compareCivilDates ordena por data civil", () => {
      expect(compareCivilDates("2026-03-10", "2026-03-10")).toBe(0);
      expect(compareCivilDates("2026-03-09", "2026-03-10")).toBeLessThan(0);
      expect(compareCivilDates("2027-01-01", "2026-12-31")).toBeGreaterThan(0);
    });

    it("addDaysCivil atravessa mês e ano", () => {
      expect(addDaysCivil("2026-03-30", 2)).toBe("2026-04-01");
      expect(addDaysCivil("2026-12-31", 1)).toBe("2027-01-01");
      expect(addDaysCivil("2026-03-01", -1)).toBe("2026-02-28");
      expect(addDaysCivil("2024-03-01", -1)).toBe("2024-02-29");
    });

    it("diffDaysCivil conta dias corridos", () => {
      expect(diffDaysCivil("2026-03-15", "2026-03-10")).toBe(5);
      expect(diffDaysCivil("2026-03-10", "2026-03-15")).toBe(-5);
      expect(diffDaysCivil("2027-01-01", "2026-12-31")).toBe(1);
    });

    it("diffCalendarMonthsCivil segue a semântica de meses corridos (ano/mês)", () => {
      expect(diffCalendarMonthsCivil("2026-01-20", "2026-01-10")).toBe(0);
      expect(diffCalendarMonthsCivil("2026-02-05", "2026-01-10")).toBe(1);
      expect(diffCalendarMonthsCivil("2026-03-01", "2026-01-10")).toBe(2);
      expect(diffCalendarMonthsCivil("2027-01-15", "2026-12-20")).toBe(1);
    });
  });

  describe("formatCivilDateBR", () => {
    it("formata sem deslocar o dia por fuso", () => {
      expect(formatCivilDateBR("2026-03-10")).toBe("10/03/2026");
      expect(formatCivilDateBR("2026-01-01")).toBe("01/01/2026");
      expect(
        formatCivilDateBR("2026-03-10", { day: "2-digit", month: "short" })
      ).toContain("10");
    });
  });

  describe("civilDateToLegacyInstant (dual-write)", () => {
    it("meio-dia UTC volta para a mesma data civil em Fortaleza", () => {
      const instant = civilDateToLegacyInstant("2026-03-10");
      expect(instant.toISOString()).toBe("2026-03-10T12:00:00.000Z");
      expect(civilDateFromInstant(instant)).toBe("2026-03-10");
    });
  });
});
