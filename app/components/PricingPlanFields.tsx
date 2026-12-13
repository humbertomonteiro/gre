"use client";

import FormField, { inputClassName } from "@/app/components/ui/FormField";
import {
  MAX_CONTRACT_MONTHS,
  MIN_CONTRACT_MONTHS,
  contractDurationLabel,
} from "@/core/application/contract/contract";
import {
  PricingSettings,
  PriceSuggestion,
  pricingLevelNames,
  suggestMonthlyCents,
} from "@/core/application/pricing/pricing";
import { parseCivilDate } from "@/core/application/dates/civilDate";
import { formatCents } from "@/core/application/money/money";

/** Opções de duração do contrato: 1–24 meses ou indefinido. */
export function durationOptions() {
  const options = [{ value: "indefinido", label: "Indefinido" }];
  for (let months = MIN_CONTRACT_MONTHS; months <= MAX_CONTRACT_MONTHS; months++) {
    options.push({
      value: String(months),
      label: contractDurationLabel(months),
    });
  }
  return options;
}

export function parseDurationValue(value: string): number | null {
  if (value === "indefinido") return null;
  const months = Number.parseInt(value, 10);
  return Number.isInteger(months) && months >= 1 && months <= 24
    ? months
    : null;
}

export function durationToValue(months: number | null | undefined): string {
  return months === null || months === undefined
    ? "indefinido"
    : String(months);
}

/** Sugestão da tabela para (início, nível, duração) — null sem plano. */
export function planSuggestion(
  settings: PricingSettings,
  contractStartDate: string,
  level: string,
  durationValue: string
): PriceSuggestion | null {
  const months = parseDurationValue(durationValue);
  const parts = parseCivilDate(contractStartDate);
  if (!level || months === null || !parts) return null;
  return suggestMonthlyCents(settings, parts.month, level, months);
}

interface PricingPlanFieldsProps {
  settings: PricingSettings;
  level: string;
  onLevelChange: (level: string) => void;
  durationValue: string;
  onDurationChange: (value: string) => void;
  contractStartDate: string;
  /** Mensalidade atual em centavos (null = texto inválido/vazio). */
  monthlyCents: number | null;
  onApplySuggestion: (suggestion: PriceSuggestion) => void;
  disabled?: boolean;
  durationName?: string;
  levelName?: string;
}

/**
 * Campos de plano de preços: nível de ensino + duração do
 * contrato, com a mensalidade sugerida pela tabela do semestre
 * do início do contrato. O valor sugerido é aplicado com um
 * toque e continua editável manualmente no campo da mensalidade.
 */
export default function PricingPlanFields({
  settings,
  level,
  onLevelChange,
  durationValue,
  onDurationChange,
  contractStartDate,
  monthlyCents,
  onApplySuggestion,
  disabled,
  durationName = "contractDurationMonths",
  levelName = "educationLevel",
}: PricingPlanFieldsProps) {
  const suggestion = planSuggestion(
    settings,
    contractStartDate,
    level,
    durationValue
  );
  const suggestionApplied =
    suggestion !== null && monthlyCents === suggestion.monthlyCents;

  return (
    <>
      <FormField name={levelName} label="Nível de ensino (tabela de preços)">
        <select
          value={level}
          onChange={(e) => onLevelChange(e.target.value)}
          className={inputClassName(false, "text-sm")}
          disabled={disabled}
        >
          <option value="">Sem plano de tabela</option>
          {pricingLevelNames(settings).map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </FormField>

      <FormField
        name={durationName}
        label="Duração do Contrato"
        hint="A cobrança mensal só existe dentro do período do contrato."
      >
        <select
          value={durationValue}
          onChange={(e) => onDurationChange(e.target.value)}
          className={inputClassName(false, "text-sm")}
          disabled={disabled}
        >
          {durationOptions().map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </FormField>

      {level && (
        <div className="md:col-span-2">
          {suggestion ? (
            <p className="text-sm text-slate-600">
              Tabela {suggestion.semesterName} · {suggestion.level} ·{" "}
              {suggestion.months}{" "}
              {suggestion.months === 1 ? "mês" : "meses"}:{" "}
              <strong className="text-slate-800">
                {formatCents(suggestion.monthlyCents)}
              </strong>
              {suggestionApplied ? (
                <span className="text-green-700 font-medium">
                  {" "}
                  — valor da tabela aplicado.
                </span>
              ) : (
                <>
                  {" "}
                  <button
                    type="button"
                    onClick={() => onApplySuggestion(suggestion)}
                    disabled={disabled}
                    className="inline-flex items-center min-h-11 px-2 -my-2 text-blue-700 font-medium hover:underline disabled:opacity-50"
                  >
                    Usar valor da tabela
                  </button>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    A mensalidade atual é um ajuste manual em relação à
                    tabela.
                  </span>
                </>
              )}
            </p>
          ) : (
            <p className="text-sm text-slate-500">
              Sem faixa na tabela para este nível, duração e mês de
              início — informe a mensalidade manualmente.
            </p>
          )}
        </div>
      )}
    </>
  );
}
