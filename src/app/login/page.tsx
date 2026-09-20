import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { isProviderConfigured } from "@/server/auth/oauthService";
import LoginForm from "./LoginForm";

export default async function LoginPage() {
  const user = await getCurrentUserFromCookies();
  if (user) redirect("/");

  return (
    <LoginForm
      social={{
        google: isProviderConfigured("google"),
        facebook: isProviderConfigured("facebook"),
      }}
    />
  );
}
