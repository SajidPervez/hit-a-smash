import Link from "next/link";
import { cn } from "@/lib/utils";

const SOCIAL_ERRORS: Record<string, string> = {
  oauth_not_configured:
    "Social sign-in isn't configured on this server yet. Ask the admin to add Google/Facebook credentials.",
  oauth_state:
    "That sign-in attempt expired or was tampered with. Please try again.",
  oauth_cancelled: "Sign-in was cancelled.",
  oauth_failed: "Could not complete social sign-in.",
};

/** Friendly text for the ?error= values the OAuth routes redirect with. */
export function socialErrorText(
  error: string | null,
  message: string | null,
): string | null {
  if (!error) return null;
  if (error === "oauth_failed" && message) return message;
  return SOCIAL_ERRORS[error] ?? "Could not complete social sign-in.";
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4">
      <path
        fill="#EA4335"
        d="M12 5.04c1.7 0 3.22.59 4.42 1.74l3.3-3.3C17.73 1.6 15.09.5 12 .5 7.42.5 3.44 3.13 1.53 6.94l3.85 2.99C6.3 7.2 8.9 5.04 12 5.04z"
      />
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.79-.07-1.55-.2-2.27H12v4.51h6.45c-.29 1.48-1.14 2.73-2.4 3.58l3.72 2.89c2.17-2 3.73-4.96 3.73-8.71z"
      />
      <path
        fill="#FBBC05"
        d="M5.38 14.07a7.2 7.2 0 0 1 0-4.14L1.53 6.94a11.5 11.5 0 0 0 0 10.12l3.85-2.99z"
      />
      <path
        fill="#34A853"
        d="M12 23c3.09 0 5.69-1.02 7.58-2.77l-3.72-2.89c-1.03.69-2.34 1.1-3.86 1.1-3.1 0-5.7-2.16-6.62-5.06l-3.85 2.99C3.44 20.87 7.42 23.5 12 23.5z"
      />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4">
      <path
        fill="#1877F2"
        d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.09 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.7 4.53-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.95.93-1.95 1.87v2.25h3.32l-.53 3.49h-2.79V24C19.61 23.09 24 18.1 24 12.07z"
      />
    </svg>
  );
}

/** Social sign-in buttons for the auth pages. Disabled (with a hint) when a
 * provider isn't configured on the server. */
export default function SocialSignInButtons({
  googleEnabled,
  facebookEnabled,
  className,
}: {
  googleEnabled: boolean;
  facebookEnabled: boolean;
  className?: string;
}) {
  const buttonClass =
    "inline-flex h-10 items-center justify-center gap-2 rounded-md border border-border bg-elevated text-sm font-semibold text-foreground transition-colors hover:border-primary/40";

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-border" />
        <span className="eyebrow">or continue with</span>
        <span className="h-px flex-1 bg-border" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {googleEnabled ? (
          <Link
            href="/api/auth/oauth/google"
            prefetch={false}
            className={buttonClass}
          >
            <GoogleIcon />
            Google
          </Link>
        ) : (
          <span
            className={cn(buttonClass, "cursor-not-allowed opacity-50")}
            title="Google sign-in isn't configured on this server"
          >
            <GoogleIcon />
            Google
          </span>
        )}
        {facebookEnabled ? (
          <Link
            href="/api/auth/oauth/facebook"
            prefetch={false}
            className={buttonClass}
          >
            <FacebookIcon />
            Facebook
          </Link>
        ) : (
          <span
            className={cn(buttonClass, "cursor-not-allowed opacity-50")}
            title="Facebook sign-in isn't configured on this server"
          >
            <FacebookIcon />
            Facebook
          </span>
        )}
      </div>
    </div>
  );
}
