import { registerDocResources } from "../../dist/resources/docs.js";
import { assert, assertEqual, captureResourceTemplate, test } from "../testHelper.ts";

console.log("Running resources/docs.test.ts...");
const { template, handler } = captureResourceTemplate(registerDocResources);

/** 1. List returns public function resources with df-script://docs/ prefix */
await test("1. List returns public function resources", async () => {
    const listFn = template.listCallback;
    assert.ok(listFn, "Template should define a list callback");
    const result = await listFn({} as any);
    assert.ok(result.resources.length > 0, "Should list public functions");
    assert.ok(
        result.resources.every((r) => r.uri.startsWith("df-script://docs/")),
        "All URIs should use df-script://docs/ prefix"
    );
});

/** 2. Known symbol returns its JSON doc entry */
await test("2. Known symbol returns JSON entry", () => {
    const uri = new URL("df-script://docs/%24df.all");
    const res = handler(uri, { symbol: "%24df.all" });
    assertEqual(res.contents[0].mimeType, "application/json");
    const parsed = JSON.parse(res.contents[0].text) as { visibility: string };
    assertEqual(parsed.visibility, "public");
});

/** 3. Every listed public resource resolves to valid JSON matching its website URL */
await test("3. Every listed resource resolves and matches website URL", async () => {
    const listFn = template.listCallback;
    assert.ok(listFn, "Template should define a list callback");
    const result = await listFn({} as any);
    assert.ok(result.resources.length > 0, "Should list public functions");

    for (const r of result.resources) {
        const uri = new URL(r.uri);
        const encodedSymbol = r.uri.slice("df-script://docs/".length);
        const symbol = decodeURIComponent(encodedSymbol);
        const res = handler(uri, { symbol: encodedSymbol });
        assertEqual(res.contents[0].mimeType, "application/json", `Expected JSON for ${symbol}`);
        const parsed = JSON.parse(res.contents[0].text) as { visibility: string; url?: string };
        assertEqual(parsed.visibility, "public", `Expected public visibility for ${symbol}`);
        if (parsed.url) {
            assertEqual(parsed.url, `https://df-script.js.org/docs/${symbol}`, `URL mismatch for ${symbol}`);
        }
    }
});

/** 4. Unknown symbol returns friendly plain-text message */
await test("4. Unknown symbol returns friendly message", () => {
    const uri = new URL("df-script://docs/zzz_nonexistent_zzz");
    const res = handler(uri, { symbol: "zzz_nonexistent_zzz" });
    assertEqual(res.contents[0].mimeType, "text/plain");
    assert.match(res.contents[0].text, /No doc entry found/);
});

/** 5. variables.symbol passed as a string array resolves the first element */
await test("5. variables.symbol as string array resolves first element", () => {
    const slugRes = handler(new URL("df-script://docs/all"), { symbol: ["all"] });
    assertEqual(slugRes.contents[0].mimeType, "application/json");
    const slugParsed = JSON.parse(slugRes.contents[0].text) as { visibility: string };
    assertEqual(slugParsed.visibility, "public");

    const encodedRes = handler(new URL("df-script://docs/%24df.all"), { symbol: ["%24df.all"] });
    assertEqual(encodedRes.contents[0].mimeType, "application/json");
    const encodedParsed = JSON.parse(encodedRes.contents[0].text) as { visibility: string };
    assertEqual(encodedParsed.visibility, "public");
});

/** 6. Empty symbol returns plain-text not found message */
await test("6. Empty symbol returns plain-text not found", () => {
    const res = handler(new URL("df-script://docs/"), { symbol: "" });
    assertEqual(res.contents[0].mimeType, "text/plain");
    assert.match(res.contents[0].text, /No doc entry found/);
});

