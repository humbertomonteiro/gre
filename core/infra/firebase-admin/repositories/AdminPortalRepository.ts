import { createHash } from "crypto";
import { getAdminDb } from "../config";
import {
  evaluatePortalRateLimit,
  type PortalRateLimitRecord,
} from "@/core/application/portal/portalSecurity";
import type {
  PortalAccessLogRecord,
  PortalClassRecord,
  PortalPaymentRecord,
  PortalPublicationRecord,
  PortalRepository,
  PortalSettingsRecord,
  PortalStudentRecord,
  PortalTokenRecord,
} from "@/core/application/portal/portalRepository";
import { normalizePricingPlan } from "@/core/application/pricing/pricing";
import {
  ContractRenewal,
  normalizeSemesterSnapshot,
} from "@/core/application/contract/contract";
import {
  normalizeAppliedPromoDiscounts,
  normalizePromoDiscounts,
} from "@/core/application/pricing/promotionalDiscounts";

/**
 * Persistência da Área do Responsável via Admin SDK (somente
 * servidor). As coleções `portal*` são negadas ao cliente pelas
 * regras do Firestore; todo acesso passa pelas rotas de API que
 * validam sessão do portal ou ID token do professor.
 */

const TOKENS = "portalAccessTokens";
const SETTINGS = "portalSettings";
const LOG = "portalAccessLog";
const PUBLICATIONS = "portalPublications";
const RATE_LIMITS = "portalRateLimits";

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function toStudentRecord(
  id: string,
  data: Record<string, unknown>
): PortalStudentRecord {
  const monthlyPaymentCents =
    typeof data.monthlyPaymentCents === "number"
      ? data.monthlyPaymentCents
      : typeof data.monthlyPayment === "number"
        ? Math.round(data.monthlyPayment * 100)
        : 0;
  const dateField = (value: unknown): string => {
    if (typeof value === "string") return value.slice(0, 10);
    const maybe = value as { toDate?: () => Date } | null;
    if (maybe && typeof maybe.toDate === "function") {
      return maybe.toDate().toISOString().slice(0, 10);
    }
    return "";
  };
  return {
    id,
    userId: asString(data.userId),
    classId: asString(data.classId),
    name: asString(data.name),
    grade: asString(data.grade),
    schoolName: asString(data.schoolName),
    guardianName: asString(data.guardianName),
    guardianEmail:
      typeof data.guardianEmail === "string" && data.guardianEmail.trim()
        ? data.guardianEmail.trim().toLowerCase()
        : null,
    supportStartDate: dateField(data.supportStartDate),
    monthlyPaymentCents,
    paymentDay: asNumber(data.paymentDay, 1),
    contractDurationMonths:
      typeof data.contractDurationMonths === "number"
        ? data.contractDurationMonths
        : null,
    contractStartDate:
      typeof data.contractStartDate === "string"
        ? data.contractStartDate
        : null,
    contractEndDate:
      typeof data.contractEndDate === "string" ? data.contractEndDate : null,
    contractStatus:
      typeof data.contractStatus === "string" ? data.contractStatus : null,
    contractTerminatedAt:
      typeof data.contractTerminatedAt === "string"
        ? data.contractTerminatedAt
        : null,
    contractBillingMode:
      typeof data.contractBillingMode === "string"
        ? data.contractBillingMode
        : null,
    contractSemester: normalizeSemesterSnapshot(data.contractSemester),
    contractInstallments:
      typeof data.contractInstallments === "number"
        ? data.contractInstallments
        : null,
    contractEntryKind:
      typeof data.contractEntryKind === "string"
        ? data.contractEntryKind
        : null,
    contractRenewals: Array.isArray(data.contractRenewals)
      ? (data.contractRenewals as ContractRenewal[])
      : [],
    promotionalDiscounts: normalizePromoDiscounts(data.promotionalDiscounts),
    pricingPlan: normalizePricingPlan(data.pricingPlan),
  };
}

