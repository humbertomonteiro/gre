"use client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useState,
  useEffect,
} from "react";
import { Student } from "@/core/domain/entities";
import { makeGetTudentByUserIdUseCase } from "@/core/main/factories/student/makeGetStudentsByUserIdUseCase";
import { useUser } from "./UserContext";
import { StudentProps } from "@/core/types/entities";
import { friendlyErrorMessage } from "@/app/lib/friendlyError";

export interface BirthdayInfo {
  id: string;
  name: string;
  birthDate: Date;
  nextBirthday: Date;
  ageTurning: number;
}

interface StudentsContextType {
  students: Student[];
  birthdays: BirthdayInfo[];
  upcomingBirthdays: BirthdayInfo[];
  /** true enquanto a primeira carga (deste usuário) não terminou. */
  isLoading: boolean;
  /** Mensagem amigável do último erro ao carregar (null = sem erro). */
  loadError: string | null;
  refresh: () => Promise<void>;
  addStudent: (s: StudentProps) => void;
  updateStudent: (updated: Student) => void;
  deleteStudent: (id: string) => void;
}

export const StudentContext = createContext<StudentsContextType | undefined>(
  undefined
);

// ---------- Helpers ----------
function calculateBirthdays(students: Student[]): BirthdayInfo[] {
  const today = new Date();

  return students
    .map((s) => {
      const birth = new Date(s.birthDate);

      // aniversário deste ano
      let next = new Date(
        today.getFullYear(),
        birth.getMonth(),
        birth.getDate()
      );

      // se já passou → próximo ano
      if (next < today) {
        next = new Date(
          today.getFullYear() + 1,
          birth.getMonth(),
          birth.getDate()
        );
      }

      const ageTurning = next.getFullYear() - birth.getFullYear();

      return {
        id: s.id,
        name: s.name,
        birthDate: birth,
        nextBirthday: next,
        ageTurning,
      };
    })
    .sort((a, b) => a.nextBirthday.getTime() - b.nextBirthday.getTime());
}

function filterUpcomingBirthdays(bdays: BirthdayInfo[]): BirthdayInfo[] {
  const today = new Date();
  const currentMonth = today.getMonth();

  return bdays.filter((b) => b.nextBirthday.getMonth() === currentMonth);
}

export function StudentsProvider({ children }: { children: ReactNode }) {
  const [students, setStudents] = useState<Student[]>([]);
  const [birthdays, setBirthdays] = useState<BirthdayInfo[]>([]);
  const [upcomingBirthdays, setUpcomingBirthdays] = useState<BirthdayInfo[]>(
    []
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const { user } = useUser();
  const userId = user?.id ?? null;

  const applyStudents = useCallback((allStudents: Student[]) => {
    setStudents(allStudents);
    const allBirthdays = calculateBirthdays(allStudents);
    setBirthdays(allBirthdays);
    setUpcomingBirthdays(filterUpcomingBirthdays(allBirthdays));
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) return;

    const getStudentsUseCase = makeGetTudentByUserIdUseCase();
    const result = await getStudentsUseCase.execute(userId);

    if (result.isSuccess && result.value) {
      setLoadError(null);
      applyStudents(result.value);
    } else if (result.error?.statusCode === 404) {
      // Nenhum aluno ainda: estado vazio, não erro.
      setLoadError(null);
      applyStudents([]);
    } else {
      setLoadError(
        friendlyErrorMessage(
          result.error,
          "Não foi possível carregar os alunos."
        )
      );
    }
    setLoadedFor(userId);
  }, [userId, applyStudents]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!userId) return;
      const getStudentsUseCase = makeGetTudentByUserIdUseCase();
      const result = await getStudentsUseCase.execute(userId);
      if (cancelled) return;

      if (result.isSuccess && result.value) {
        setLoadError(null);
        applyStudents(result.value);
      } else if (result.error?.statusCode === 404) {
        setLoadError(null);
        applyStudents([]);
      } else {
        setLoadError(
          friendlyErrorMessage(
            result.error,
            "Não foi possível carregar os alunos."
          )
        );
      }
      setLoadedFor(userId);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, applyStudents]);

  // CRUD local (não busca backend)
  const addStudent = (s: StudentProps) => {
    const result = Student.create(s);
    if (result.isSuccess && result.value) {
      const created = result.value;
      setStudents((prev) => {
        const next = [...prev, created];
        const updated = calculateBirthdays(next);
        setBirthdays(updated);
        setUpcomingBirthdays(filterUpcomingBirthdays(updated));
        return next;
      });
    }
  };

  const updateStudent = (updated: Student) => {
    setStudents((prev) => {
      const next = prev.map((s) => (s.id === updated.id ? updated : s));
      const updatedBirthdays = calculateBirthdays(next);
      setBirthdays(updatedBirthdays);
      setUpcomingBirthdays(filterUpcomingBirthdays(updatedBirthdays));
      return next;
    });
  };

  const deleteStudent = (id: string) => {
    setStudents((prev) => {
      const next = prev.filter((s) => s.id !== id);
      const updatedBirthdays = calculateBirthdays(next);
      setBirthdays(updatedBirthdays);
      setUpcomingBirthdays(filterUpcomingBirthdays(updatedBirthdays));
      return next;
    });
  };

  // Sem sessão (ou trocando de usuário), nada do usuário anterior aparece.
  const isCurrentUserLoaded = userId !== null && loadedFor === userId;

  const value = {
    students: isCurrentUserLoaded ? students : [],
    birthdays: isCurrentUserLoaded ? birthdays : [],
    upcomingBirthdays: isCurrentUserLoaded ? upcomingBirthdays : [],
    isLoading: userId !== null && !isCurrentUserLoaded,
    loadError: isCurrentUserLoaded ? loadError : null,
    refresh,
    addStudent,
    updateStudent,
    deleteStudent,
  };

  return (
    <StudentContext.Provider value={value}>{children}</StudentContext.Provider>
  );
}

export const useStudent = () => {
  const context = useContext(StudentContext);

  if (!context) {
    throw new Error("useStudent must be used within a StudentsProvider");
  }

  return context;
};
