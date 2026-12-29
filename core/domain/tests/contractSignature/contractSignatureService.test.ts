import { deflateSync } from "zlib";
import {
  ContractSignatureService,
  ContractWhatsAppSender,
} from "../../../application/contractSignature/contractSignatureService";
import type {
  ContractSignatureContextData,
  ContractSignatureRepository,
} from "../../../application/contractSignature/contractSignatureRepository";
import type {
  ContractSignatureEnvelope,
  StoredContractFile,
} from "../../../application/contractSignature/contractSignature";
import {
  parseSignaturePng,
  whatsAppShareUrl,
} from "../../../application/contractSignature/contractSignature";
import { buildSignedContractPdf, decodePngToRgb } from "../../../application/contractSignature/contractPdf";
import { buildDocument } from "../../../application/documents/buildDocuments";
import { defaultPricingSettings } from "../../../application/pricing/pricing";
import { normalizeFinanceSettings } from "../../../application/finance/financeSettings";
import type { StudentProps } from "../../../types/entities/studentTypes";

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function signaturePng(): Buffer {
  const width = 600;
  const height = 180;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height, 255);
  for (let y = 0; y < height; y++) raw[y * (width * 4 + 1)] = 0;
  for (let x = 80; x < 520; x++) {
    const y = 90 + Math.round(Math.sin(x / 35) * 28);
    const offset = y * (width * 4 + 1) + 1 + x * 4;
    raw[offset] = 15;
    raw[offset + 1] = 23;
    raw[offset + 2] = 42;
    raw[offset + 3] = 255;
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

const student: StudentProps = {
  id: "aluno-1",
  userId: "dono-1",
  classId: "turma-1",
  name: "João Silva",
  birthDate: "2015-06-10",
  grade: "Quinto Ano",
  schoolName: "Escola Municipal",
  guardianName: "Maria Silva",
  phone: "85988887777",
  guardianWhatsappConsent: { granted: true },
  supportStartDate: "2027-01-18",
  monthlyPaymentCents: 14000,
  paymentDay: 10,
  contractDurationMonths: 6,
  contractStartDate: "2027-01-18",
};

function context(): ContractSignatureContextData {
  return {
    student: structuredClone(student),
    className: "Turma da Tarde",
    school: {
      userId: "dono-1",
      schoolName: "Reforço Formando Futuros",
      legalResponsible: "Fernanda",
      documentId: "12.345.678/0001-90",
      address: "Rua A, 1",
      phone: "85999990000",
      email: "escola@example.com",
      city: "Fortaleza",
      state: "CE",
    },
    pricing: defaultPricingSettings("dono-1"),
    finance: normalizeFinanceSettings(null, "dono-1"),
  };
}

class FakeRepo implements ContractSignatureRepository {
  ctx = context();
  envelopes = new Map<string, ContractSignatureEnvelope>();
  files = new Map<string, Buffer>();
  rateAllowed = true;

  async loadContext() {
    return structuredClone(this.ctx);
  }
  async updateContractGuardians(_id: string, guardians: never) {
    this.ctx.student.contractGuardians = guardians;
  }
  async listEnvelopes(studentId: string) {
    return [...this.envelopes.values()]
      .filter((e) => e.studentId === studentId)
      .map((e) => structuredClone(e));
  }
  async getEnvelope(id: string) {
    const found = this.envelopes.get(id);
    return found ? structuredClone(found) : null;
  }
  async findByTokenHash(hash: string) {
    return (
      [...this.envelopes.values()].find((e) => e.tokenHash === hash) ?? null
    );
  }
  async findByCopyTokenHash(hash: string) {
    return (
      [...this.envelopes.values()].find((e) => e.copyTokenHash === hash) ??
      null
    );
  }
  async createEnvelope(envelope: ContractSignatureEnvelope) {
    this.envelopes.set(envelope.id, structuredClone(envelope));
  }
  async updateEnvelope(id: string, patch: Partial<ContractSignatureEnvelope>) {
    const current = this.envelopes.get(id)!;
    this.envelopes.set(id, { ...current, ...patch });
  }
  async signEnvelope(
    id: string,
    patch: Partial<ContractSignatureEnvelope>,
    now: number
  ) {
    const current = this.envelopes.get(id);
    if (
      !current ||
      current.status === "assinado" ||
      current.status === "revogado" ||
      current.tokenExpiresAt <= now
    ) {
      return null;
    }
    const next = { ...current, ...patch };
    this.envelopes.set(id, next);
    return structuredClone(next);
  }
  async storeFile(input: {
    envelopeId: string;
    kind: "signature" | "pdf";
    buffer: Buffer;
    contentType: string;
  }): Promise<StoredContractFile> {
    const docId = `${input.envelopeId}-${input.kind}`;
    this.files.set(docId, input.buffer);
    return {
      provider: "firestore",
      docId,
      contentType: input.contentType,
      size: input.buffer.length,
      sha256: "hash",
    };
  }
  async readFile(file: StoredContractFile) {
    return this.files.get(file.docId!)!;
  }
  async checkRateLimit() {
    return this.rateAllowed;
  }
}

const manualSender: ContractWhatsAppSender = {
  async sendLink(input) {
    return {
      mode: "manual_whatsapp",
      state: "preparado",
      error: null,
      shareUrl: whatsAppShareUrl(input.guardianPhone, input.message),
    };
  },
  async sendCopy(input) {
    return {
      mode: "manual_whatsapp",
      state: "preparado",
      error: null,
      shareUrl: whatsAppShareUrl(input.guardianPhone, input.message),
    };
  },
};

describe("assinatura de contrato", () => {
  it("valida PNG, gera PDF com assinatura e rejeita imagem falsa", () => {
    const png = signaturePng();
    const parsed = parseSignaturePng(
      `data:image/png;base64,${png.toString("base64")}`
    );
    expect(parsed.width).toBe(600);
    expect(decodePngToRgb(png).rgb.length).toBe(600 * 180 * 3);
    expect(() =>
      parseSignaturePng("data:image/png;base64,aGVsbG8=")
    ).toThrow();

    const document = buildDocument("contrato", {
      student,
      className: "Turma",
      school: context().school,
      payments: [],
      lateFeeRule: { kind: "percent", percent: 2 },
      pricing: defaultPricingSettings("dono-1"),
      today: "2026-12-29",
    });
    const pdf = buildSignedContractPdf({
      document,
      summary: {
        amountCents: 14000,
        amountLabel: "R$ 140,00",
        paymentDay: 10,
        durationLabel: "6 meses",
        startDate: "2027-01-18",
        endDate: "2027-07-18",
        cancellationRule: "Recálculo pela tabela, aviso de 15 dias.",
      },
      signerName: "Maria Silva",
      signedAt: "2026-12-29T15:00:00.000Z",
      version: 1,
      contractHash: "abc123",
      signaturePng: png,
    });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(5_000);
  });

  it("fluxo mãe: link manual, visualizado, assinatura, PDF e cópia preparada", async () => {
    const repo = new FakeRepo();
    const service = new ContractSignatureService(repo, manualSender);
    const sent = await service.prepareSend({
      ownerId: "dono-1",
      studentId: "aluno-1",
      role: "mother",
      guardianName: "Maria Silva",
      guardianPhone: "(85) 98888-7777",
      origin: "https://seugre.example",
    });
    expect(sent.deliveryState).toBe("preparado");
    expect(sent.shareUrl).toContain("https://wa.me/5585988887777");
    await service.markSent("dono-1", sent.envelopeId);

    const token = sent.link.split("/").pop()!;
    const publicContract = await service.getPublic(token, "1.2.3.4");
    expect(publicContract.status).toBe("visualizado");
    expect(publicContract.disagreeWhatsAppUrl).toContain("wa.me/5585999990000");

    await expect(
      service.sign({
        token,
        ip: "1.2.3.4",
        userAgent: "mobile",
        origin: "https://seugre.example",
        payload: {
          accepted: false,
          readToEnd: true,
          signerName: "Maria Silva",
          signaturePng: `data:image/png;base64,${signaturePng().toString("base64")}`,
        },
      })
    ).rejects.toThrow(/Li e concordo/);

    const signed = await service.sign({
      token,
      ip: "1.2.3.4",
      userAgent: "mobile",
      origin: "https://seugre.example",
      payload: {
        accepted: true,
        readToEnd: true,
        signerName: "Maria Silva",
        signaturePng: `data:image/png;base64,${signaturePng().toString("base64")}`,
      },
    });
    expect(signed.copyDeliveryState).toBe("preparado");
    expect(signed.summary.amountLabel).toContain("140");

    const status = await service.getAdminStatus("dono-1", "aluno-1");
    const mother = status.roles.find((r) => r.role === "mother")!;
    const father = status.roles.find((r) => r.role === "father")!;
    expect(mother.status).toBe("assinado");
    expect(mother.signedAt).toBeTruthy();
    expect(father.status).toBe("nao_enviado");

    const pdf = await service.downloadPdf("dono-1", sent.envelopeId);
    expect(pdf.pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const copyToken = signed.copyLink.split("/").pop()!;
    const copy = await service.downloadCopy(copyToken, "1.2.3.4");
    expect(copy.pdf.length).toBe(pdf.pdf.length);

    await expect(
      service.sign({
        token,
        ip: "1.2.3.4",
        userAgent: "mobile",
        origin: "https://seugre.example",
        payload: {
          accepted: true,
          readToEnd: true,
          signerName: "Maria Silva",
          signaturePng: `data:image/png;base64,${signaturePng().toString("base64")}`,
        },
      })
    ).rejects.toThrow(/já foi assinado/);
  });

  it("contrato alterado depois de assinado gera versão nova e preserva a assinada", async () => {
    const repo = new FakeRepo();
    const service = new ContractSignatureService(repo, manualSender);
    const first = await service.prepareSend({
      ownerId: "dono-1",
      studentId: "aluno-1",
      role: "father",
      guardianName: "José Silva",
      guardianPhone: "85977776666",
      origin: "https://seugre.example",
    });
    const token = first.link.split("/").pop()!;
    await service.sign({
      token,
      ip: "1.2.3.4",
      userAgent: "mobile",
      origin: "https://seugre.example",
      payload: {
        accepted: true,
        readToEnd: true,
        signerName: "José Silva",
        signaturePng: `data:image/png;base64,${signaturePng().toString("base64")}`,
      },
    });
    repo.ctx.student.monthlyPaymentCents = 15000;
    const changed = await service.getAdminStatus("dono-1", "aluno-1");
    expect(
      changed.roles.find((r) => r.role === "father")
        ?.contractChangedSinceSignature
    ).toBe(true);

    const second = await service.prepareSend({
      ownerId: "dono-1",
      studentId: "aluno-1",
      role: "father",
      guardianName: "José Silva",
      guardianPhone: "85977776666",
      origin: "https://seugre.example",
    });
    expect(second.version).toBe(2);
    expect(repo.envelopes.get(first.envelopeId)?.status).toBe("assinado");
    expect(repo.envelopes.get(first.envelopeId)?.summary.amountCents).toBe(14000);
  });

  it("link novo revoga o anterior e rate limit bloqueia público", async () => {
    const repo = new FakeRepo();
    const service = new ContractSignatureService(repo, manualSender);
    const first = await service.prepareSend({
      ownerId: "dono-1",
      studentId: "aluno-1",
      role: "mother",
      guardianName: "Maria Silva",
      guardianPhone: "85988887777",
      origin: "https://seugre.example",
    });
    await service.prepareSend({
      ownerId: "dono-1",
      studentId: "aluno-1",
      role: "mother",
      guardianName: "Maria Silva",
      guardianPhone: "85988887777",
      origin: "https://seugre.example",
    });
    expect(repo.envelopes.get(first.envelopeId)?.status).toBe("revogado");
    repo.rateAllowed = false;
    await expect(
      service.getPublic(first.link.split("/").pop()!, "1.2.3.4")
    ).rejects.toThrow(/Muitas tentativas/);
  });
});
