import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { RESOURCE_URI_PREFIX } from "../constants.js";
import { loadTextAsset, toResourceResult } from "../utils.js";

const LLMS_URI = `${RESOURCE_URI_PREFIX}llms.txt`;

export function registerLlmsResource(server: McpServer): void {
  server.registerResource("llms-txt", LLMS_URI, { description: "Compact df-script API overview for LLMs", mimeType: "text/plain" }, () =>
    toResourceResult(LLMS_URI, loadTextAsset("llms.txt") ?? "llms.txt not found.")
  );
}
