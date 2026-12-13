"use client";

import { UserProvider } from "./contexts/UserContext";
import { StudentsProvider } from "./contexts/StudentsContext";
import { ClassesProvider } from "./contexts/ClassesContext";
import { TransactionsProvider } from "./contexts/TransactionContext";
import { NotesProvider } from "./contexts/NotesContext";
import { MonthlyPaymentProvider } from "./contexts/MonthlyPaymentContext";
import { SchoolSettingsProvider } from "./contexts/SchoolSettingsContext";
import { PricingSettingsProvider } from "./contexts/PricingSettingsContext";
import { ToastProvider } from "./components/feedback/Toast";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <UserProvider>
        <SchoolSettingsProvider>
          <PricingSettingsProvider>
          <StudentsProvider>
            <ClassesProvider>
              <TransactionsProvider>
                <MonthlyPaymentProvider>
                  <NotesProvider>{children}</NotesProvider>
                </MonthlyPaymentProvider>
              </TransactionsProvider>
            </ClassesProvider>
          </StudentsProvider>
          </PricingSettingsProvider>
        </SchoolSettingsProvider>
      </UserProvider>
    </ToastProvider>
  );
}
