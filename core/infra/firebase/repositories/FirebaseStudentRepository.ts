import {
  StudentProps,
  StudentRepository,
  UpdateStudentDTO,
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
import { Student } from "@/core/domain/entities";
import { AppError } from "@/core/errors";

function toStudent(data: unknown, id: string): Student {
  const props = convertTimestampsToDates(data) as StudentProps;
  const student = Student.create({ ...props, id });
  if (!student.isSuccess || !student.value) throw student.error;
  return student.value;
}

export class FirebaseStudentRepository implements StudentRepository {
  private collection = "students";

  async save(student: Student): Promise<void> {
    const docRef = doc(db, this.collection, student.id);
    await setDoc(docRef, stripUndefined(student.toDTO()));
  }

  async findById(id: string): Promise<Student | null> {
    const docRef = doc(db, this.collection, id);
    const docSnap = await getDoc(docRef);
    if (!docSnap.exists()) return null;
    return toStudent(docSnap.data(), docSnap.id);
  }

  async findByUserId(userId: string): Promise<Student[]> {
    const q = query(
      collection(db, this.collection),
      where("userId", "==", userId)
    );
    const docSnap = await getDocsFromServer(q);
    return docSnap.docs.map((d) => toStudent(d.data(), d.id));
  }

  async update(id: string, updates: UpdateStudentDTO): Promise<void> {
    const current = await this.findById(id);
    if (!current) throw new AppError("Estudante não encontrado", 404);

    const updatedStudent = current.update(updates);
    if (!updatedStudent.isSuccess || !updatedStudent.value) {
      throw updatedStudent.error;
    }

    const docRef = doc(db, this.collection, id);
    await setDoc(docRef, stripUndefined(updatedStudent.value.toDTO()));
  }

  async delete(id: string): Promise<void> {
    const docRef = doc(db, this.collection, id);
    await deleteDoc(docRef).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      throw new AppError(`Erro ao deletar estudante: ${message}`, 500);
    });
  }
}
