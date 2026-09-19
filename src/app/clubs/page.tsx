import Link from "next/link";
import { redirect } from "next/navigation";
import { PlusIcon, UsersIcon } from "lucide-react";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import { listClubsForUser } from "@/server/membership/membershipService";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default async function ClubsIndexPage() {
  const user = await getCurrentUserFromCookies();
  if (!user) redirect("/login");

  const clubs = await listClubsForUser(user.id);

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
            <span className="eyebrow text-primary">CLUB HQ</span>
            <CardTitle as="h1" className="text-2xl">
              Clubs
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2 pt-6">
            <Button nativeButton={false} render={<Link href="/clubs/new" />}>
              <PlusIcon className="size-4" data-icon="inline-start" />
              Create a club
            </Button>
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href="/clubs/join" />}
            >
              Join a club
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <span className="eyebrow">YOUR CLUBS ({clubs.length})</span>
          </CardHeader>
          <CardContent>
            {clubs.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                You haven&apos;t joined a club yet.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {clubs.map((club) => (
                  <li
                    key={club.id}
                    className="flex items-center justify-between py-3 first:pt-0 last:pb-0"
                  >
                    <Link
                      href={`/clubs/${club.id}`}
                      className="flex items-center gap-2.5 font-medium text-foreground hover:text-primary"
                    >
                      <UsersIcon className="size-4 text-muted-foreground" />
                      {club.name}
                    </Link>
                    <Badge
                      variant={club.role === "ADMIN" ? "default" : "secondary"}
                    >
                      {club.role} · {club.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
