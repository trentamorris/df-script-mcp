#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerDocResources } from "./resources/docs.js";
import { registerLlmsResource } from "./resources/llms.js";
import { registerLlmsFullResource } from "./resources/llmsFull.js";
import { registerRunQueryTool } from "./tools/runQuery.js";
import { registerSearchDocsTool } from "./tools/searchDocs.js";

const server = new McpServer({
  name: "df-script-mcp",
  version: "1.0.0"
});

registerDocResources(server);
registerLlmsResource(server);
registerLlmsFullResource(server);
registerRunQueryTool(server);
registerSearchDocsTool(server);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("df-script-mcp running on stdio");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
