export function getSafeNextPath(next: string | null | undefined): string {
  if (
    typeof next === "string" &&
    (next === "/" || next.startsWith("/") && !next.startsWith("//")) &&
    !next.includes("\\") &&
    !/[\u0000-\u001f\u007f]/.test(next)
  ) {
    return next;
  }

  return "/";
}
