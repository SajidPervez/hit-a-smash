import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import ResetPasswordForm from "./ResetPasswordForm";

export default async function ResetPasswordPage() {
  const user = await getCurrentUserFromCookies();
  if (user) redirect("/");

  return (
    <ResetPasswordForm
      turnstileSiteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
    />
  );
}
