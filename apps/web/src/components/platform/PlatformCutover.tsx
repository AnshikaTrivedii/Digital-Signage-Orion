"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
/** Opt-in cutover only; tokens and organization state never cross applications. */
export function PlatformCutover({ origin }: { origin: string }) {
  const pathname = usePathname();
  useEffect(() => {
    const target = new URL(origin);
    if (
      target.protocol !== "https:" ||
      target.origin === window.location.origin
    )
      return;
    // Do not forward query strings: old portal URLs may contain sensitive values.
    window.location.replace(new URL(pathname, target.origin).href);
  }, [origin, pathname]);
  return (
    <main style={{ padding: 40 }}>
      <h1>Orion Platform has moved</h1>
      <a href={origin}>Open the staff portal</a>
      <p>Sign in again with your staff account.</p>
    </main>
  );
}
