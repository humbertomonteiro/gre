"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import FormField, { inputClassName } from "@/app/components/ui/FormField";
import SubmitButton from "@/app/components/ui/SubmitButton";
import { useToast } from "@/app/components/feedback/Toast";
import { usePricingSettings } from "@/app/contexts/PricingSettingsContext";
import {
  BILLING_MODE_LABELS,
  BillingMode,
  ContractClause,
  PricingLevel,
  PricingSemester,
  PricingSettings,
} from "@/core/application/pricing/pricing";
import {
  formatCentsInput,
  parseMoneyInput,
} from "@/core/application/money/money";
import {
  isCivilDate,
  parseCivilDate,
} from "@/core/application/dates/civilDate";

interface TierDraft {
  months: string;
  price: string;
}

interface LevelDraft {
  name: string;
  tiers: TierDraft[];
}

interface SemesterDraft {
  name: string;
  startDate: string;
  endDate: string;
  note: string;
  levels: LevelDraft[];
}

function toDraft(settings: PricingSettings): {
  billingMode: BillingMode;
  semesters: SemesterDraft[];
  discount: string;
  clauses: ContractClause[];
} {
  return {
    billingMode: settings.billingMode,
    discount: formatCentsInput(settings.onTimeDiscountCents),
    clauses: settings.contractClauses.map((clause) => ({ ...clause })),
    semesters: settings.semesters.map((semester) => ({
      name: semester.name,
      startDate: semester.startDate,
      endDate: semester.endDate,
      note: semester.note,
      levels: semester.levels.map((level) => ({
        name: level.name,
        tiers: level.tiers.map((tier) => ({
          months: String(tier.months),
          price: formatCentsInput(tier.monthlyCents),
        })),
      })),
    })),
  };
}

function fromDraft(
  userId: string,
  draft: ReturnType<typeof toDraft>
): { settings?: PricingSettings; error?: string } {
  const discountCents = parseMoneyInput(draft.discount);
  if (discountCents === null || discountCents < 0) {
    return { error: "Informe um desconto de pontualidade válido (ex.: 20,00)." };
  }

  const isInstallments = draft.billingMode === "parcelas-semestre";
  const semesters: PricingSemester[] = [];
  for (const semester of draft.semesters) {
    if (!semester.name.trim()) {
      return { error: "Todo semestre precisa de um nome." };
    }
    if (!isCivilDate(semester.startDate) || !isCivilDate(semester.endDate)) {
      return {
        error: `Informe o início e o fim das aulas do semestre "${semester.name}".`,
      };
    }
    if (semester.endDate < semester.startDate) {
      return {
        error: `No semestre "${semester.name}", o fim das aulas não pode ser antes do início.`,
      };
    }
    const levels: PricingLevel[] = [];
    for (const level of semester.levels) {
      if (!level.name.trim()) {
        return { error: `Todo nível do semestre "${semester.name}" precisa de um nome.` };
      }
      const seenMonths = new Set<number>();
      const tiers = [];
      for (const tier of level.tiers) {
        const months = Number.parseInt(tier.months, 10);
        const monthlyCents = parseMoneyInput(tier.price);
        if (!Number.isInteger(months) || months < 1 || months > 24) {
          return {
            error: isInstallments
              ? `Parcelas inválidas em "${level.name}": informe de 1 a 24 parcelas.`
              : `Duração inválida em "${level.name}": informe de 1 a 24 meses.`,
          };
        }
        if (monthlyCents === null || monthlyCents <= 0) {
          return {
            error: `${isInstallments ? "Valor da parcela" : "Mensalidade"} inválido em "${level.name}" (${months} ${isInstallments ? "parcelas" : "meses"}).`,
          };
        }
        if (seenMonths.has(months)) {
          return {
            error: `${isInstallments ? "Faixa de" : "Duração de"} ${months} ${isInstallments ? "parcelas" : "meses"} repetida em "${level.name}".`,
          };
        }
        seenMonths.add(months);
        tiers.push({ months, monthlyCents });
      }
      tiers.sort((a, b) => a.months - b.months);
      levels.push({ name: level.name.trim(), tiers });
    }
    semesters.push({
      name: semester.name.trim(),
      startMonth: parseCivilDate(semester.startDate)!.month,
      endMonth: parseCivilDate(semester.endDate)!.month,
      startDate: semester.startDate,
      endDate: semester.endDate,
      note: semester.note.trim().slice(0, 200),
      levels,
    });
  }

  const clauses = draft.clauses
    .map((clause) => ({ title: clause.title.trim(), body: clause.body.trim() }))
    .filter((clause) => clause.title || clause.body);
  for (const clause of clauses) {
    if (!clause.title) return { error: "Toda cláusula precisa de um título." };
  }

  return {
    settings: {
      userId,
      billingMode: draft.billingMode,
      semesters,
      onTimeDiscountCents: discountCents,
      contractClauses: clauses,
    },
  };
}

