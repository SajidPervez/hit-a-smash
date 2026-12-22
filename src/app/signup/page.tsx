import type { Metadata } from "next";
import { APP_SEO_NAME } from "@/lib/brand";
import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { isProviderConfigured } from "@/server/auth/oauthService";
import { isMagicLinkEnabled } from "@/server/auth/magicLinkService";
import { newFormIssuedAt } from "@/lib/botGuardFields";
import SignupForm from "./SignupForm";

// Account pages are not search landing pages: keep them out of the index but
// let crawlers follow links. A null description drops the site-wide one.
export const metadata: Metadata = {
  title: `Create your account | ${APP_SEO_NAME}`,
  description: null,
  robots: { index: false, follow: true },
};

export default async function SignupPage() {
  const user = await getCurrentUserFromCookies();
  if (user) redirect("/");

  const formIssuedAt = newFormIssuedAt();

  return (
    <SignupForm
      social={{ google: isProviderConfigured("google") }}
      magicLink={{ enabled: isMagicLinkEnabled(), formIssuedAt }}
      formIssuedAt={formIssuedAt}
      turnstileSiteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
    />
  );
}
