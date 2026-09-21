import { HeartIcon } from "lucide-react";

export default function SiteFooter() {
  return (
    <footer className="flex items-center justify-center gap-1.5 py-4 text-sm text-muted-foreground">
      <HeartIcon
        className="size-4 fill-red-500 text-red-500"
        aria-hidden="true"
      />
      <span>badminton</span>
    </footer>
  );
}
