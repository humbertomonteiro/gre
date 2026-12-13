import { UserProps, UpdateUserProps } from "./userTypes";
import {
  StudentProps,
  UpdateStudentDTO,
  StudentRepository,
  GuardianWhatsappConsent,
  GRADES,
  Grade,
} from "./studentTypes";
import {
  TransactionProps,
  UpdateTransactionProps,
} from "./TransactionTypes";
import { ClassProps, ClassRepository, UpdateClassProps } from "./classTypes";
import { NoteProps, NoteRepository } from "./noteTypes";
import {
  MonthlyPaymentProps,
  PaymentStatus,
  RegisterPaymentInput,
  UpdatePaymentInput,
  MonthlyPaymentRepository,
  PaymentReminderLog,
  ReminderType,
} from "./monthlyPaymentTypes";

export type {
  UserProps,
  UpdateUserProps,
  StudentProps,
  UpdateStudentDTO,
  StudentRepository,
  GuardianWhatsappConsent,
  Grade,
  TransactionProps,
  UpdateTransactionProps,
  ClassProps,
  ClassRepository,
  UpdateClassProps,
  NoteProps,
  NoteRepository,
  MonthlyPaymentProps,
  PaymentStatus,
  RegisterPaymentInput,
  UpdatePaymentInput,
  MonthlyPaymentRepository,
  PaymentReminderLog,
  ReminderType,
};

export { GRADES };
