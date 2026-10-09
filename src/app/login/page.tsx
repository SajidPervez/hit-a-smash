import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { isProviderConfigured } from "@/server/auth/oauthService";
import { isMagicLinkEnabled } from "@/server/auth/magicLinkService";
import { newFormIssuedAt } from "@/lib/botGuardFields";
import LoginForm from "./LoginForm";

export default async function LoginPage() {
  const user = await getCurrentUserFromCookies();
  if (user) redirect("/");

  return (
    <LoginForm
      social={{ google: isProviderConfigured("google") }}
      magicLink={{ enabled: isMagicLinkEnabled(), formIssuedAt: newFormIssuedAt() }}
      turnstileSiteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
    />
  );
}