import { ResourceTemplate, type McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { RESOURCE_URI_PREFIX } from "../constants.js";
import type { DocsJson } from "../docs.types.js";
import { loadDocs, toResourceResult } from "../utils.js";

const DOC_URI_PREFIX = `${RESOURCE_URI_PREFIX}docs/`;

function _findEntry(docs: DocsJson, symbol: string) {
  const direct = docs.functions[symbol] ?? docs.classes[symbol] ?? docs.types[symbol] ?? docs.constants[symbol];
  if (direct) return direct;
  const targetMcpUri = `${DOC_URI_PREFIX}${symbol}`;
  for (const fnEntry of Object.values(docs.functions)) {
    if (fnEntry.mcpUri === targetMcpUri) return fnEntry;
  }
  return undefined;
}

export function registerDocResources(server: McpServer): void {
  const template = new ResourceTemplate(`${DOC_URI_PREFIX}{symbol}`, {
    list: () => {
      const docs = loadDocs();
      if (!docs) return { resources: [] };
      const resources = [];
      const seen = new Set<string>();
      for (const [key, entry] of Object.entries(docs.functions)) {
        if (entry.visibility !== "public") continue;
        const uri = entry.mcpUri ?? `${DOC_URI_PREFIX}${encodeURIComponent(key)}`;
        if (seen.has(uri)) continue;
        seen.add(uri);
        resources.push({
          uri,
          name: key,
          description: entry.desc,
          mimeType: "application/json"
        });
      }
      return { resources };
    }
  });

  server.registerResource("doc-entry", template, { description: "df-script documentation entry from docs.json" }, (uri, variables) => {
    const docs = loadDocs();
    if (!docs) return toResourceResult(uri.href, "docs.json not found.");

    const raw = Array.isArray(variables.symbol) ? variables.symbol[0] : variables.symbol;
    const symbol = raw ? decodeURIComponent(raw) : "";
    const entry = _findEntry(docs, symbol);
    if (!entry) return toResourceResult(uri.href, `No doc entry found for "${symbol}".`);

    return toResourceResult(uri.href, JSON.stringify(entry, null, 2), "application/json");
  });
}
