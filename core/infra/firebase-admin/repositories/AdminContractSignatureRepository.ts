import { createHash } from "crypto";
import { Timestamp } from "firebase-admin/firestore";
import {
  getAdminDb,
  getAdminStorage,
  getContractStorageBucket,
} from "../config";
import type {
  ContractSignatureContextData,
  ContractSignatureRepository,
} from "@/core/application/contractSignature/contractSignatureRepository";
import type {
  ContractSignatureEnvelope,
  StoredContractFile,
} from "@/core/application/contractSignature/contractSignature";
import { sha256Hex } from "@/core/application/contractSignature/contractSignature";
import { normalizeSchoolSettings } from "@/core/types/entities/schoolSettingsTypes";
import { normalizePricingSettings } from "@/core/application/pricing/pricing";
import { normalizeFinanceSettings } from "@/core/application/finance/financeSettings";
import type { ContractGuardians, StudentProps } from "@/core/types/entities/studentTypes";
import { evaluatePortalRateLimit } from "@/core/application/portal/portalSecurity";

const ENVELOPES = "contractSignatureEnvelopes";
const FILES = "contractSignatureFiles";
const RATE_LIMITS = "contractSignatureRateLimits";

function convertDates(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate();
  if (Array.isArray(value)) return value.map(convertDates);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        convertDates(v),
      ])
    );
  }
  return value;
}

