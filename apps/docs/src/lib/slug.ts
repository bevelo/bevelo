/**
 * A splat route's segments. "/docs/$" gives "_splat", and the docs index is the
 * same page with no segments, which is what the catch-all route expressed as
 * `[[...slug]]` in Next.
 */
export function splatSlug(splat: string | undefined): string[] {
  if (splat === undefined || splat === "") {
    return [];
  }
  return splat.split("/").filter((segment) => segment !== "");
}
