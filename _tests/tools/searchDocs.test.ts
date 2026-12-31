import { registerSearchDocsTool } from "../../dist/tools/searchDocs.js";
import { assert, assertEqual, captureTool, test } from "../testHelper.ts";

console.log("Running tools/searchDocs.test.ts...");
const lookup = captureTool<{ query: string; maxResults: number }>(registerSearchDocsTool);

/** 1. Function match returns expected fields */
await test("1. Function match returns expected fields", async () => {
    const res = await lookup({ query: "$df.all", maxResults: 5 });
    assertEqual(res.isError, undefined, "Should not be an error");
    const parsed = JSON.parse(res.content[0].text) as Record<string, unknown>[];
    const fn = parsed.find((item) => typeof item.signature === "string" && item.signature.includes("$df.all"));
    assert.ok(fn, "Should include $df.all function match");
    assertEqual(fn.kind, undefined, "Should not wrap with kind");
    assertEqual(fn.name, undefined, "Should not wrap with name");
    assert.ok(typeof fn.signature === "string" && fn.signature.length > 0, "Should include signature");
    assert.ok(typeof fn.desc === "string", "Should include desc");
    assert.ok(typeof fn.url === "string" && fn.url.length > 0, "Should include url");
    assert.ok(typeof fn.mcpUri === "string" && fn.mcpUri.length > 0, "Should include mcpUri");
});

/** 2. Case-insensitive search matches regardless of casing */
await test("2. Case-insensitive search matches regardless of casing", async () => {
    const res = await lookup({ query: "$DF.COALESCE", maxResults: 5 });
    assertEqual(res.isError, undefined, "Should not be an error");
    const parsed = JSON.parse(res.content[0].text) as { signature?: string; url?: string }[];
    assert.ok(
        parsed.some((item) => (item.signature ?? "").includes("$df.coalesce") || (item.url ?? "").includes("coalesce")),
        "Should match $df.coalesce case-insensitively"
    );
});

/** 3. Description keyword match */
await test("3. Description keyword match", async () => {
    const res = await lookup({ query: "non-null", maxResults: 5 });
    assertEqual(res.isError, undefined, "Should not be an error");
    const parsed = JSON.parse(res.content[0].text) as { desc?: string; signature?: string }[];
    assert.ok(parsed.length > 0, "Should find entries matching description keyword");
    assert.ok(
        parsed.some((item) => (item.desc ?? "").toLowerCase().includes("non-null") || (item.signature ?? "").toLowerCase().includes("non-null")),
        "At least one result should contain the keyword"
    );
});

/** 4. Class match */
await test("4. Class match", async () => {
    const res = await lookup({ query: "BinaryType", maxResults: 5 });
    assertEqual(res.isError, undefined, "Should not be an error");
    const parsed = JSON.parse(res.content[0].text) as { url?: string; mcpUri?: string; constructor?: unknown; methods?: unknown }[];
    assert.ok(
        parsed.some((item) => (item.mcpUri ?? "").includes("BinaryType") || "constructor" in item || "methods" in item),
        "Should match BinaryType class"
    );
});

/** 5. Type match */
await test("5. Type match", async () => {
    const res = await lookup({ query: "AggFn", maxResults: 5 });
    assertEqual(res.isError, undefined, "Should not be an error");
    const parsed = JSON.parse(res.content[0].text) as { signature?: string; mcpUri?: string }[];
    const match = parsed.find((item) => (item.mcpUri ?? "").includes("AggFn") || (item.signature ?? "").includes("AggFn"));
    assert.ok(match, "Should match AggFn type");
    assert.ok(typeof match.signature === "string", "Type match should include signature");
});

/** 6. Constant match */
await test("6. Constant match", async () => {
    const res = await lookup({ query: "ALL_COLUMNS_MARKER", maxResults: 5 });
    assertEqual(res.isError, undefined, "Should not be an error");
    const parsed = JSON.parse(res.content[0].text) as { value?: unknown; mcpUri?: string }[];
    const match = parsed.find((item) => (item.mcpUri ?? "").includes("ALL_COLUMNS_MARKER") || "value" in item);
    assert.ok(match, "Should match ALL_COLUMNS_MARKER constant");
    assert.ok("value" in match, "Constant match should include value");
});

/** 7. maxResults caps the number of returned items */
await test("7. maxResults caps the number of returned items", async () => {
    const res1 = await lookup({ query: "df", maxResults: 1 });
    const parsed1 = JSON.parse(res1.content[0].text) as unknown[];
    assertEqual(parsed1.length, 1, "maxResults: 1 should return 1 result");

    const res5 = await lookup({ query: "df", maxResults: 5 });
    const parsed5 = JSON.parse(res5.content[0].text) as unknown[];
    assert.ok(parsed5.length <= 5 && parsed5.length > 1, "maxResults: 5 should return between 2 and 5 results");
});

/** 8. No matches returns empty JSON array */
await test("8. No matches returns empty JSON array", async () => {
    const res = await lookup({ query: "zzz_nonexistent_api_zzz", maxResults: 5 });
    assertEqual(res.isError, undefined, "Empty match should not be an error");
    assertEqual(res.content[0].text, "[]", "Should return [] when nothing matches");
});

