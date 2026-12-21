export function configuredCorsOrigins(
  value = process.env.CORS_ORIGINS,
  production = process.env.NODE_ENV === "production",
): string[] {
  if (!value?.trim() && production)
    throw new Error("CORS_ORIGINS is required in production");
  const origins = (value || "http://localhost:3000,http://localhost:3005")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const origin of origins) {
    const url = new URL(origin);
    if (
      url.origin !== origin ||
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      (production && url.protocol !== "https:")
    )
      throw new Error(`Invalid CORS origin: ${origin}`);
  }
  return [...new Set(origins)];
}
export const corsOriginAllowed = (
  origin: string | undefined,
  origins: string[],
) => !origin || origins.includes(origin);
