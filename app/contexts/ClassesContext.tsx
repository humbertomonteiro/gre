import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useState,
  useEffect,
} from "react";
import { ClassEntity } from "@/core/domain/entities";
import { makeGetClassesByUserIdUseCase } from "@/core/main/factories/class/makeGetClassesUseCase";
import { useUser } from "./UserContext";
import { ClassProps } from "@/core/types/entities";

interface ClassesContextType {
  classes: ClassEntity[];
  refresh: () => Promise<void>;
  addClass: (c: ClassProps) => void;
  updateClass: (updated: ClassEntity) => void;
  deleteClass: (id: string) => void;
}

export const ClasseContext = createContext<ClassesContextType | undefined>(
  undefined
);

export function ClassesProvider({ children }: { children: ReactNode }) {
  const [classes, setClasses] = useState<ClassEntity[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const { user } = useUser();
  const userId = user?.id ?? null;

  const refresh = useCallback(async () => {
    if (!userId) return;

    const getClassesUseCase = makeGetClassesByUserIdUseCase();
    const result = await getClassesUseCase.execute(userId);

    setClasses(result.isSuccess && result.value ? result.value : []);
    setLoadedFor(userId);
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!userId) return;
      const getClassesUseCase = makeGetClassesByUserIdUseCase();
      const result = await getClassesUseCase.execute(userId);
      if (cancelled) return;
      setClasses(result.isSuccess && result.value ? result.value : []);
      setLoadedFor(userId);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Sem sessão (ou trocando de usuário), nada do usuário anterior aparece.
  const visibleClasses = loadedFor === userId && userId ? classes : [];

  const addClass = (c: ClassProps) => {
    const result = ClassEntity.create(c);
    if (result.isSuccess && result.value) {
      const created = result.value;
      setClasses((prev) => [...prev, created]);
    }
  };

  const updateClass = (updated: ClassEntity) => {
    setClasses((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const deleteClass = (id: string) => {
    setClasses((prev) => prev.filter((c) => c.id !== id));
  };

  const value = {
    classes: visibleClasses,
    refresh,
    addClass,
    updateClass,
    deleteClass,
  };

  return (
    <ClasseContext.Provider value={value}>{children}</ClasseContext.Provider>
  );
}

export const useClasse = () => {
  const context = useContext(ClasseContext);

  if (!context) {
    throw new Error("useClasse must be used within a ClassesProvider");
  }

  return context;
};
