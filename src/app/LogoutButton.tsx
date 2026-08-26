"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LogoutButton() {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  return (
    <button
      type="button"
      className="button-secondary mono"
      style={{ fontSize: "0.6875rem", padding: "0.45rem 0.75rem", whiteSpace: "nowrap" }}
      onClick={handleLogout}
      disabled={loggingOut}
      aria-busy={loggingOut}
    >
      {loggingOut ? "Logging out…" : "Log out"}
    </button>
  );
}
