export type ErrorCode = "VALIDATION" | "UNAUTHORIZED" | "NOT_FOUND" | "CONFLICT" | "INTERNAL";

export type ActionError = {
  code: ErrorCode;
  message: string;
  fieldErrors?: Record<string, string[]>;
};

export type Result<T> = { ok: true; data: T } | { ok: false; error: ActionError };

export const ok = <T>(data: T): Result<T> => ({ ok: true, data });

export const fail = (
  code: ErrorCode,
  message: string,
  fieldErrors?: Record<string, string[]>,
): Result<never> => ({
  ok: false,
  error: { code, message, ...(fieldErrors ? { fieldErrors } : {}) },
});

/** Thrown by services for expected failures; the action wrapper maps it to a Result. */
export class AppError extends Error {
  constructor(
    readonly code: Exclude<ErrorCode, "VALIDATION" | "UNAUTHORIZED" | "INTERNAL">,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}
