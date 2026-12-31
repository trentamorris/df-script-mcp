import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { RESOURCE_URI_PREFIX } from "../constants.js";
import { loadTextAsset, toResourceResult } from "../utils.js";

const LLMS_FULL_URI = `${RESOURCE_URI_PREFIX}llms-full.txt`;

export function registerLlmsFullResource(server: McpServer): void {
  server.registerResource("llms-full-txt", LLMS_FULL_URI, { description: "Full df-script API reference for LLMs", mimeType: "text/plain" }, () =>
    toResourceResult(LLMS_FULL_URI, loadTextAsset("llms-full.txt") ?? "llms-full.txt not found.")
  );
}
