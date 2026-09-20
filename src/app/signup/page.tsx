import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { isProviderConfigured } from "@/server/auth/oauthService";
import SignupForm from "./SignupForm";

export default async function SignupPage() {
  const user = await getCurrentUserFromCookies();
  if (user) redirect("/");

  return (
    <SignupForm
      social={{
        google: isProviderConfigured("google"),
        facebook: isProviderConfigured("facebook"),
      }}
    />
  );
}
