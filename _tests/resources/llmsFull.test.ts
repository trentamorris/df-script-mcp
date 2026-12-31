import { registerLlmsFullResource } from "../../dist/resources/llmsFull.js";
import { assert, assertEqual, captureResource, test } from "../testHelper.ts";

console.log("Running resources/llmsFull.test.ts...");
const { uri, handler } = captureResource(registerLlmsFullResource);

/** 1. Registers df-script://llms-full.txt URI */
await test("1. Registers df-script://llms-full.txt URI", () => {
    assertEqual(uri, "df-script://llms-full.txt");
});

/** 2. Returns llms-full.txt text content */
await test("2. Returns llms-full.txt text content", () => {
    const res = handler();
    assertEqual(res.contents[0].uri, "df-script://llms-full.txt");
    assertEqual(res.contents[0].mimeType, "text/plain");
    assert.ok(res.contents[0].text.length > 0, "Should return non-empty content");
});
