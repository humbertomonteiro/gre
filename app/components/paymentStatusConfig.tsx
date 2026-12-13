import { CheckCircle, Clock, AlertCircle, FileX2 } from "lucide-react";
import { PaymentStatus } from "@/core/types/entities";

export type ComputedStatus = PaymentStatus | "future" | "outsideContract";

export const STATUS_CONFIG: Record<
  ComputedStatus,
  { label: string; bg: string; text: string; icon: React.ReactNode }
> = {
  paid: {
    label: "Pago",
    bg: "bg-green-100",
    text: "text-green-800",
    icon: <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />,
  },
  pending: {
    label: "Pendente",
    bg: "bg-amber-100",
    text: "text-amber-800",
    icon: <Clock className="w-3.5 h-3.5" aria-hidden="true" />,
  },
  overdue: {
    label: "Atrasado",
    bg: "bg-red-100",
    text: "text-red-700",
    icon: <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />,
  },
  future: {
    label: "Previsto",
    bg: "bg-slate-100",
    text: "text-slate-600",
    icon: <Clock className="w-3.5 h-3.5" aria-hidden="true" />,
  },
  outsideContract: {
    label: "Fora do contrato",
    bg: "bg-slate-100",
    text: "text-slate-600",
    icon: <FileX2 className="w-3.5 h-3.5" aria-hidden="true" />,
  },
};
