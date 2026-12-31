import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { DocsJson } from "./docs.types.js";

export function toTextResult(text: string, isError = false) {
  return { content: [{ type: "text" as const, text }], ...(isError ? { isError: true } : {}) };
}

export function toResourceResult(uri: string, text: string, mimeType = "text/plain") {
  return { contents: [{ uri, mimeType, text }] };
}

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function loadTextAsset(filename: string): string | null {
  const candidates = [
    path.join(PKG_ROOT, filename),
    path.resolve(process.cwd(), filename),
    path.resolve(process.cwd(), "..", "df-script", filename)
  ];
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    return fs.readFileSync(candidate, "utf8");
  }
  return null;
}

export function loadDocs(): DocsJson | null {
  const raw = loadTextAsset("docs.json");
  return raw ? (JSON.parse(raw) as DocsJson) : null;
}
