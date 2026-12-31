import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { loadDocs, toTextResult } from "../utils.js";

function _search<T extends { desc?: string }>(
  matches: unknown[],
  section: Record<string, T>,
  query: string,
  maxResults: number
): void {
  for (const [key, entry] of Object.entries(section)) {
    if (matches.length >= maxResults) return;
    if (!key.toLowerCase().includes(query) && !(entry.desc ?? "").toLowerCase().includes(query)) continue;
    matches.push(entry);
  }
}

export function registerSearchDocsTool(server: McpServer): void {
  server.registerTool(
    "search_docs",
    {
      description: "Search df-script's docs.json by method name or keyword and return the matching doc entries.",
      inputSchema: {
        query: z.string().min(1).describe('Method name or keyword, e.g. "joinAsof" or "groupByDynamic"'),
        maxResults: z.number().int().min(1).max(20).optional().default(5)
      }
    },
    async ({ query, maxResults }) => {
      try {
        const docs = loadDocs();
        if (!docs) {
          return toTextResult("docs.json not found in package root, current directory, or ../df-script/docs.json.", true);
        }
        const q = query.toLowerCase();
        const matches: unknown[] = [];

        _search(matches, docs.functions, q, maxResults);
        _search(matches, docs.classes, q, maxResults);
        _search(matches, docs.types, q, maxResults);
        _search(matches, docs.constants, q, maxResults);

        return toTextResult(JSON.stringify(matches, null, 2));
      } catch (err) {
        return toTextResult(err instanceof Error ? err.message : String(err), true);
      }
    }
  );
}
