import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { isProviderConfigured } from "@/server/auth/oauthService";
import { isMagicLinkEnabled } from "@/server/auth/magicLinkService";
import { newFormIssuedAt } from "@/lib/botGuardFields";
import SignupForm from "./SignupForm";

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
