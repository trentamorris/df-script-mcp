import { registerLlmsResource } from "../../dist/resources/llms.js";
import { assert, assertEqual, captureResource, test } from "../testHelper.ts";

console.log("Running resources/llms.test.ts...");
const { uri, handler } = captureResource(registerLlmsResource);

/** 1. Registers df-script://llms.txt URI */
await test("1. Registers df-script://llms.txt URI", () => {
    assertEqual(uri, "df-script://llms.txt");
});

/** 2. Returns llms.txt text content */
await test("2. Returns llms.txt text content", () => {
    const res = handler();
    assertEqual(res.contents[0].uri, "df-script://llms.txt");
    assertEqual(res.contents[0].mimeType, "text/plain");
    assert.ok(res.contents[0].text.length > 0, "Should return non-empty content");
});
