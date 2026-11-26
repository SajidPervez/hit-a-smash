import { authorizationServerMetadata } from "@/server/mcp/metadata";
import { corsPreflight } from "@/server/mcp/urls";

export function GET(request: Request) {
  return authorizationServerMetadata(request);
}

export function OPTIONS() {
  return corsPreflight();
}
