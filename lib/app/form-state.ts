export interface FormState {
  error?: string;
  message?: string;
  /** Shown once, never persisted (e.g. a newly created API key). */
  secret?: string;
  /** Arbitrary created id for redirect-free flows. */
  createdId?: string;
}

export const EMPTY_FORM_STATE: FormState = {};

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readString(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

export function optionalNumberInput(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
