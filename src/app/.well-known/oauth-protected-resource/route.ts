import { protectedResourceMetadata } from "@/server/mcp/metadata";
import { corsPreflight } from "@/server/mcp/urls";

// Clients that don't use the path-suffixed form of RFC 9728 fall back to this.
export function GET(request: Request) {
  return protectedResourceMetadata(request);
}

export function OPTIONS() {
  return corsPreflight();
}
