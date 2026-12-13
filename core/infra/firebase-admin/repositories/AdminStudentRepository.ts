import { QueryDocumentSnapshot, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "../config";
import { Student } from "@/core/domain/entities";
import { AppError } from "@/core/errors";
import { StudentRepository, UpdateStudentDTO } from "@/core/types/entities";

function convertToDate(data: unknown): unknown {
  if (data === null || data === undefined) return data;
  if (data instanceof Timestamp) return data.toDate();
  if (Array.isArray(data)) return data.map(convertToDate);
  if (typeof data === "object") {
    const out: Record<string, unknown> = {};
    for (const k in data as object)
      out[k] = convertToDate((data as Record<string, unknown>)[k]);
    return out;
  }
  return data;
}

const COLLECTION = "students";

/** Repositório server-side (Admin SDK) — usado apenas pelo cron. */
export class AdminStudentRepository implements StudentRepository {
  async save(student: Student): Promise<void> {
    await getAdminDb().collection(COLLECTION).doc(student.id).set(student.toDTO());
  }

  async findById(id: string): Promise<Student> {
    const snap = await getAdminDb().collection(COLLECTION).doc(id).get();
    if (!snap.exists) throw new AppError("Estudante não encontrado", 404);

    const data = convertToDate(snap.data());
    const result = Student.create(data as Student);
    if (!result.isSuccess) throw result.error;
    return result.value!;
  }

  async findByUserId(userId: string): Promise<Student[]> {
    const snap = await getAdminDb()
      .collection(COLLECTION)
      .where("userId", "==", userId)
      .get();
    return this.toEntities(snap.docs);
  }

  /** Todos os alunos de todos os usuários — necessário só para o cron varrer todo mundo. */
  async findAll(): Promise<Student[]> {
    const snap = await getAdminDb().collection(COLLECTION).get();
    return this.toEntities(snap.docs);
  }

  async update(id: string, updates: UpdateStudentDTO): Promise<void> {
    const snap = await getAdminDb().collection(COLLECTION).doc(id).get();
    if (!snap.exists) throw new AppError("Estudante não encontrado", 404);

    const data = convertToDate(snap.data());
    const student = Student.create(data as Student);
    if (!student.isSuccess) throw student.error;

    const updated = student.value!.update(updates);
    if (!updated.isSuccess) throw updated.error;

    await getAdminDb().collection(COLLECTION).doc(id).update(updated.value!.toDTO());
  }

  async delete(id: string): Promise<void> {
    await getAdminDb()
      .collection(COLLECTION)
      .doc(id)
      .delete()
      .catch((e) => {
        throw new AppError(`Erro ao deletar estudante: ${e.message}`, 500);
      });
  }

  private toEntities(docs: QueryDocumentSnapshot[]): Student[] {
    return docs.map((d) => {
      const data = convertToDate(d.data());
      const result = Student.create(data as Student);
      if (!result.isSuccess) throw result.error;
      return result.value!;
    });
  }
}
