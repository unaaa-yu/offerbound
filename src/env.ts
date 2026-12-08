import { z } from "zod";

const emailList = z
  .string()
  .transform((s) =>
    s
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  )
  .pipe(z.array(z.email()).min(1, "ALLOWED_EMAILS must list at least one email"));

const schema = z
  .object({
    DATABASE_URL: z.url(),
    DIRECT_URL: z.url().optional(),
    AUTH_MODE: z.enum(["supabase", "dev"]).default("supabase"),
    E2E: z.literal("1").optional(),
    VERCEL: z.string().optional(),
    NODE_ENV: z.enum(["development", "production", "test"]).default("production"),
    ALLOWED_EMAILS: emailList,
    DEV_AUTH_SECRET: z.string().optional(),
    NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.AUTH_MODE === "dev") {
      if (!env.DEV_AUTH_SECRET || Buffer.byteLength(env.DEV_AUTH_SECRET) < 32) {
        ctx.addIssue({
          code: "custom",
          path: ["DEV_AUTH_SECRET"],
          message: "DEV_AUTH_SECRET must be at least 32 bytes when AUTH_MODE=dev",
        });
      }
    } else {
      for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"] as const) {
        if (!env[key]) {
          ctx.addIssue({
            code: "custom",
            path: [key],
            message: `${key} is required when AUTH_MODE=supabase`,
          });
        }
      }
    }
  });

export type Env = z.infer<typeof schema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  const present = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== ""));
  const result = schema.safeParse(present);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  ${i.path.join(".") || "(root)"}: ${i.message}`);
    throw new Error(`Invalid environment variables:\n${lines.join("\n")}`);
  }
  return result.data;
}

let cached: Env | undefined;

export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
