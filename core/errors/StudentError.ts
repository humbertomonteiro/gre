import { AppError } from "./AppErrors";

export type StudentErrorFild =
  | "name"
  | "monthlyPayment"
  | "paymentDay"
  | "age"
  | "grade"
  | "phone"
  | "dates"
  | "birthDate"
  | "supportStartDate"
  | "healthProfile"
  | "guardianName"
  | "contractGuardians"
  | "schoolName"
  | "address"
  | "cognitiveDifficulty"
  | "guardianEmail"
  | "guardianEmailConsent"
  | "guardianWhatsappConsent"
  | "guardianDataConsent"
  | "contractDurationMonths"
  | "contractStartDate"
  | "contractEndDate"
  | "contractTerminatedAt"
  | "contractTerminationFee"
  | "contractRenewals"
  | "educationLevel"
  | "pricingPlan"
  | "contractSemester"
  | "contractInstallments"
  | "promotionalDiscounts"
  | "userId";

export class StudentError extends AppError {
  constructor(
    public readonly field: StudentErrorFild,
    message: string,
    statusCode = 400
  ) {
    super(message, statusCode);
  }
}
