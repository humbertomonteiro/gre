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
import { friendlyErrorMessage } from "@/app/lib/friendlyError";

interface ClassesContextType {
  classes: ClassEntity[];
  /** true enquanto a primeira carga (deste usuário) não terminou. */
  isLoading: boolean;
  /** Mensagem amigável do último erro ao carregar (null = sem erro). */
  loadError: string | null;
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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const { user } = useUser();
  const userId = user?.id ?? null;

  const load = useCallback(async () => {
    if (!userId) return;

    const getClassesUseCase = makeGetClassesByUserIdUseCase();
    const result = await getClassesUseCase.execute(userId);

    if (result.isSuccess && result.value) {
      setLoadError(null);
      setClasses(result.value);
    } else if (result.error?.statusCode === 404) {
      // Nenhuma turma ainda: estado vazio, não erro.
      setLoadError(null);
      setClasses([]);
    } else {
      setLoadError(
        friendlyErrorMessage(result.error, "Não foi possível carregar as turmas.")
      );
    }
    setLoadedFor(userId);
  }, [userId]);

  const refresh = load;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!userId) return;
      const getClassesUseCase = makeGetClassesByUserIdUseCase();
      const result = await getClassesUseCase.execute(userId);
      if (cancelled) return;
      if (result.isSuccess && result.value) {
        setLoadError(null);
        setClasses(result.value);
      } else if (result.error?.statusCode === 404) {
        setLoadError(null);
        setClasses([]);
      } else {
        setLoadError(
          friendlyErrorMessage(
            result.error,
            "Não foi possível carregar as turmas."
          )
        );
      }
      setLoadedFor(userId);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Sem sessão (ou trocando de usuário), nada do usuário anterior aparece.
  const isCurrentUserLoaded = userId !== null && loadedFor === userId;
  const visibleClasses = isCurrentUserLoaded ? classes : [];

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
    isLoading: userId !== null && !isCurrentUserLoaded,
    loadError: isCurrentUserLoaded ? loadError : null,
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