function toPaymentRecord(
  id: string,
  data: Record<string, unknown>
): PortalPaymentRecord {
  const cents = (centsField: unknown, legacyField: unknown) =>
    typeof centsField === "number"
      ? centsField
      : typeof legacyField === "number"
        ? Math.round(legacyField * 100)
        : undefined;
  const dateField = (value: unknown): string | undefined => {
    if (typeof value === "string") return value.slice(0, 10);
    const maybe = value as { toDate?: () => Date } | null;
    if (maybe && typeof maybe.toDate === "function") {
      return maybe.toDate().toISOString().slice(0, 10);
    }
    return undefined;
  };
  const status =
    data.status === "paid" || data.status === "overdue"
      ? data.status
      : "pending";
  return {
    id,
    studentId: asString(data.studentId),
    userId: asString(data.userId),
    month: asNumber(data.month, 1),
    year: asNumber(data.year, 2000),
    dueDay: asNumber(data.dueDay, 1),
    dueDate: dateField(data.dueDate) ?? "",
    expectedValueCents: cents(data.expectedValueCents, data.expectedValue) ?? 0,
    paidValueCents: cents(data.paidValueCents, data.paidValue),
    status,
    paidAtDate: dateField(data.paidAtDate) ?? dateField(data.paidAt),
    overdueSinceDate:
      dateField(data.overdueSinceDate) ?? dateField(data.overdueSince),
    discountCents: cents(data.discountCents, undefined),
    promoDiscountCents: cents(data.promoDiscountCents, undefined),
    promoDiscountsApplied: normalizeAppliedPromoDiscounts(
      data.promoDiscountsApplied
    ),
    installmentIndex:
      typeof data.installmentIndex === "number"
        ? data.installmentIndex
        : undefined,
    installmentTotal:
      typeof data.installmentTotal === "number"
        ? data.installmentTotal
        : undefined,
    kind: typeof data.kind === "string" ? data.kind : undefined,
    label: typeof data.label === "string" ? data.label : undefined,
  };
}

export class AdminPortalRepository implements PortalRepository {
  async findStudentsByGuardianEmail(
    email: string
  ): Promise<PortalStudentRecord[]> {
    const snap = await getAdminDb()
      .collection("students")
      .where("guardianEmail", "==", email)
      .get();
    return snap.docs.map((doc) =>
      toStudentRecord(doc.id, doc.data() as Record<string, unknown>)
    );
  }

  async findStudentById(
    studentId: string
  ): Promise<PortalStudentRecord | null> {
    const snap = await getAdminDb().collection("students").doc(studentId).get();
    if (!snap.exists) return null;
    return toStudentRecord(snap.id, snap.data() as Record<string, unknown>);
  }