/** 7. Slug URI resolution works for top-level and namespaced functions */
await test("7. Slug URI resolution", () => {
    for (const slug of ["all", "col.arr.any"]) {
        const res = handler(new URL(`df-script://docs/${slug}`), { symbol: slug });
        assertEqual(res.contents[0].mimeType, "application/json", `Expected JSON for slug ${slug}`);
        const parsed = JSON.parse(res.contents[0].text) as { visibility: string; mcpUri?: string };
        assertEqual(parsed.visibility, "public", `Expected public visibility for slug ${slug}`);
        assertEqual(parsed.mcpUri, `df-script://docs/${slug}`, `mcpUri mismatch for slug ${slug}`);
    }
});

/** 8. Fallback resolution for class, type, and constant entries */
await test("8. Fallback resolution for class, type, and constant", () => {
    for (const symbol of ["BinaryType", "AggFn", "ALL_COLUMNS_MARKER"]) {
        const res = handler(new URL(`df-script://docs/${encodeURIComponent(symbol)}`), { symbol });
        assertEqual(res.contents[0].mimeType, "application/json", `Expected JSON for ${symbol}`);
        const parsed = JSON.parse(res.contents[0].text) as Record<string, unknown>;
        assert.ok(parsed && typeof parsed === "object", `Expected object entry for ${symbol}`);
    }
});

/** 9. Listed resources have non-empty uri/name, json mimeType, and no duplicate URIs */
await test("9. Listed resources are unique and well-formed", async () => {
    const listFn = template.listCallback;
    assert.ok(listFn, "Template should define a list callback");
    const result = await listFn({} as any);
    assert.ok(result.resources.length > 0, "Should list public functions");

    const seen = new Set<string>();
    for (const r of result.resources) {
        assert.ok(r.uri.length > 0, "Resource uri must be non-empty");
        assert.ok(r.name.length > 0, "Resource name must be non-empty");
        assertEqual(r.mimeType, "application/json", `Expected application/json for ${r.name}`);
        assert.ok(!seen.has(r.uri), `Duplicate URI found: ${r.uri}`);
        seen.add(r.uri);
    }
});

/** 10. URL-encoded symbol and raw symbol resolve to identical JSON */
await test("10. URL-encoded vs raw symbol equivalence", () => {
    const encodedRes = handler(new URL("df-script://docs/%24df.all"), { symbol: "%24df.all" });
    const rawRes = handler(new URL("df-script://docs/$df.all"), { symbol: "$df.all" });
    assertEqual(encodedRes.contents[0].mimeType, "application/json");
    assertEqual(rawRes.contents[0].mimeType, "application/json");
    assertEqual(encodedRes.contents[0].text, rawRes.contents[0].text);
});

/** 11. Function entries have matching url/mcpUri slug and use desc (not description) */
await test("11. Function entry shape has matching url/mcpUri slug and uses desc", () => {
    const res = handler(new URL("df-script://docs/all"), { symbol: "all" });
    assertEqual(res.contents[0].mimeType, "application/json");
    const parsed = JSON.parse(res.contents[0].text) as Record<string, unknown>;
    assert.ok(typeof parsed.url === "string" && parsed.url.length > 0, "Expected non-empty url");
    assert.ok(typeof parsed.mcpUri === "string" && parsed.mcpUri.length > 0, "Expected non-empty mcpUri");
    const urlSlug = (parsed.url as string).slice("https://df-script.js.org/docs/".length);
    const mcpSlug = (parsed.mcpUri as string).slice("df-script://docs/".length);
    assertEqual(mcpSlug, urlSlug, "mcpUri slug should match url slug");
    assert.ok("desc" in parsed, "Expected entry to use desc field");
    assert.ok(!("description" in parsed), "Did not expect legacy description field");
});

/** 12. Special characters and path traversal return plain-text not found without crashing */
await test("12. Special characters and path traversal return plain-text not found", () => {
    for (const bad of ["../etc/passwd", "foo?bar=1"]) {
        const res = handler(new URL(`df-script://docs/${encodeURIComponent(bad)}`), { symbol: bad });
        assertEqual(res.contents[0].mimeType, "text/plain", `Expected text/plain for ${bad}`);
        assert.match(res.contents[0].text, /No doc entry found/);
    }
});