/**
 * Editor das tabelas de preços e das cláusulas do contrato.
 * Alterações valem para novas matrículas/edições; contratos
 * vigentes guardam o plano contratado e não mudam.
 */
export default function PricingSettingsEditor() {
  const toast = useToast();
  const { settings, save } = usePricingSettings();
  const [draft, setDraft] = useState(() => toDraft(settings));
  const [synced, setSynced] = useState(settings);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (settings !== synced) {
    setSynced(settings);
    if (!isDirty) setDraft(toDraft(settings));
  }

  const update = (next: ReturnType<typeof toDraft>) => {
    setIsDirty(true);
    setError(null);
    setDraft(next);
  };

  const updateSemester = (index: number, semester: SemesterDraft) => {
    const semesters = draft.semesters.map((s, i) =>
      i === index ? semester : s
    );
    update({ ...draft, semesters });
  };

  const handleSave = async () => {
    if (isSaving) return;
    const { settings: next, error: validationError } = fromDraft(
      settings.userId,
      draft
    );
    if (validationError || !next) {
      setError(validationError ?? "Confira os valores das tabelas.");
      return;
    }
    setIsSaving(true);
    const result = await save(next);
    setIsSaving(false);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    setIsDirty(false);
    toast.success("Tabelas de preços salvas.");
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-6">
      <div>
        <h3 className="text-base font-bold text-slate-800">
          Tabelas de preços e contrato
        </h3>
        <p className="text-sm text-slate-500 mt-1">
          Mensalidade por semestre, nível e duração do contrato. Ao
          matricular ou editar o contrato de um aluno, a mensalidade é
          sugerida por estas tabelas. Alterações valem para novas
          matrículas — contratos vigentes mantêm o plano contratado.
        </p>
      </div>

      <FormField
        name="billingMode"
        label="Modo de cobrança da escola"
        hint={
          draft.billingMode === "parcelas-semestre"
            ? "O contrato segue o calendário letivo do semestre e é cobrado em parcelas mensais dentro do período de aulas (o mês final parcial conta como parcela cheia)."
            : "O contrato é cobrado por mensalidades de meses corridos a partir do início."
        }
      >
        <select
          value={draft.billingMode}
          onChange={(e) =>
            update({ ...draft, billingMode: e.target.value as BillingMode })
          }
          className={inputClassName(false, "text-sm max-w-md")}
          disabled={isSaving}
        >
          {(Object.keys(BILLING_MODE_LABELS) as BillingMode[]).map((mode) => (
            <option key={mode} value={mode}>
              {BILLING_MODE_LABELS[mode]}
            </option>
          ))}
        </select>
      </FormField>

      <FormField
        name="onTimeDiscount"
        label="Desconto de pontualidade (R$)"
        hint="Desconto para pagamentos até o vencimento."
      >
        <input
          type="text"
          inputMode="decimal"
          value={draft.discount}
          onChange={(e) => update({ ...draft, discount: e.target.value })}
          className={inputClassName(false, "max-w-40")}
          disabled={isSaving}
        />
      </FormField>

      {draft.semesters.map((semester, semesterIndex) => (
        <div
          key={semesterIndex}
          className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4"
        >
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-48">
              <FormField name={`semester-${semesterIndex}-name`} label="Semestre">
                <input
                  type="text"
                  value={semester.name}
                  onChange={(e) =>
                    updateSemester(semesterIndex, {
                      ...semester,
                      name: e.target.value,
                    })
                  }
                  className={inputClassName(false, "text-sm")}
                  disabled={isSaving}
                />
              </FormField>
            </div>
            <FormField
              name={`semester-${semesterIndex}-start`}
              label="Início das aulas"
            >
              <input
                type="date"
                value={semester.startDate}
                onChange={(e) =>
                  updateSemester(semesterIndex, {
                    ...semester,
                    startDate: e.target.value,
                  })
                }
                className={inputClassName(false, "text-sm")}
                disabled={isSaving}
              />
            </FormField>
            <FormField
              name={`semester-${semesterIndex}-end`}
              label="Fim das aulas"
            >
              <input
                type="date"
                value={semester.endDate}
                onChange={(e) =>
                  updateSemester(semesterIndex, {
                    ...semester,
                    endDate: e.target.value,
                  })
                }
                className={inputClassName(false, "text-sm")}
                disabled={isSaving}
              />
            </FormField>
            <button
              type="button"
              onClick={() =>
                update({
                  ...draft,
                  semesters: draft.semesters.filter(
                    (_, i) => i !== semesterIndex
                  ),
                })
              }
              disabled={isSaving}
              className="flex items-center gap-1 min-h-11 px-3 text-sm text-red-700 border border-red-300 rounded-lg hover:bg-red-50 disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              Remover semestre
            </button>
          </div>

          <FormField
            name={`semester-${semesterIndex}-note`}
            label="Observação do calendário (opcional)"
            hint="Aparece no contrato. Ex.: julho com aulas até dia 15 e colônia de férias depois."
          >
            <input
              type="text"
              value={semester.note}
              maxLength={200}
              onChange={(e) =>
                updateSemester(semesterIndex, {
                  ...semester,
                  note: e.target.value,
                })
              }
              className={inputClassName(false, "text-sm")}
              disabled={isSaving}
            />
          </FormField>

          {semester.levels.map((level, levelIndex) => (
            <div
              key={levelIndex}
              className="rounded-lg border border-slate-200 bg-white p-3 space-y-3"
            >
              <div className="flex items-end gap-3">
                <div className="flex-1">
                  <FormField
                    name={`level-${semesterIndex}-${levelIndex}`}
                    label="Nível de ensino"
                  >
                    <input
                      type="text"
                      value={level.name}
                      onChange={(e) => {
                        const levels = semester.levels.map((l, i) =>
                          i === levelIndex ? { ...l, name: e.target.value } : l
                        );
                        updateSemester(semesterIndex, { ...semester, levels });
                      }}
                      className={inputClassName(false, "text-sm")}
                      disabled={isSaving}
                    />
                  </FormField>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateSemester(semesterIndex, {
                      ...semester,
                      levels: semester.levels.filter((_, i) => i !== levelIndex),
                    })
                  }
                  disabled={isSaving}
                  aria-label={`Remover nível ${level.name}`}
                  className="flex items-center justify-center min-w-11 min-h-11 rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="space-y-2">
                <div className="grid grid-cols-[7rem_1fr_2.75rem] gap-2 text-xs font-medium text-slate-500">
                  <span>
                    {draft.billingMode === "parcelas-semestre"
                      ? "Parcelas"
                      : "Duração (meses)"}
                  </span>
                  <span>
                    {draft.billingMode === "parcelas-semestre"
                      ? "Valor da parcela (R$)"
                      : "Mensalidade (R$)"}
                  </span>
                  <span aria-hidden="true" />
                </div>
                {level.tiers.map((tier, tierIndex) => (
                  <div
                    key={tierIndex}
                    className="grid grid-cols-[7rem_1fr_2.75rem] gap-2 items-center"
                  >
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={tier.months}
                      aria-label={`Duração em meses, faixa ${tierIndex + 1} de ${level.name}`}
                      onChange={(e) => {
                        const tiers = level.tiers.map((t, i) =>
                          i === tierIndex ? { ...t, months: e.target.value } : t
                        );
                        const levels = semester.levels.map((l, i) =>
                          i === levelIndex ? { ...l, tiers } : l
                        );
                        updateSemester(semesterIndex, { ...semester, levels });
                      }}
                      className={inputClassName(false, "text-sm")}
                      disabled={isSaving}
                    />
                    <input
                      type="text"
                      inputMode="decimal"
                      value={tier.price}
                      aria-label={`Mensalidade, faixa ${tierIndex + 1} de ${level.name}`}
                      onChange={(e) => {
                        const tiers = level.tiers.map((t, i) =>
                          i === tierIndex ? { ...t, price: e.target.value } : t
                        );
                        const levels = semester.levels.map((l, i) =>
                          i === levelIndex ? { ...l, tiers } : l
                        );
                        updateSemester(semesterIndex, { ...semester, levels });
                      }}
                      className={inputClassName(false, "text-sm")}
                      disabled={isSaving}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const tiers = level.tiers.filter(
                          (_, i) => i !== tierIndex
                        );
                        const levels = semester.levels.map((l, i) =>
                          i === levelIndex ? { ...l, tiers } : l
                        );
                        updateSemester(semesterIndex, { ...semester, levels });
                      }}
                      disabled={isSaving}
                      aria-label={`Remover faixa de ${tier.months} meses de ${level.name}`}
                      className="flex items-center justify-center min-w-11 min-h-11 rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-50"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    const tiers = [...level.tiers, { months: "", price: "" }];
                    const levels = semester.levels.map((l, i) =>
                      i === levelIndex ? { ...l, tiers } : l
                    );
                    updateSemester(semesterIndex, { ...semester, levels });
                  }}
                  disabled={isSaving}
                  className="flex items-center gap-1 min-h-11 px-3 text-sm text-blue-700 border border-blue-300 rounded-lg hover:bg-blue-50 disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Adicionar faixa
                </button>
              </div>
            </div>
          ))}

          <button
            type="button"
            onClick={() =>
              updateSemester(semesterIndex, {
                ...semester,
                levels: [...semester.levels, { name: "", tiers: [] }],
              })
            }
            disabled={isSaving}
            className="flex items-center gap-1 min-h-11 px-3 text-sm text-blue-700 border border-blue-300 rounded-lg hover:bg-blue-50 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Adicionar nível
          </button>
        </div>
      ))}

      <button
        type="button"
        onClick={() =>
          update({
            ...draft,
            semesters: [
              ...draft.semesters,
              { name: "", startDate: "", endDate: "", note: "", levels: [] },
            ],
          })
        }
        disabled={isSaving}
        className="flex items-center gap-1 min-h-11 px-3 text-sm text-blue-700 border border-blue-300 rounded-lg hover:bg-blue-50 disabled:opacity-50"
      >
        <Plus className="w-4 h-4" aria-hidden="true" />
        Adicionar semestre
      </button>

      <div className="space-y-4">
        <div>
          <h4 className="text-sm font-bold text-slate-800">
            Cláusulas do contrato
          </h4>
          <p className="text-sm text-slate-500 mt-1">
            Textos incluídos no documento do contrato, além das cláusulas
            padrão. Uma linha por item, se quiser numerar.
          </p>
        </div>
        {draft.clauses.map((clause, index) => (
          <div
            key={index}
            className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3"
          >
            <div className="flex items-end gap-3">
              <div className="flex-1">
                <FormField name={`clause-${index}-title`} label="Título da cláusula">
                  <input
                    type="text"
                    value={clause.title}
                    onChange={(e) =>
                      update({
                        ...draft,
                        clauses: draft.clauses.map((c, i) =>
                          i === index ? { ...c, title: e.target.value } : c
                        ),
                      })
                    }
                    className={inputClassName(false, "text-sm")}
                    disabled={isSaving}
                  />
                </FormField>
              </div>
              <button
                type="button"
                onClick={() =>
                  update({
                    ...draft,
                    clauses: draft.clauses.filter((_, i) => i !== index),
                  })
                }
                disabled={isSaving}
                aria-label={`Remover cláusula ${clause.title}`}
                className="flex items-center justify-center min-w-11 min-h-11 rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <FormField name={`clause-${index}-body`} label="Texto">
              <textarea
                rows={5}
                value={clause.body}
                onChange={(e) =>
                  update({
                    ...draft,
                    clauses: draft.clauses.map((c, i) =>
                      i === index ? { ...c, body: e.target.value } : c
                    ),
                  })
                }
                className={inputClassName(false, "text-sm")}
                disabled={isSaving}
              />
            </FormField>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            update({
              ...draft,
              clauses: [...draft.clauses, { title: "", body: "" }],
            })
          }
          disabled={isSaving}
          className="flex items-center gap-1 min-h-11 px-3 text-sm text-blue-700 border border-blue-300 rounded-lg hover:bg-blue-50 disabled:opacity-50"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Adicionar cláusula
        </button>
      </div>

      {error && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {error}
        </p>
      )}

      <SubmitButton
        type="button"
        onClick={() => void handleSave()}
        loading={isSaving}
        loadingLabel="Salvando..."
      >
        Salvar tabelas e cláusulas
      </SubmitButton>
    </section>
  );
}
