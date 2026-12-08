export async function register() {
  const { env } = await import("@/env");
  const { assertSafeStartup } = await import("@/server/auth/mode");
  try {
    assertSafeStartup(env());
  } catch (err) {
    console.error(err);
    if (process.env.NEXT_RUNTIME === "nodejs") process.exit(1);
    throw err;
  }
}
