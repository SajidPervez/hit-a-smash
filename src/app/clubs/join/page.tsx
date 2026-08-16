import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import JoinClubForm from "./JoinClubForm";

export default async function JoinClubPage() {
  const user = await getCurrentUserFromCookies();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent("/clubs/join")}`);
  }

  return <JoinClubForm />;
}
