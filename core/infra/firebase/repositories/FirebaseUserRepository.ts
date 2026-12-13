import { UpdateUserProps, UserProps } from "@/core/types/entities";
import { UserRepository } from "../../../types/repositories";
import { deleteDoc, doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../config";
import { convertTimestampsToDates, stripUndefined } from "../firestoreData";
import { User } from "@/core/domain/entities";
import { AppError } from "@/core/errors";

export class FirebaseUserRepository implements UserRepository {
  private collection = "users";

  async save(user: User): Promise<void> {
    const docRef = doc(db, this.collection, user.id);
    await setDoc(docRef, stripUndefined(user.toDTO()));
  }

  async findByUid(id: string): Promise<User> {
    const docRef = doc(db, this.collection, id);
    const docSnap = await getDoc(docRef);
    if (!docSnap.exists()) throw new AppError("Usuário não encontrado", 404);

    const data = convertTimestampsToDates(docSnap.data()) as UserProps;
    // O id do documento é o UID do Firebase Auth — fonte da verdade.
    const user = User.create({ ...data, id: docSnap.id });
    if (!user.isSuccess || !user.value) throw user.error;
    return user.value;
  }

  async update(id: string, updates: UpdateUserProps): Promise<void> {
    const current = await this.findByUid(id);

    const updatedUser = current.update(updates);
    if (!updatedUser.isSuccess || !updatedUser.value) throw updatedUser.error;

    // setDoc (sobrescrita completa) em vez de updateDoc: campos legados
    // fora do DTO atual (ex.: passwordHash) não sobrevivem à atualização.
    const docRef = doc(db, this.collection, id);
    await setDoc(docRef, stripUndefined(updatedUser.value.toDTO()));
  }

  async delete(id: string): Promise<void> {
    const docRef = doc(db, this.collection, id);
    await deleteDoc(docRef).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      throw new AppError(`Erro ao deletar usuário: ${message}`, 500);
    });
  }
}
