import { Note } from "../../entities";
import { Result, toAppError } from "../../../errors";
import { FirebaseNoteRepository } from "../../../infra/firebase/repositories/FirebaseNoteRepository";

export class GetNotesByStudentIdUseCase {
  constructor(private readonly noteRepository: FirebaseNoteRepository) {}

  async execute(studentId: string, userId: string): Promise<Result<Note[]>> {
    try {
      const notes = await this.noteRepository.findByStudentId(
        studentId,
        userId
      );
      return Result.success(notes);
    } catch (error) {
      return Result.failure(toAppError(error, "Erro ao buscar anotações"));
    }
  }
}
