import type { Metadata } from "next";
import { APP_SEO_NAME } from "@/lib/brand";
import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import ForgotPasswordForm from "./ForgotPasswordForm";

// Account pages are not search landing pages: keep them out of the index but
// let crawlers follow links. A null description drops the site-wide one.
export const metadata: Metadata = {
  title: `Reset your password | ${APP_SEO_NAME}`,
  description: null,
  robots: { index: false, follow: true },
};

export default async function ForgotPasswordPage() {
  const user = await getCurrentUserFromCookies();
  if (user) redirect("/");

  return (
    <ForgotPasswordForm
      turnstileSiteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
    />
  );
}
