import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { $df, DataFrame } from "df-script";
import { z } from "zod";
import { toTextResult } from "../utils.js";

function _loadDataFrame(inputFilePath: string): DataFrame {
  const resolved = path.resolve(inputFilePath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`File not found: ${resolved}`);
  }
  const content = fs.readFileSync(resolved, "utf8");
  const ext = path.extname(resolved).toLowerCase();
  switch (ext) {
    case ".csv":
      return $df.readCsv(content);
    case ".tsv":
      return $df.readCsv(content, { separator: "\t" });
    case ".psv":
      return $df.readCsv(content, { separator: "|" });
    case ".json":
      return $df.readJson(content);
    case ".ndjson":
    case ".jsonl":
      return $df.readJson(content, { format: "ndjson" });
    // case ".txt":
    // case ".log":
    //   return $df.readLines(content);
    default:
      throw new Error(`Unsupported file extension "${ext}". Use .csv, .tsv, .psv, .json, .ndjson, or .jsonl.`);
  }
}

function _writeDataFrame(df: DataFrame, outputFilePath: string): void {
  const ext = path.extname(outputFilePath).toLowerCase();
  let content: string;
  switch (ext) {
    case ".csv":
      content = df.writeCsv();
      break;
    case ".tsv":
      content = df.writeCsv(undefined, { separator: "\t" });
      break;
    case ".psv":
      content = df.writeCsv(undefined, { separator: "|" });
      break;
    case ".json":
      content = df.writeJson();
      break;
    case ".ndjson":
    case ".jsonl":
      content = df.writeJson(undefined, { format: "ndjson" });
      break;
    default:
      throw new Error(`Unsupported outputFilePath extension "${ext}". Use .csv, .tsv, .psv, .json, .ndjson, or .jsonl.`);
  }
  fs.writeFileSync(outputFilePath, content, "utf8");
}

function _evalExpression(inputFilePaths: Record<string, string>, inputExpression: string, executionTimeoutMs: number): unknown {
  const entries = Object.entries(inputFilePaths);
  if (entries.length === 0) {
    throw new Error("Provide at least one entry in `inputFilePaths`.");
  }
  const dfs: Record<string, DataFrame> = {};
  const scope: Record<string, unknown> = { $df, DataFrame, dfs };
  for (const [name, p] of entries) {
    if (name in scope) {
      throw new Error(`Reserved inputFilePaths key "${name}". Choose a different name.`);
    }
    const loaded = _loadDataFrame(p);
    dfs[name] = loaded;
    scope[name] = loaded;
  }
  return vm.runInContext(inputExpression, vm.createContext(scope), { timeout: executionTimeoutMs });
}

export function registerRunQueryTool(server: McpServer): void {
  server.registerTool(
    "run_query",
    {
      description: "Execute a df-script JS expression against local files mapped in `inputFilePaths` (each bound by key and as `dfs`, with `$df` and `DataFrame` in scope). Returns the result as JSON. Optionally writes named DataFrames on the returned object to paths mapped in `outputFilePaths`.",
      inputSchema: {
        inputFilePaths: z.record(z.string()).describe('Map of variable names to local file paths, e.g. { df: "sales.csv" } or { orders: "orders.csv", users: "users.csv" }'),
        inputExpression: z.string().describe('JS expression returning a value or keyed object of DataFrames, e.g. `({ result: df.filter($df.col("age").gt(25)).limit(10) })`'),
        outputFilePaths: z.record(z.string()).optional().describe('Optional map of keys on the returned object to output file paths (.csv, .tsv, .psv, .json, .ndjson, or .jsonl), e.g. { matched: "matched.csv", summary: "summary.json" }'),
        executionTimeoutMs: z.number().int().min(100).max(60000).optional().default(5000).describe("Execution timeout in milliseconds (default 5000, max 60000)")
      }
    },
    async ({ inputFilePaths, inputExpression, outputFilePaths, executionTimeoutMs }) => {
      try {
        const result = _evalExpression(inputFilePaths, inputExpression, executionTimeoutMs);
        if (!outputFilePaths) return toTextResult(JSON.stringify(result, null, 2));
        if (!result || typeof result !== "object") {
          throw new Error("outputFilePaths requires the expression to return an object of DataFrames.");
        }
        const outObj = result as Record<string, unknown>;
        for (const [key, outPath] of Object.entries(outputFilePaths)) {
          const val = outObj[key];
          if (!(val instanceof DataFrame)) {
            throw new Error(`outputFilePaths key "${key}" must be a DataFrame.`);
          }
          _writeDataFrame(val, outPath);
        }
        return toTextResult(JSON.stringify(result, null, 2));
      } catch (err) {
        return toTextResult(err instanceof Error ? err.message : String(err), true);
      }
    }
  );
}