function stripUndefined<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export class AdminContractSignatureRepository
  implements ContractSignatureRepository
{
  async loadContext(
    studentId: string
  ): Promise<ContractSignatureContextData | null> {
    const db = getAdminDb();
    const studentSnap = await db.collection("students").doc(studentId).get();
    if (!studentSnap.exists) return null;
    const student = convertDates(studentSnap.data()) as StudentProps;
    student.id = studentSnap.id;
    const [classSnap, schoolSnap, pricingSnap, financeSnap] = await Promise.all([
      student.classId
        ? db.collection("class").doc(student.classId).get()
        : Promise.resolve(null),
      db.collection("schoolSettings").doc(student.userId).get(),
      db.collection("pricingSettings").doc(student.userId).get(),
      db.collection("financeSettings").doc(student.userId).get(),
    ]);
    return {
      student,
      className:
        classSnap?.exists && typeof classSnap.data()?.name === "string"
          ? classSnap.data()!.name
          : null,
      school: schoolSnap.exists
        ? normalizeSchoolSettings(
            convertDates(schoolSnap.data()) as never,
            student.userId
          )
        : null,
      pricing: normalizePricingSettings(
        pricingSnap.exists ? pricingSnap.data() : null,
        student.userId
      ),
      finance: normalizeFinanceSettings(
        financeSnap.exists ? financeSnap.data() : null,
        student.userId
      ),
    };
  }

  async updateContractGuardians(
    studentId: string,
    guardians: ContractGuardians
  ): Promise<void> {
    await getAdminDb()
      .collection("students")
      .doc(studentId)
      .update({ contractGuardians: stripUndefined(guardians) });
  }

  async listEnvelopes(studentId: string): Promise<ContractSignatureEnvelope[]> {
    const snap = await getAdminDb()
      .collection(ENVELOPES)
      .where("studentId", "==", studentId)
      .get();
    return snap.docs.map(
      (doc) => doc.data() as ContractSignatureEnvelope
    );
  }

  async getEnvelope(id: string): Promise<ContractSignatureEnvelope | null> {
    const snap = await getAdminDb().collection(ENVELOPES).doc(id).get();
    return snap.exists ? (snap.data() as ContractSignatureEnvelope) : null;
  }

  async findByTokenHash(
    hash: string
  ): Promise<ContractSignatureEnvelope | null> {
    const snap = await getAdminDb()
      .collection(ENVELOPES)
      .where("tokenHash", "==", hash)
      .limit(1)
      .get();
    return snap.empty
      ? null
      : (snap.docs[0].data() as ContractSignatureEnvelope);
  }

  async findByCopyTokenHash(
    hash: string
  ): Promise<ContractSignatureEnvelope | null> {
    const snap = await getAdminDb()
      .collection(ENVELOPES)
      .where("copyTokenHash", "==", hash)
      .limit(1)
      .get();
    return snap.empty
      ? null
      : (snap.docs[0].data() as ContractSignatureEnvelope);
  }

  async createEnvelope(envelope: ContractSignatureEnvelope): Promise<void> {
    await getAdminDb()
      .collection(ENVELOPES)
      .doc(envelope.id)
      .create(stripUndefined(envelope));
  }

  async updateEnvelope(
    id: string,
    patch: Partial<ContractSignatureEnvelope>
  ): Promise<void> {
    await getAdminDb()
      .collection(ENVELOPES)
      .doc(id)
      .update(stripUndefined(patch));
  }

  async signEnvelope(
    id: string,
    patch: Partial<ContractSignatureEnvelope>,
    now: number
  ): Promise<ContractSignatureEnvelope | null> {
    const ref = getAdminDb().collection(ENVELOPES).doc(id);
    return getAdminDb().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const current = snap.data() as ContractSignatureEnvelope;
      if (
        current.status === "assinado" ||
        current.status === "revogado" ||
        current.status === "substituido" ||
        current.tokenExpiresAt <= now
      ) {
        return null;
      }
      const next = { ...current, ...patch };
      tx.update(ref, stripUndefined(patch));
      return next;
    });
  }

  async storeFile(input: {
    userId: string;
    studentId: string;
    envelopeId: string;
    kind: "signature" | "pdf";
    buffer: Buffer;
    contentType: string;
  }): Promise<StoredContractFile> {
    const sha256 = sha256Hex(input.buffer);
    const bucketName = getContractStorageBucket();
    if (bucketName) {
      const ext = input.kind === "pdf" ? "pdf" : "png";
      const path = `contract-signatures/${input.userId}/${input.studentId}/${input.envelopeId}/${input.kind}-${sha256.slice(0, 16)}.${ext}`;
      try {
        await getAdminStorage()
          .bucket(bucketName)
          .file(path)
          .save(input.buffer, {
            contentType: input.contentType,
            resumable: false,
            metadata: {
              cacheControl: "private, no-store",
              metadata: {
                envelopeId: input.envelopeId,
                studentId: input.studentId,
                sha256,
              },
            },
          });
        return {
          provider: "storage",
          path,
          contentType: input.contentType,
          size: input.buffer.length,
          sha256,
        };
      } catch (error) {
        console.error(
          "[contract-signature] Storage indisponível; usando coleção privada",
          error instanceof Error ? error.message : error
        );
      }
    }
    const docId = `${input.envelopeId}-${input.kind}-${sha256.slice(0, 16)}`;
    await getAdminDb()
      .collection(FILES)
      .doc(docId)
      .set({
        userId: input.userId,
        studentId: input.studentId,
        envelopeId: input.envelopeId,
        kind: input.kind,
        contentType: input.contentType,
        size: input.buffer.length,
        sha256,
        base64: input.buffer.toString("base64"),
        createdAt: new Date().toISOString(),
      });
    return {
      provider: "firestore",
      docId,
      contentType: input.contentType,
      size: input.buffer.length,
      sha256,
    };
  }

  async readFile(file: StoredContractFile): Promise<Buffer> {
    if (file.provider === "storage" && file.path) {
      const bucketName = getContractStorageBucket();
      if (!bucketName) throw new Error("Bucket de contratos não configurado.");
      const [buffer] = await getAdminStorage()
        .bucket(bucketName)
        .file(file.path)
        .download();
      return buffer;
    }
    if (file.provider === "firestore" && file.docId) {
      const snap = await getAdminDb().collection(FILES).doc(file.docId).get();
      const base64 = snap.data()?.base64;
      if (typeof base64 !== "string") throw new Error("Arquivo não encontrado.");
      return Buffer.from(base64, "base64");
    }
    throw new Error("Arquivo não encontrado.");
  }

  async checkRateLimit(input: {
    key: string;
    limit: number;
    windowMs: number;
    now: number;
  }): Promise<boolean> {
    const docId = createHash("sha256").update(input.key, "utf8").digest("hex");
    const ref = getAdminDb().collection(RATE_LIMITS).doc(docId);
    return getAdminDb().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const data = snap.exists
        ? (snap.data() as Record<string, unknown>)
        : null;
      const decision = evaluatePortalRateLimit(
        data
          ? {
              count: typeof data.count === "number" ? data.count : 0,
              windowStart:
                typeof data.windowStart === "number" ? data.windowStart : 0,
            }
          : null,
        input.now,
        input.limit,
        input.windowMs
      );
      if (decision.allowed) tx.set(ref, decision.next);
      return decision.allowed;
    });
  }
}
