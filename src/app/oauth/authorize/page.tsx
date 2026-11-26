import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUserFromCookies } from "@/server/auth/serverSession";
import {
  buildClientRedirect,
  parseAuthorizationRequest,
} from "@/server/mcp/oauth";
import { SCOPE_DESCRIPTIONS } from "@/server/mcp/scopes";
import { mcpResourceUrl, originFromHeaders } from "@/server/mcp/urls";
import { APP_NAME } from "@/lib/brand";
import BrandMark from "@/components/BrandMark";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: `Connect an app · ${APP_NAME}` };

type SearchParams = Record<string, string | string[] | undefined>;

const FORWARDED_FIELDS = [
  "client_id",
  "redirect_uri",
  "response_type",
  "code_challenge",
  "code_challenge_method",
  "state",
  "scope",
  "resource",
] as const;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  const get = (name: string) => firstValue(query[name]) ?? null;
  const origin = originFromHeaders(await headers());

  const parsed = await parseAuthorizationRequest(get, mcpResourceUrl(origin));
  if (!parsed.ok) {
    if (parsed.redirectable) {
      redirect(
        buildClientRedirect(parsed.redirectUri, {
          error: parsed.error,
          error_description: parsed.description,
          state: parsed.state,
        }),
      );
    }
    return (
      <Shell title="Can't connect this app">
        <p role="alert" className="text-sm text-destructive">
          {parsed.message}
        </p>
        <p className="text-sm text-muted-foreground">
          Go back to the app you were connecting and start again.
        </p>
      </Shell>
    );
  }

  const user = await getCurrentUserFromCookies();
  if (!user) {
    // The usual login (password, Google or email link), then straight back here.
    const back = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      const single = firstValue(value);
      if (single !== undefined) back.set(key, single);
    }
    redirect(
      `/login?next=${encodeURIComponent(`/oauth/authorize?${back.toString()}`)}`,
    );
  }

  const { client, scopes, redirectUri } = parsed.request;
  const wantsWrite = scopes.includes("write");
  let destination = redirectUri;
  try {
    destination = new URL(redirectUri).host || new URL(redirectUri).protocol;
  } catch {
    // parseAuthorizationRequest already validated it; keep the raw value.
  }

  return (
    <Shell title={`Connect ${client.clientName}?`}>
      <p className="text-sm text-muted-foreground">
        <strong className="text-foreground">{client.clientName}</strong> wants to
        use {APP_NAME} as <strong className="text-foreground">{user.name}</strong>{" "}
        ({user.email}).
      </p>

      <div className="flex flex-col gap-2 rounded-lg border border-border px-3.5 py-3">
        <span className="eyebrow">It will be able to</span>
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
          <li>{SCOPE_DESCRIPTIONS.read}</li>
          {wantsWrite && <li>{SCOPE_DESCRIPTIONS.write}</li>}
        </ul>
        <p className="text-xs text-muted-foreground">
          It sees and does only what your own account can — the clubs you belong
          to, with your role in each. You can&apos;t grant it more than that.
        </p>
      </div>

      <form
        method="post"
        action="/api/oauth/authorize"
        className="flex flex-col gap-4"
      >
        {FORWARDED_FIELDS.map((field) => {
          const value = get(field);
          return value === null ? null : (
            <input key={field} type="hidden" name={field} value={value} />
          );
        })}

        {wantsWrite && (
          <label className="flex items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              name="allow_write"
              defaultChecked
              className="mt-0.5 size-4 accent-primary"
            />
            <span>
              Allow it to make changes for me
              <span className="block text-xs text-muted-foreground">
                Untick to connect it read-only.
              </span>
            </span>
          </label>
        )}

        <div className="flex gap-3">
          <Button type="submit" name="decision" value="approve" size="lg" className="flex-1">
            Approve
          </Button>
          <Button
            type="submit"
            name="decision"
            value="deny"
            variant="outline"
            size="lg"
            className="flex-1"
          >
            Cancel
          </Button>
        </div>
      </form>

      <p className="text-xs text-muted-foreground">
        After you choose, you&apos;ll be sent back to{" "}
        <span className="font-medium text-foreground">{destination}</span>. Only
        approve if you started this connection yourself. You can revoke access at
        any time by disconnecting the app on its side.
      </p>
    </Shell>
  );
}

function Shell({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-[calc(100svh-3.5rem)] w-full max-w-lg items-center px-4 py-10 sm:px-6">
      <Card className="w-full">
        <CardHeader className="panel-header -my-5 mb-0 rounded-t-xl px-5 py-6">
          <BrandMark className="text-sm" iconClassName="size-4" />
          <CardTitle as="h1" className="text-2xl">
            {title}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-5 pt-2">{children}</CardContent>
      </Card>
    </main>
  );
}
