# df-script-mcp

Lightweight local `stdio` MCP server wrapper around [`df-script`](https://www.npmjs.com/package/df-script) — a ~43 kB, zero-dependency, vectorized TypeScript/JavaScript DataFrame engine with 350+ Polars-inspired operations.

## Overview

- **License**: MIT (Trent Morris)
- **npm Package**: [https://www.npmjs.com/package/df-script](https://www.npmjs.com/package/df-script)
- **Interactive Documentation**: [https://df-script.js.org](https://df-script.js.org)
- **In-Browser Notebook**: [https://df-script.js.org/notebook](https://df-script.js.org/notebook)
- **Repository**: [https://github.com/trentamorris/df-script](https://github.com/trentamorris/df-script)
- **LLM Summary (Markdown)**: [llms.txt](https://df-script.js.org/llms.txt)
- **Full LLM Reference (Markdown)**: [llms-full.txt](https://df-script.js.org/llms-full.txt)
- **Raw API Schema (JSON)**: [docs.json](https://df-script.js.org/docs.json)

## About df-script

**df-script** is a ~43 kB, **zero-dependency**, **vectorized** DataFrame engine with 350+ Polars- and Pandas-inspired operations for TypeScript and JavaScript — including multi-column groupings, relational joins, windowed rolling statistics, string parsing, temporal conversions, and nested structs.

## Tools

- **`run_query`**: run a `df-script` JS expression against one or more local files (`files` map bound by key and as `dfs`, with `$df` and `DataFrame` in scope), returning a capped preview and optionally writing the result to `outputPath` (`.csv`, `.tsv`, `.psv`, `.json`, `.ndjson`, or `.jsonl`).
- **`search_docs`**: search `docs.json` by method name or keyword.

## Setup

```bash
npm install
npm run build
```

## MCP Client Config

### Using `npx` (recommended)

```json
{
  "mcpServers": {
    "df-script": {
      "command": "npx",
      "args": ["-y", "df-script-mcp"]
    }
  }
}
```

### Local build

```json
{
  "mcpServers": {
    "df-script": {
      "command": "node",
      "args": ["/path/to/df-script-mcp/dist/index.js"]
    }
  }
}
```
