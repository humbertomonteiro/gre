import {
  collection,
  deleteDoc,
  doc,
  getDocsFromServer,
  orderBy,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { db } from "../config";
import { convertTimestampsToDates, stripUndefined } from "../firestoreData";
import { Note } from "@/core/domain/entities";
import { AppError } from "@/core/errors";
import { NoteProps } from "@/core/types/entities";

export class FirebaseNoteRepository {
  private col = "notes";

  async save(note: Note): Promise<void> {
    const docRef = doc(db, this.col, note.id);
    await setDoc(docRef, stripUndefined(note.toDTO()));
  }

  /**
   * Anotações de um aluno, sempre escopadas pelo dono: as regras do
   * Firestore só autorizam listagens com a restrição userId == uid.
   */
  async findByStudentId(studentId: string, userId: string): Promise<Note[]> {
    const q = query(
      collection(db, this.col),
      where("userId", "==", userId),
      where("studentId", "==", studentId),
      orderBy("createdAt", "desc")
    );
    const snap = await getDocsFromServer(q);

    return snap.docs.map((d) => {
      const data = convertTimestampsToDates(d.data()) as NoteProps;
      const result = Note.create({ ...data, id: d.id });
      if (!result.isSuccess || !result.value) throw result.error;
      return result.value;
    });
  }

  async delete(id: string): Promise<void> {
    const docRef = doc(db, this.col, id);
    await deleteDoc(docRef).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      throw new AppError(`Erro ao deletar anotação: ${message}`, 500);
    });
  }
}
