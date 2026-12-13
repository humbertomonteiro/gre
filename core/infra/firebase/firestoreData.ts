import { Timestamp } from "firebase/firestore";

/**
 * Converte recursivamente Timestamps do Firestore em Date.
 * Substitui os `convertToDate(data: any)` duplicados nos repositórios.
 */
export function convertTimestampsToDates(data: unknown): unknown {
  if (data === null || data === undefined) return data;
  if (data instanceof Timestamp) return data.toDate();
  if (Array.isArray(data)) return data.map(convertTimestampsToDates);
  if (typeof data === "object") {
    const converted: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(
      data as Record<string, unknown>
    )) {
      converted[key] = convertTimestampsToDates(value);
    }
    return converted;
  }
  return data;
}

/**
 * Remove recursivamente campos `undefined` antes de escrever no
 * Firestore (o SDK rejeita `undefined` em qualquer nível).
 */
export function stripUndefined<T>(data: T): T {
  if (Array.isArray(data)) {
    return data.map((item) => stripUndefined(item)) as T;
  }
  if (data !== null && typeof data === "object" && !(data instanceof Date)) {
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(
      data as Record<string, unknown>
    )) {
      if (value !== undefined) cleaned[key] = stripUndefined(value);
    }
    return cleaned as T;
  }
  return data;
}
