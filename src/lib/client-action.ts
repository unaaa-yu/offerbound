import { toast } from "sonner";

import type { Result } from "./result";

/** Awaits a server action, toasting its error (or the success message), and returns the result. */
export async function run<T>(pending: Promise<Result<T>>, success?: string): Promise<Result<T>> {
  const res = await pending;
  if (!res.ok) toast.error(res.error.message);
  else if (success) toast.success(success);
  return res;
}