/** 9. Regex special characters do not crash or error */
await test("9. Regex special characters do not crash or error", async () => {
    const specialQueries = [".*", "(a|b)", "[", "$df.", "\\"];
    for (const query of specialQueries) {
        const res = await lookup({ query, maxResults: 5 });
        assertEqual(res.isError, undefined, `Query "${query}" should not be an error`);
        const parsed = JSON.parse(res.content[0].text) as unknown;
        assert.ok(Array.isArray(parsed), `Query "${query}" should return a valid JSON array`);
        if (query === "$df.") {
            assert.ok(parsed.length > 0, 'Literal "$df." should match $df.* functions');
        }
    }
});

/** 10. Whitespace-only query returns valid JSON without error */
await test("10. Whitespace-only query returns valid JSON without error", async () => {
    const res = await lookup({ query: "   \t\n  ", maxResults: 5 });
    assertEqual(res.isError, undefined, "Whitespace-only query should not be an error");
    const parsed = JSON.parse(res.content[0].text) as unknown;
    assert.ok(Array.isArray(parsed), "Whitespace-only query should return a valid JSON array");
});

/** 11. Leading/trailing spaces in query return valid JSON without error */
await test("11. Leading/trailing spaces in query return valid JSON without error", async () => {
    const res = await lookup({ query: "  $df.all  ", maxResults: 5 });
    assertEqual(res.isError, undefined, "Padded query should not be an error");
    const parsed = JSON.parse(res.content[0].text) as unknown;
    assert.ok(Array.isArray(parsed), "Padded query should return a valid JSON array");
});

/** 12. Single-character query respects maxResults and returns valid JSON */
await test("12. Single-character query respects maxResults and returns valid JSON", async () => {
    const res = await lookup({ query: "a", maxResults: 5 });
    assertEqual(res.isError, undefined, "Single-character query should not be an error");
    const parsed = JSON.parse(res.content[0].text) as unknown[];
    assert.ok(Array.isArray(parsed), "Should return a JSON array");
    assert.ok(parsed.length > 0 && parsed.length <= 5, "Should return between 1 and 5 results");
});

/** 13. Very long query string (1000+ chars) returns empty array without error */
await test("13. Very long query string (1000+ chars) returns empty array without error", async () => {
    const longQuery = "x".repeat(1200);
    const res = await lookup({ query: longQuery, maxResults: 5 });
    assertEqual(res.isError, undefined, "Very long query should not be an error");
    assertEqual(res.content[0].text, "[]", "Very long unmatched query should return []");
});

/** 14. Unicode and emoji query returns empty array without error */
await test("14. Unicode and emoji query returns empty array without error", async () => {
    const res = await lookup({ query: "日本語 🚀 ñ café", maxResults: 5 });
    assertEqual(res.isError, undefined, "Unicode/emoji query should not be an error");
    assertEqual(res.content[0].text, "[]", "Unmatched unicode/emoji query should return []");
});

/** 15. maxResults: 0 returns empty array vs maxResults: 20 returns up to 20 results */
await test("15. maxResults: 0 returns empty array vs maxResults: 20 returns up to 20 results", async () => {
    const res0 = await lookup({ query: "df", maxResults: 0 });
    assertEqual(res0.isError, undefined, "maxResults: 0 should not be an error");
    assertEqual(res0.content[0].text, "[]", "maxResults: 0 should return []");

    const res20 = await lookup({ query: "a", maxResults: 20 });
    assertEqual(res20.isError, undefined, "maxResults: 20 should not be an error");
    const parsed20 = JSON.parse(res20.content[0].text) as unknown[];
    assert.ok(Array.isArray(parsed20), "Should return a JSON array");
    assert.ok(parsed20.length > 5 && parsed20.length <= 20, "maxResults: 20 should return between 6 and 20 results");
});

/** 16. Function matches include params, returns, and examples when present */
await test("16. Function matches include params, returns, and examples when present", async () => {
    const res = await lookup({ query: "$df.", maxResults: 20 });
    assertEqual(res.isError, undefined, "Should not be an error");
    const parsed = JSON.parse(res.content[0].text) as Record<string, unknown>[];
    assert.ok(parsed.length > 0, "Should include function matches");
    assert.ok(parsed.some((fn) => "params" in fn), "At least one function match should include params");
    assert.ok(parsed.some((fn) => "returns" in fn), "At least one function match should include returns");
    assert.ok(parsed.some((fn) => Array.isArray(fn.examples)), "At least one function match should include examples array");
});

/** 17. Class matches include constructor and methods when present */
await test("17. Class matches include constructor and methods when present", async () => {
    const res = await lookup({ query: "BinaryType", maxResults: 20 });
    assertEqual(res.isError, undefined, "Should not be an error");
    const parsed = JSON.parse(res.content[0].text) as Record<string, unknown>[];
    assert.ok(parsed.length > 0, "Should include class matches");
    assert.ok(parsed.some((cls) => "constructor" in cls || "methods" in cls), "Class match should include constructor or methods when present");
});
