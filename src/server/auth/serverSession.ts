import { cookies } from "next/headers";
import { getUserFromToken } from "./sessionService";
import { SESSION_COOKIE } from "./cookies";

export async function getCurrentUserFromCookies() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return getUserFromToken(token);
}
