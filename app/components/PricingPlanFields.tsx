"use client";

import FormField, { inputClassName } from "@/app/components/ui/FormField";
import {
  CONTRACT_ENTRY_KIND_LABELS,
  ContractEntryKind,
  MAX_CONTRACT_MONTHS,
  MIN_CONTRACT_MONTHS,
  contractDurationLabel,
  installmentsLabel,
} from "@/core/application/contract/contract";
import {
  PricingSemester,
  PricingSettings,
  PriceSuggestion,
  installmentsRemaining,
  pricingLevelNames,
  semesterForEntry,
  suggestInstallmentCents,
  suggestMonthlyCents,
} from "@/core/application/pricing/pricing";
import {
  formatCivilDateBR,
  parseCivilDate,
} from "@/core/application/dates/civilDate";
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

/** Semestre letivo selecionado (pelo nome) ou o da entrada. */
export function selectedSemester(
  settings: PricingSettings,
  semesterName: string,
  entryDate: string
): PricingSemester | null {
  const byName = settings.semesters.find(
    (semester) => semester.name === semesterName
  );
  if (byName) return byName;
  return parseCivilDate(entryDate)
    ? semesterForEntry(settings, entryDate)
    : null;
}

/** Parcelas restantes do semestre a partir da entrada (0 sem semestre). */
export function remainingInstallments(
  settings: PricingSettings,
  semesterName: string,
  entryDate: string
): number {
  const semester = selectedSemester(settings, semesterName, entryDate);
  if (!semester || !parseCivilDate(entryDate)) return 0;
  return installmentsRemaining(semester, entryDate);
}

/**
 * Sugestão da tabela no modo parcelas: semestre do calendário
 * letivo + nº de parcelas. Sem faixa para o nº escolhido, null.
 */
export function installmentPlanSuggestion(
  settings: PricingSettings,
  entryDate: string,
  level: string,
  semesterName: string,
  installmentsValue: string
): PriceSuggestion | null {
  const installments = parseDurationValue(installmentsValue);
  if (!level || installments === null || !parseCivilDate(entryDate)) {
    return null;
  }
  const semester = selectedSemester(settings, semesterName, entryDate);
  if (!semester) return null;
  // A sugestão usa o semestre selecionado (a entrada pode ser
  // anterior ao início das aulas na pré-matrícula).
  const suggestion = suggestInstallmentCents(
    settings,
    semester.startDate,
    level,
    installments
  );
  return suggestion && suggestion.semesterName === semester.name
    ? suggestion
    : null;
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
  /** Semestre letivo selecionado (modo parcelas). */
  semesterName?: string;
  onSemesterChange?: (name: string) => void;
  /** Entrada no período (modo parcelas). */
  entryKind?: ContractEntryKind;
  onEntryKindChange?: (kind: ContractEntryKind) => void;
  semesterFieldName?: string;
  entryKindFieldName?: string;
}

/**
 * Campos de plano de preços: nível de ensino + duração do
 * contrato (ou, no modo parcelas, semestre letivo + nº de
 * parcelas + tipo de entrada), com o valor sugerido pela tabela.
 * O valor sugerido é aplicado com um toque e continua editável
 * manualmente no campo da mensalidade/parcela.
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
  semesterName = "",
  onSemesterChange,
  entryKind = "entrante",
  onEntryKindChange,
  semesterFieldName = "contractSemester",
  entryKindFieldName = "contractEntryKind",
}: PricingPlanFieldsProps) {
  const isInstallments = settings.billingMode === "parcelas-semestre";
  const semester = isInstallments
    ? selectedSemester(settings, semesterName, contractStartDate)
    : null;
  const remaining = semester
    ? installmentsRemaining(semester, contractStartDate)
    : 0;
  const suggestion = isInstallments
    ? installmentPlanSuggestion(
        settings,
        contractStartDate,
        level,
        semesterName,
        durationValue
      )
    : planSuggestion(settings, contractStartDate, level, durationValue);
  const suggestionApplied =
    suggestion !== null && monthlyCents === suggestion.monthlyCents;

  const installmentOptions = Array.from(
    { length: Math.max(remaining, 0) },
    (_, i) => i + 1
  );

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

      {isInstallments ? (
        <>
          <FormField
            name={semesterFieldName}
            label="Semestre letivo"
            hint={
              semester
                ? `Aulas de ${formatCivilDateBR(semester.startDate)} a ${formatCivilDateBR(semester.endDate)}${semester.note ? ` — ${semester.note}` : ""}`
                : "Configure os semestres nas tabelas de preços da escola."
            }
          >
            <select
              value={semester?.name ?? ""}
              onChange={(e) => onSemesterChange?.(e.target.value)}
              className={inputClassName(false, "text-sm")}
              disabled={disabled}
            >
              {settings.semesters.map((candidate) => (
                <option key={candidate.name} value={candidate.name}>
                  {candidate.name} ({formatCivilDateBR(candidate.startDate)} a{" "}
                  {formatCivilDateBR(candidate.endDate)})
                </option>
              ))}
            </select>
          </FormField>

          <FormField
            name={durationName}
            label="Parcelas do contrato"
            hint={
              remaining > 0
                ? `Restam ${installmentsLabel(remaining)} neste semestre a partir da entrada. O contrato termina no fim das aulas.`
                : "A entrada está fora do período de aulas deste semestre."
            }
          >
            <select
              value={durationValue}
              onChange={(e) => onDurationChange(e.target.value)}
              className={inputClassName(false, "text-sm")}
              disabled={disabled || remaining === 0}
            >
              {installmentOptions.map((count) => (
                <option key={count} value={String(count)}>
                  {installmentsLabel(count)}
                </option>
              ))}
            </select>
          </FormField>

          <FormField name={entryKindFieldName} label="Entrada no período">
            <select
              value={entryKind}
              onChange={(e) =>
                onEntryKindChange?.(e.target.value as ContractEntryKind)
              }
              className={inputClassName(false, "text-sm")}
              disabled={disabled}
            >
              {(Object.keys(CONTRACT_ENTRY_KIND_LABELS) as ContractEntryKind[]).map(
                (kind) => (
                  <option key={kind} value={kind}>
                    {CONTRACT_ENTRY_KIND_LABELS[kind]}
                  </option>
                )
              )}
            </select>
          </FormField>
        </>
      ) : (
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
      )}

      {level && (
        <div className="md:col-span-2">
          {suggestion ? (
            <p className="text-sm text-slate-600">
              Tabela {suggestion.semesterName} · {suggestion.level} ·{" "}
              {isInstallments
                ? installmentsLabel(suggestion.months)
                : `${suggestion.months} ${suggestion.months === 1 ? "mês" : "meses"}`}
              :{" "}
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
                    {isInstallments
                      ? "O valor da parcela atual é um ajuste manual em relação à tabela."
                      : "A mensalidade atual é um ajuste manual em relação à tabela."}
                  </span>
                </>
              )}
            </p>
          ) : (
            <p className="text-sm text-slate-500">
              {isInstallments
                ? "Sem faixa na tabela para este nível, semestre e número de parcelas — informe o valor da parcela manualmente."
                : "Sem faixa na tabela para este nível, duração e mês de início — informe a mensalidade manualmente."}
            </p>
          )}
        </div>
      )}
    </>
  );
}
