import {
  ClassProps,
  ClassRepository,
  UpdateClassProps,
} from "@/core/types/entities";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocsFromServer,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { db } from "../config";
import { convertTimestampsToDates, stripUndefined } from "../firestoreData";
import { ClassEntity } from "@/core/domain/entities";
import { AppError } from "@/core/errors";

function toClassEntity(data: unknown, id: string): ClassEntity {
  const props = convertTimestampsToDates(data) as ClassProps;
  const classEntity = ClassEntity.create({ ...props, id });
  if (!classEntity.isSuccess || !classEntity.value) throw classEntity.error;
  return classEntity.value;
}

export class FirebaseClassRepository implements ClassRepository {
  private collection = "class";

  async save(classEntity: ClassEntity): Promise<void> {
    const docRef = doc(db, this.collection, classEntity.id);
    await setDoc(docRef, stripUndefined(classEntity.toDTO()));
  }

  async findById(id: string): Promise<ClassEntity | null> {
    const docRef = doc(db, this.collection, id);
    const docSnap = await getDoc(docRef);
    if (!docSnap.exists()) return null;
    return toClassEntity(docSnap.data(), docSnap.id);
  }

  async findByUserId(userId: string): Promise<ClassEntity[]> {
    const q = query(
      collection(db, this.collection),
      where("userId", "==", userId)
    );
    const docSnap = await getDocsFromServer(q);
    return docSnap.docs.map((d) => toClassEntity(d.data(), d.id));
  }

  async update(id: string, updates: UpdateClassProps): Promise<void> {
    const current = await this.findById(id);
    if (!current) throw new AppError("Turma não encontrada", 404);

    const updatedClass = current.update(updates);
    if (!updatedClass.isSuccess || !updatedClass.value) {
      throw updatedClass.error;
    }

    const docRef = doc(db, this.collection, id);
    await setDoc(docRef, stripUndefined(updatedClass.value.toDTO()));
  }

  async delete(id: string): Promise<void> {
    const docRef = doc(db, this.collection, id);
    await deleteDoc(docRef).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      throw new AppError(`Erro ao deletar turma: ${message}`, 500);
    });
  }
}
