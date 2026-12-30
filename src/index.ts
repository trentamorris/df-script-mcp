#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { $df, DataFrame } from "df-script";
import { z } from "zod";

const MAX_PREVIEW_ROWS = 50;

function _loadDataFrame(filePath: string): DataFrame {
  const resolved = path.resolve(filePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`File not found: ${resolved}`);
  }
  const ext = path.extname(resolved).toLowerCase();
  if (ext === ".csv" || ext === ".tsv") {
    return $df.readCsv(resolved, ext === ".tsv" ? { separator: "\t" } : undefined);
  }
  if (ext === ".json" || ext === ".ndjson" || ext === ".jsonl") {
    return $df.readJson(resolved);
  }
  throw new Error(`Unsupported file extension "${ext}". Use .csv, .tsv, .json, .ndjson, or .jsonl.`);
}

function _formatSchema(df: DataFrame): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [col, dtype] of Object.entries(df.schema)) {
    out[col] = String(dtype);
  }
  return out;
}

function _toTextResult(text: string, isError = false) {
  return { content: [{ type: "text" as const, text }], ...(isError ? { isError: true } : {}) };
}

function _loadDocsEntries(): any[] {
  const candidates = [
    path.resolve(process.cwd(), "docs.json"),
    path.resolve(process.cwd(), "..", "df-script", "docs.json")
  ];
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    const raw = JSON.parse(fs.readFileSync(candidate, "utf8"));
    return Array.isArray(raw) ? raw : Object.values(raw).flat();
  }
  return [];
}

const server = new McpServer({
  name: "df-script-mcp",
  version: "0.1.0"
});

server.tool(
  "inspect_data",
  "Load a local CSV/TSV/JSON/NDJSON file with df-script and return its shape, inferred schema, and sample rows.",
  {
    filePath: z.string().describe("Path to a local .csv, .tsv, .json, .ndjson, or .jsonl file"),
    sampleRows: z.number().int().min(1).max(MAX_PREVIEW_ROWS).optional().default(5)
  },
  async ({ filePath, sampleRows }) => {
    try {
      const df = _loadDataFrame(filePath);
      const preview = df.slice(0, Math.min(sampleRows, df.height)).toDicts();
      return _toTextResult(
        JSON.stringify(
          {
            shape: { rows: df.height, columns: df.width },
            schema: _formatSchema(df),
            sampleRows: preview
          },
          null,
          2
        )
      );
    } catch (err) {
      return _toTextResult(err instanceof Error ? err.message : String(err), true);
    }
  }
);

server.tool(
  "run_query",
  "Execute a df-script JS expression against a local file (bound to `df`, with `$df` and `DataFrame` in scope). Optionally write the result to outputPath.",
  {
    filePath: z.string().describe("Path to the input data file"),
    expression: z.string().describe('JS expression returning a DataFrame or value, e.g. `df.filter($df.col("age").gt(25)).slice(0, 10)`'),
    limit: z.number().int().min(1).max(500).optional().default(50),
    outputPath: z.string().optional().describe("Optional .csv or .json output path")
  },
  async ({ filePath, expression, limit, outputPath }) => {
    try {
      const df = _loadDataFrame(filePath);
      const context = vm.createContext({ df, $df, DataFrame });
      const result = vm.runInContext(expression, context, { timeout: 5000 });

      if (result instanceof DataFrame) {
        if (outputPath) {
          const outExt = path.extname(outputPath).toLowerCase();
          if (outExt === ".csv") result.writeCsv(outputPath);
          else if (outExt === ".json" || outExt === ".ndjson") result.writeJson(outputPath, outExt === ".ndjson" ? { format: "ndjson" } : undefined);
          else throw new Error(`Unsupported outputPath extension "${outExt}". Use .csv, .json, or .ndjson.`);
        }
        const rows = result.slice(0, Math.min(limit, result.height)).toDicts();
        return _toTextResult(
          JSON.stringify(
            {
              shape: { rows: result.height, columns: result.width },
              schema: _formatSchema(result),
              truncated: result.height > limit,
              rows
            },
            null,
            2
          )
        );
      }

      return _toTextResult(JSON.stringify(result, null, 2));
    } catch (err) {
      return _toTextResult(err instanceof Error ? err.message : String(err), true);
    }
  }
);

server.tool(
  "lookup_api",
  "Search df-script's docs.json by method name or keyword to inspect signatures and descriptions.",
  {
    query: z.string().min(1).describe('Method name or keyword, e.g. "joinAsof" or "groupByDynamic"'),
    maxResults: z.number().int().min(1).max(20).optional().default(5)
  },
  async ({ query, maxResults }) => {
    try {
      const entries = _loadDocsEntries();
      if (entries.length === 0) {
        return _toTextResult("docs.json not found in current directory or ../df-script/docs.json.", true);
      }
      const q = query.toLowerCase();
      const matches = entries
        .filter((e: any) => String(e?.name ?? "").toLowerCase().includes(q) || String(e?.description ?? "").toLowerCase().includes(q))
        .slice(0, maxResults)
        .map((e: any) => ({
          name: e.name,
          signature: e.signature,
          description: e.description
        }));
      return _toTextResult(JSON.stringify(matches, null, 2));
    } catch (err) {
      return _toTextResult(err instanceof Error ? err.message : String(err), true);
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("df-script-mcp running on stdio");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
