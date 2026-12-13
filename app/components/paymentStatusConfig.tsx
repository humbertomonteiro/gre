import { CheckCircle, Clock, AlertCircle } from "lucide-react";
import { PaymentStatus } from "@/core/types/entities";

export type ComputedStatus = PaymentStatus | "future";

export const STATUS_CONFIG: Record<
  ComputedStatus,
  { label: string; bg: string; text: string; icon: React.ReactNode }
> = {
  paid: {
    label: "Pago",
    bg: "bg-green-100",
    text: "text-green-700",
    icon: <CheckCircle className="w-3.5 h-3.5" />,
  },
  pending: {
    label: "Pendente",
    bg: "bg-amber-100",
    text: "text-amber-700",
    icon: <Clock className="w-3.5 h-3.5" />,
  },
  overdue: {
    label: "Atrasado",
    bg: "bg-red-100",
    text: "text-red-700",
    icon: <AlertCircle className="w-3.5 h-3.5" />,
  },
  future: {
    label: "Previsto",
    bg: "bg-slate-100",
    text: "text-slate-500",
    icon: <Clock className="w-3.5 h-3.5" />,
  },
};