  async findClassById(classId: string): Promise<PortalClassRecord | null> {
    if (!classId) return null;
    const snap = await getAdminDb().collection("class").doc(classId).get();
    if (!snap.exists) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      id: snap.id,
      name: asString(data.name),
      time: asString(data.time),
    };
  }

  async findPaymentsByStudentId(
    studentId: string
  ): Promise<PortalPaymentRecord[]> {
    const snap = await getAdminDb()
      .collection("monthlyPayments")
      .where("studentId", "==", studentId)
      .get();
    return snap.docs.map((doc) =>
      toPaymentRecord(doc.id, doc.data() as Record<string, unknown>)
    );
  }

  async getSettings(
    studentId: string
  ): Promise<PortalSettingsRecord | null> {
    const snap = await getAdminDb().collection(SETTINGS).doc(studentId).get();
    if (!snap.exists) return null;
    const data = snap.data() as Record<string, unknown>;
    return {
      studentId,
      userId: asString(data.userId),
      enabled: data.enabled === true,
      sessionVersion: asNumber(data.sessionVersion, 1),
      lastAccessAt:
        typeof data.lastAccessAt === "string" ? data.lastAccessAt : null,
    };
  }

  async upsertSettings(settings: PortalSettingsRecord): Promise<void> {
    await getAdminDb()
      .collection(SETTINGS)
      .doc(settings.studentId)
      .set({ ...settings, updatedAt: new Date().toISOString() });
  }

  async createToken(token: PortalTokenRecord): Promise<void> {
    await getAdminDb().collection(TOKENS).doc(token.id).set({ ...token });
  }

  async findTokenByHash(
    tokenHash: string
  ): Promise<PortalTokenRecord | null> {
    const snap = await getAdminDb()
      .collection(TOKENS)
      .where("tokenHash", "==", tokenHash)
      .limit(1)
      .get();
    if (snap.empty) return null;
    const doc = snap.docs[0];
    const data = doc.data() as Record<string, unknown>;
    return {
      id: doc.id,
      tokenHash: asString(data.tokenHash),
      guardianEmail: asString(data.guardianEmail),
      studentIds: Array.isArray(data.studentIds)
        ? data.studentIds.filter((v): v is string => typeof v === "string")
        : [],
      expiresAt: asNumber(data.expiresAt),
      usedAt: typeof data.usedAt === "number" ? data.usedAt : null,
      revokedAt: typeof data.revokedAt === "number" ? data.revokedAt : null,
      createdAt: asNumber(data.createdAt),
    };
  }

  async consumeToken(tokenId: string, now: number): Promise<boolean> {
    const ref = getAdminDb().collection(TOKENS).doc(tokenId);
    return getAdminDb().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return false;
      const data = snap.data() as Record<string, unknown>;
      if (data.usedAt != null || data.revokedAt != null) return false;
      if (asNumber(data.expiresAt) <= now) return false;
      tx.update(ref, { usedAt: now });
      return true;
    });
  }

  async revokeTokensForStudents(
    studentIds: string[],
    now: number
  ): Promise<void> {
    for (const studentId of studentIds) {
      const snap = await getAdminDb()
        .collection(TOKENS)
        .where("studentIds", "array-contains", studentId)
        .get();
      const batch = getAdminDb().batch();
      let touched = false;
      for (const doc of snap.docs) {
        const data = doc.data() as Record<string, unknown>;
        if (data.usedAt == null && data.revokedAt == null) {
          batch.update(doc.ref, { revokedAt: now });
          touched = true;
        }
      }
      if (touched) await batch.commit();
    }
  }

  async checkRateLimit(
    key: string,
    now: number
  ): Promise<{ allowed: boolean }> {
    // A chave (e-mail/IP) nunca é gravada em claro: o id do documento
    // é o hash dela.
    const docId = createHash("sha256").update(key, "utf8").digest("hex");
    const ref = getAdminDb().collection(RATE_LIMITS).doc(docId);
    return getAdminDb().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const record: PortalRateLimitRecord | null = snap.exists
        ? {
            count: asNumber((snap.data() as Record<string, unknown>).count),
            windowStart: asNumber(
              (snap.data() as Record<string, unknown>).windowStart
            ),
          }
        : null;
      const decision = evaluatePortalRateLimit(record, now);
      if (decision.allowed) {
        tx.set(ref, { ...decision.next });
      }
      return { allowed: decision.allowed };
    });
  }

  async logAccess(entry: PortalAccessLogRecord): Promise<void> {
    await getAdminDb().collection(LOG).add({ ...entry });
  }

  async listAccessLog(
    studentId: string,
    limit: number
  ): Promise<PortalAccessLogRecord[]> {
    const snap = await getAdminDb()
      .collection(LOG)
      .where("studentIds", "array-contains", studentId)
      .get();
    return snap.docs
      .map((doc) => {
        const data = doc.data() as Record<string, unknown>;
        return {
          studentIds: Array.isArray(data.studentIds)
            ? data.studentIds.filter(
                (v): v is string => typeof v === "string"
              )
            : [],
          guardianEmail: asString(data.guardianEmail),
          action: asString(data.action),
          at: asString(data.at),
        };
      })
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, limit);
  }

  async createPublication(pub: PortalPublicationRecord): Promise<void> {
    await getAdminDb().collection(PUBLICATIONS).doc(pub.id).set({ ...pub });
  }

  async listPublicationsByOwner(
    userId: string
  ): Promise<PortalPublicationRecord[]> {
    const snap = await getAdminDb()
      .collection(PUBLICATIONS)
      .where("userId", "==", userId)
      .get();
    return snap.docs.map((doc) => this.toPublication(doc.id, doc.data()));
  }

  async listPublicationsForStudent(
    studentId: string,
    classId: string
  ): Promise<PortalPublicationRecord[]> {
    const byStudent = await getAdminDb()
      .collection(PUBLICATIONS)
      .where("studentId", "==", studentId)
      .get();
    const byClass = classId
      ? await getAdminDb()
          .collection(PUBLICATIONS)
          .where("classId", "==", classId)
          .get()
      : null;
    const map = new Map<string, PortalPublicationRecord>();
    for (const doc of byStudent.docs) {
      map.set(doc.id, this.toPublication(doc.id, doc.data()));
    }
    for (const doc of byClass?.docs ?? []) {
      map.set(doc.id, this.toPublication(doc.id, doc.data()));
    }
    return [...map.values()];
  }

  async deletePublication(id: string): Promise<void> {
    await getAdminDb().collection(PUBLICATIONS).doc(id).delete();
  }

  async findPublicationById(
    id: string
  ): Promise<PortalPublicationRecord | null> {
    const snap = await getAdminDb().collection(PUBLICATIONS).doc(id).get();
    if (!snap.exists) return null;
    return this.toPublication(snap.id, snap.data());
  }

  private toPublication(
    id: string,
    data: Record<string, unknown> | undefined
  ): PortalPublicationRecord {
    const d = data ?? {};
    return {
      id,
      userId: asString(d.userId),
      studentId: typeof d.studentId === "string" ? d.studentId : null,
      classId: typeof d.classId === "string" ? d.classId : null,
      kind: d.kind === "relatorio" ? "relatorio" : "comunicado",
      title: asString(d.title),
      body: asString(d.body),
      publishedAt: asString(d.publishedAt),
    };
  }
}
