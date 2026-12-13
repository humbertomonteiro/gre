import { DeleteStudentUseCase } from "../../use-cases/student/DeleteStudentUseCase";
import { Student } from "../../entities";
import { Note } from "../../entities/Note";
import { MonthlyPayment } from "../../entities/MonthlyPayment";
import {
  GRADES,
  MonthlyPaymentRepository,
  NoteRepository,
  StudentRepository,
} from "../../../types/entities";

const mockStudentRepository: jest.Mocked<StudentRepository> = {
  save: jest.fn(),
  findById: jest.fn(),
  findByUserId: jest.fn(),
  delete: jest.fn(),
  update: jest.fn(),
};

const mockNoteRepository: jest.Mocked<NoteRepository> = {
  save: jest.fn(),
  findByStudentId: jest.fn(),
  delete: jest.fn(),
};

const mockPaymentRepository: jest.Mocked<MonthlyPaymentRepository> = {
  save: jest.fn(),
  update: jest.fn(),
  findByUserAndMonth: jest.fn(),
  findOverdueByUser: jest.fn(),
  findByStudent: jest.fn(),
  findAllByUser: jest.fn(),
  delete: jest.fn(),
};

function makeStudent(): Student {
  return Student.create({
    id: "aluno-1",
    userId: "dono-1",
    classId: "turma-1",
    name: "João da Silva",
    birthDate: "2015-06-10",
    grade: GRADES[2],
    schoolName: "Escola Alegria",
    guardianName: "Maria Silva",
    phone: "(11) 99999-9999",
    monthlyPaymentCents: 80000,
    paymentDay: 10,
    supportStartDate: "2024-01-01",
  }).value!;
}

function makeNote(id: string): Note {
  return Note.create({
    id,
    studentId: "aluno-1",
    userId: "dono-1",
    content: "Anotação de teste",
    createdAt: new Date("2026-12-01"),
  }).value!;
}

function makePayment(id: string): MonthlyPayment {
  return MonthlyPayment.create({
    id,
    studentId: "aluno-1",
    userId: "dono-1",
    month: 12,
    year: 2026,
    dueDay: 10,
    dueDate: "2026-03-10",
    expectedValueCents: 80000,
    status: "pending",
    createdAt: new Date("2026-12-01"),
  }).value!;
}

describe("DeleteStudentUseCase (exclusão em cascata)", () => {
  let useCase: DeleteStudentUseCase;

  beforeEach(() => {
    jest.resetAllMocks();
    useCase = new DeleteStudentUseCase(
      mockStudentRepository,
      mockNoteRepository,
      mockPaymentRepository
    );
  });

  it("apaga anotações, mensalidades e depois o aluno", async () => {
    mockStudentRepository.findById.mockResolvedValue(makeStudent());
    mockNoteRepository.findByStudentId.mockResolvedValue([
      makeNote("nota-1"),
      makeNote("nota-2"),
    ]);
    mockPaymentRepository.findByStudent.mockResolvedValue([
      makePayment("pag-1"),
    ]);

    const result = await useCase.execute("aluno-1");

    expect(result.isSuccess).toBe(true);
    expect(mockNoteRepository.findByStudentId).toHaveBeenCalledWith(
      "aluno-1",
      "dono-1"
    );
    expect(mockNoteRepository.delete).toHaveBeenCalledTimes(2);
    expect(mockPaymentRepository.delete).toHaveBeenCalledWith("pag-1");
    expect(mockStudentRepository.delete).toHaveBeenCalledWith("aluno-1");
    // Dependentes antes do aluno.
    const noteOrder =
      mockNoteRepository.delete.mock.invocationCallOrder[0];
    const studentOrder =
      mockStudentRepository.delete.mock.invocationCallOrder[0];
    expect(noteOrder).toBeLessThan(studentOrder);
  });

  it("retorna 404 e não apaga nada se o aluno não existe", async () => {
    mockStudentRepository.findById.mockResolvedValue(null);

    const result = await useCase.execute("inexistente");

    expect(result.isSuccess).toBe(false);
    expect(result.error?.statusCode).toBe(404);
    expect(mockNoteRepository.delete).not.toHaveBeenCalled();
    expect(mockPaymentRepository.delete).not.toHaveBeenCalled();
    expect(mockStudentRepository.delete).not.toHaveBeenCalled();
  });

  it("se apagar uma anotação falhar, o aluno não é apagado", async () => {
    mockStudentRepository.findById.mockResolvedValue(makeStudent());
    mockNoteRepository.findByStudentId.mockResolvedValue([makeNote("n1")]);
    mockNoteRepository.delete.mockRejectedValue(new Error("falha"));

    const result = await useCase.execute("aluno-1");

    expect(result.isSuccess).toBe(false);
    expect(mockStudentRepository.delete).not.toHaveBeenCalled();
  });
});
