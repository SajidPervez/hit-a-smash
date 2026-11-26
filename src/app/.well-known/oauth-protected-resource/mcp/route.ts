import { protectedResourceMetadata } from "@/server/mcp/metadata";
import { corsPreflight } from "@/server/mcp/urls";

export function GET(request: Request) {
  return protectedResourceMetadata(request);
}

export function OPTIONS() {
  return corsPreflight();
}
