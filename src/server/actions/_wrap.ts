import { unstable_rethrow } from "next/navigation";
import { z } from "zod";

import { AppError, fail, ok, type Result } from "@/lib/result";
import type { SessionUser } from "@/server/auth/session";

type GetUser = () => Promise<SessionUser | null>;

export function makeAction(getUser: GetUser) {
  return function action<S extends z.ZodType, T>(
    schema: S,
    fn: (input: z.output<S>, user: SessionUser) => Promise<T>,
  ) {
    return async (raw: z.input<S>): Promise<Result<T>> => {
      try {
        const user = await getUser();
        if (!user) return fail("UNAUTHORIZED", "Please sign in again.");

        const parsed = schema.safeParse(raw);
        if (!parsed.success) {
          const { fieldErrors } = z.flattenError(parsed.error);
          return fail(
            "VALIDATION",
            "Some fields are invalid.",
            fieldErrors as Record<string, string[]>,
          );
        }
        return ok(await fn(parsed.data, user));
      } catch (err) {
        unstable_rethrow(err);
        if (err instanceof AppError) return fail(err.code, err.message);
        console.error("[action] unexpected error", err);
        return fail("INTERNAL", "Something went wrong. Please try again.");
      }
    };
  };
}
