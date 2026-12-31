import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { registerRunQueryTool } from "../../dist/tools/runQuery.js";
import { assert, assertDeepEqual, assertEqual, captureTool, test } from "../testHelper.ts";

console.log("Running tools/runQuery.test.ts...");

type RunQueryArgs = {
    inputFilePaths: Record<string, string>;
    inputExpression: string;
    outputFilePath?: string;
    executionTimeoutMs: number;
};

const runQuery = captureTool<RunQueryArgs>(registerRunQueryTool);
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "df-script-mcp-query-"));

const csvPath = path.join(tmpDir, "data.csv");
const tsvPath = path.join(tmpDir, "data.tsv");
const psvPath = path.join(tmpDir, "data.psv");
const jsonPath = path.join(tmpDir, "data.json");
const ndjsonPath = path.join(tmpDir, "data.ndjson");
const jsonlPath = path.join(tmpDir, "data.jsonl");
const ordersPath = path.join(tmpDir, "orders.csv");
const usersPath = path.join(tmpDir, "users.csv");
const badExtPath = path.join(tmpDir, "notes.txt");

fs.writeFileSync(csvPath, "a,b\n1,x\n2,y\n3,z\n", "utf8");
fs.writeFileSync(tsvPath, "a\tb\n1\tx\n2\ty\n3\tz\n", "utf8");
fs.writeFileSync(psvPath, "a|b\n1|x\n2|y\n3|z\n", "utf8");
fs.writeFileSync(jsonPath, JSON.stringify([{ a: 1, b: "x" }, { a: 2, b: "y" }, { a: 3, b: "z" }]), "utf8");
fs.writeFileSync(ndjsonPath, '{"a":1,"b":"x"}\n{"a":2,"b":"y"}\n{"a":3,"b":"z"}\n', "utf8");
fs.writeFileSync(jsonlPath, '{"a":1,"b":"x"}\n{"a":2,"b":"y"}\n{"a":3,"b":"z"}\n', "utf8");
fs.writeFileSync(ordersPath, "id,userId,amount\n10,1,50\n11,2,75\n12,1,25\n", "utf8");
fs.writeFileSync(usersPath, "id,name\n1,Alice\n2,Bob\n", "utf8");
fs.writeFileSync(badExtPath, "not a dataframe\n", "utf8");

try {
    await test("1. Reads all supported input file formats (CSV, TSV, PSV, JSON, NDJSON, JSONL)", async () => {
        const formatFiles = [
            { label: "CSV", file: csvPath },
            { label: "TSV", file: tsvPath },
            { label: "PSV", file: psvPath },
            { label: "JSON", file: jsonPath },
            { label: "NDJSON", file: ndjsonPath },
            { label: "JSONL", file: jsonlPath }
        ];
        for (const { label, file } of formatFiles) {
            const res = await runQuery({
                inputFilePaths: { df: file },
                inputExpression: "({ shape: df.shape, cols: df.columns })",
                executionTimeoutMs: 5000
            });
            assertEqual(res.isError, undefined, `${label} should load without error`);
            const parsed = JSON.parse(res.content[0].text) as { shape: [number, number]; cols: string[] };
            assertDeepEqual(parsed.shape, [3, 2], `${label} shape should be [3, 2]`);
            assertDeepEqual(parsed.cols, ["a", "b"], `${label} columns should be ["a", "b"]`);
        }
    });

    await test("2. Supports multi-file join via named bindings and via dfs.*", async () => {
        const namedRes = await runQuery({
            inputFilePaths: { orders: ordersPath, users: usersPath },
            inputExpression: 'orders.join(users, { leftOn: "userId", rightOn: "id" }).select(["userId", "name", "amount"]).shape',
            executionTimeoutMs: 5000
        });
        assertEqual(namedRes.isError, undefined, "Named bindings join should not error");
        assertDeepEqual(JSON.parse(namedRes.content[0].text), [3, 3], "Joined shape should be [3, 3]");

        const dfsRes = await runQuery({
            inputFilePaths: { orders: ordersPath, users: usersPath },
            inputExpression: 'dfs.orders.join(dfs.users, { leftOn: "userId", rightOn: "id" }).filter($df.col("amount").gt(50)).height',
            executionTimeoutMs: 5000
        });
        assertEqual(dfsRes.isError, undefined, "dfs.* join should not error");
        assertEqual(JSON.parse(dfsRes.content[0].text), 1, "Filtered dfs.* join height should be 1");
    });

    await test("3. Evaluates multi-statement JS expressions", async () => {
        const res = await runQuery({
            inputFilePaths: { df: csvPath },
            inputExpression: 'const x = df.filter($df.col("a").ge(2)); ({ shape: x.shape, schema: x.schema, cols: x.columns })',
            executionTimeoutMs: 5000
        });
        assertEqual(res.isError, undefined, "Multi-statement expression should not error");
        const parsed = JSON.parse(res.content[0].text) as { shape: [number, number]; schema: Record<string, string>; cols: string[] };
        assertDeepEqual(parsed.shape, [2, 2], "Filtered shape should be [2, 2]");
        assertDeepEqual(parsed.cols, ["a", "b"], "Columns should be ['a', 'b']");
        assert("a" in parsed.schema && "b" in parsed.schema, "Schema should include columns a and b");
    });

    await test("4. Handles scalar output types (number, string, boolean, null)", async () => {
        const numRes = await runQuery({ inputFilePaths: { df: csvPath }, inputExpression: "df.height", executionTimeoutMs: 5000 });
        assertEqual(numRes.isError, undefined, "Number result should not error");
        assertEqual(JSON.parse(numRes.content[0].text), 3, "df.height should be 3");

        const strRes = await runQuery({ inputFilePaths: { df: csvPath }, inputExpression: '"hello"', executionTimeoutMs: 5000 });
        assertEqual(strRes.isError, undefined, "String result should not error");
        assertEqual(JSON.parse(strRes.content[0].text), "hello", "String result should be 'hello'");

        const boolRes = await runQuery({ inputFilePaths: { df: csvPath }, inputExpression: "df.height === 3", executionTimeoutMs: 5000 });
        assertEqual(boolRes.isError, undefined, "Boolean result should not error");
        assertEqual(JSON.parse(boolRes.content[0].text), true, "Boolean result should be true");

        const nullRes = await runQuery({ inputFilePaths: { df: csvPath }, inputExpression: "null", executionTimeoutMs: 5000 });
        assertEqual(nullRes.isError, undefined, "Null result should not error");
        assertEqual(JSON.parse(nullRes.content[0].text), null, "Null result should be null");
    });

    await test("5. Handles array and object output types (columns, shape, toDict)", async () => {
        const colsRes = await runQuery({ inputFilePaths: { df: csvPath }, inputExpression: "df.columns", executionTimeoutMs: 5000 });
        assertEqual(colsRes.isError, undefined, "df.columns should not error");
        assertDeepEqual(JSON.parse(colsRes.content[0].text), ["a", "b"], "df.columns should match");

        const shapeRes = await runQuery({ inputFilePaths: { df: csvPath }, inputExpression: "df.shape", executionTimeoutMs: 5000 });
        assertEqual(shapeRes.isError, undefined, "df.shape should not error");
        assertDeepEqual(JSON.parse(shapeRes.content[0].text), [3, 2], "df.shape should match");

        const dictRes = await runQuery({
            inputFilePaths: { df: csvPath },
            inputExpression: 'df.select(["b"]).toDict()',
            executionTimeoutMs: 5000
        });
        assertEqual(dictRes.isError, undefined, "toDict on string column should not error");
        assertDeepEqual(JSON.parse(dictRes.content[0].text), { b: ["x", "y", "z"] }, "toDict output should match");
    });

    await test("6. Writes outputFilePath for CSV, TSV, PSV, JSON, NDJSON, and JSONL", async () => {
        const exts = [".csv", ".tsv", ".psv", ".json", ".ndjson", ".jsonl"];
        for (const ext of exts) {
            const outPath = path.join(tmpDir, `out${ext}`);
            const res = await runQuery({
                inputFilePaths: { df: csvPath },
                inputExpression: 'df.filter($df.col("a").ge(2)).select(["b"])',
                outputFilePath: outPath,
                executionTimeoutMs: 5000
            });
            assertEqual(res.isError, undefined, `Writing ${ext} should not error: ${res.content[0].text}`);
            assert(fs.existsSync(outPath), `Output file ${ext} should exist`);
            assert(fs.statSync(outPath).size > 0, `Output file ${ext} should be non-empty`);
        }
    });

    await test("7. Returns error when outputFilePath is used with non-DataFrame result", async () => {
        const outPath = path.join(tmpDir, "invalid-out.csv");
        const res = await runQuery({
            inputFilePaths: { df: csvPath },
            inputExpression: "df.height",
            outputFilePath: outPath,
            executionTimeoutMs: 5000
        });
        assertEqual(res.isError, true, "Non-DataFrame with outputFilePath should return isError: true");
        assertEqual(
            res.content[0].text,
            "outputFilePath requires the expression to return a DataFrame.",
            "Error message should explain outputFilePath requires a DataFrame"
        );
    });

    await test("8. Returns error when outputFilePath has unsupported extension", async () => {
        const outPath = path.join(tmpDir, "out.txt");
        const res = await runQuery({
            inputFilePaths: { df: csvPath },
            inputExpression: "df",
            outputFilePath: outPath,
            executionTimeoutMs: 5000
        });
        assertEqual(res.isError, true, "Unsupported outputFilePath extension should return isError: true");
        assert(res.content[0].text.includes("Unsupported outputFilePath extension"), "Error message should mention unsupported output extension");
    });

    await test("9. Returns error when inputFilePaths is empty", async () => {
        const res = await runQuery({
            inputFilePaths: {},
            inputExpression: "1 + 1",
            executionTimeoutMs: 5000
        });
        assertEqual(res.isError, true, "Empty inputFilePaths should return isError: true");
        assert(res.content[0].text.includes("inputFilePaths"), "Error message should mention inputFilePaths");
    });

    await test("10. Returns error for missing input file", async () => {
        const res = await runQuery({
            inputFilePaths: { df: path.join(tmpDir, "missing.csv") },
            inputExpression: "df",
            executionTimeoutMs: 5000
        });
        assertEqual(res.isError, true, "Missing input file should return isError: true");
        assert(res.content[0].text.includes("File not found"), "Error message should mention file not found");
    });

    await test("11. Returns error for unsupported input file extension", async () => {
        const res = await runQuery({
            inputFilePaths: { df: badExtPath },
            inputExpression: "df",
            executionTimeoutMs: 5000
        });
        assertEqual(res.isError, true, "Unsupported input file extension should return isError: true");
        assert(res.content[0].text.includes("Unsupported file extension"), "Error message should mention unsupported extension");
    });

    await test("12. Returns error for invalid JS syntax", async () => {
        const res = await runQuery({
            inputFilePaths: { df: csvPath },
            inputExpression: "df.filter((",
            executionTimeoutMs: 5000
        });
        assertEqual(res.isError, true, "Invalid JS syntax should return isError: true");
    });

    await test("13. Returns error for runtime error (undefined variable)", async () => {
        const res = await runQuery({
            inputFilePaths: { df: csvPath },
            inputExpression: "nonExistentVar.foo()",
            executionTimeoutMs: 5000
        });
        assertEqual(res.isError, true, "Undefined variable should return isError: true");
    });

    await test("14. Triggers timeout error on infinite loop via executionTimeoutMs", async () => {
        const res = await runQuery({
            inputFilePaths: { df: csvPath },
            inputExpression: "while (true) {}",
            executionTimeoutMs: 100
        });
        assertEqual(res.isError, true, "Infinite loop should return isError: true");
        assert(res.content[0].text.toLowerCase().includes("timed out"), "Error message should mention timeout");
    });
    /** 15. Reserved inputFilePaths keys ($df, DataFrame, dfs) return error */
    await test("15. Reserved inputFilePaths keys return error", async () => {
        for (const reserved of ["$df", "DataFrame", "dfs"]) {
            const res = await runQuery({
                inputFilePaths: { [reserved]: csvPath },
                inputExpression: "1",
                executionTimeoutMs: 5000
            });
            assertEqual(res.isError, true, `Reserved key "${reserved}" should return isError: true`);
            assert.match(res.content[0].text, /Reserved inputFilePaths key/);
        }
    });

    await test("16. Sandbox isolation (process, require, fs unavailable)", async () => {
        for (const expr of ["process.env", 'require("node:fs")', "fs.existsSync('.')"]) {
            const res = await runQuery({
                inputFilePaths: { df: csvPath },
                inputExpression: expr,
                executionTimeoutMs: 5000
            });
            assertEqual(res.isError, true, `Expression "${expr}" should be blocked with isError: true`);
        }
    });

    await test("17. Prototype keys in inputFilePaths return error", async () => {
        for (const key of ["constructor", "toString", "__proto__"]) {
            const inputFilePaths = Object.create(null) as Record<string, string>;
            inputFilePaths[key] = csvPath;
            const res = await runQuery({
                inputFilePaths,
                inputExpression: "1",
                executionTimeoutMs: 5000
            });
            assertEqual(res.isError, true, `Prototype key "${key}" should return isError: true`);
        }
    });

    await test("18. Non-identifier key in inputFilePaths accessible via dfs[key]", async () => {
        const res = await runQuery({
            inputFilePaths: { "my-file": csvPath },
            inputExpression: 'dfs["my-file"].height',
            executionTimeoutMs: 5000
        });
        assertEqual(res.isError, undefined, `Non-identifier key should not error: ${res.content[0].text}`);
        assertEqual(JSON.parse(res.content[0].text), 3, 'dfs["my-file"].height should be 3');
    });

    await test("19. Malformed / empty input files handled cleanly or return error", async () => {
        const emptyCsvPath = path.join(tmpDir, "empty.csv");
        const badJsonPath = path.join(tmpDir, "bad.json");
        fs.writeFileSync(emptyCsvPath, "", "utf8");
        fs.writeFileSync(badJsonPath, "{invalid json", "utf8");

        const emptyRes = await runQuery({
            inputFilePaths: { df: emptyCsvPath },
            inputExpression: "df.height",
            executionTimeoutMs: 5000
        });
        assert(emptyRes.isError === true || JSON.parse(emptyRes.content[0].text) === 0, "0-byte CSV should error cleanly or have height 0");

        const badJsonRes = await runQuery({
            inputFilePaths: { df: badJsonPath },
            inputExpression: "df",
            executionTimeoutMs: 5000
        });
        assertEqual(badJsonRes.isError, true, "Invalid JSON syntax should return isError: true");
    });

    await test("20. Circular return value returns error", async () => {
        const res = await runQuery({
            inputFilePaths: { df: csvPath },
            inputExpression: "const a = {}; a.self = a; a",
            executionTimeoutMs: 5000
        });
        assertEqual(res.isError, true, "Circular object should return isError: true");
    });

    await test("21. Non-JSON scalars (NaN, Infinity, undefined)", async () => {
        const nanRes = await runQuery({ inputFilePaths: { df: csvPath }, inputExpression: "NaN", executionTimeoutMs: 5000 });
        assertEqual(nanRes.isError, undefined, "NaN should not error");
        assertEqual(nanRes.content[0].text, "null", "NaN should serialize to null");

        const infRes = await runQuery({ inputFilePaths: { df: csvPath }, inputExpression: "Infinity", executionTimeoutMs: 5000 });
        assertEqual(infRes.isError, undefined, "Infinity should not error");
        assertEqual(infRes.content[0].text, "null", "Infinity should serialize to null");

        const undefRes = await runQuery({ inputFilePaths: { df: csvPath }, inputExpression: "undefined", executionTimeoutMs: 5000 });
        assertEqual(undefRes.isError, undefined, "undefined should not crash");
    });

    await test("22. Case-insensitive input file extensions (.CSV, .JSON)", async () => {
        const upperCsvPath = path.join(tmpDir, "upper.CSV");
        const upperJsonPath = path.join(tmpDir, "upper.JSON");
        fs.writeFileSync(upperCsvPath, "a,b\n1,x\n2,y\n", "utf8");
        fs.writeFileSync(upperJsonPath, JSON.stringify([{ a: 1, b: "x" }]), "utf8");

        const csvRes = await runQuery({ inputFilePaths: { df: upperCsvPath }, inputExpression: "df.height", executionTimeoutMs: 5000 });
        assertEqual(csvRes.isError, undefined, ".CSV should load without error");
        assertEqual(JSON.parse(csvRes.content[0].text), 2, ".CSV height should be 2");

        const jsonRes = await runQuery({ inputFilePaths: { df: upperJsonPath }, inputExpression: "df.height", executionTimeoutMs: 5000 });
        assertEqual(jsonRes.isError, undefined, ".JSON should load without error");
        assertEqual(JSON.parse(jsonRes.content[0].text), 1, ".JSON height should be 1");
    });

    await test("23. Uppercase outputFilePath extension (.CSV)", async () => {
        const outUpperCsv = path.join(tmpDir, "OUT_UPPER.CSV");
        const res = await runQuery({
            inputFilePaths: { df: csvPath },
            inputExpression: 'df.select(["b"])',
            outputFilePath: outUpperCsv,
            executionTimeoutMs: 5000
        });
        assertEqual(res.isError, undefined, `Writing .CSV should not error: ${res.content[0].text}`);
        assert(fs.existsSync(outUpperCsv), "OUT_UPPER.CSV should exist");
        assert(fs.statSync(outUpperCsv).size > 0, "OUT_UPPER.CSV should be non-empty");
    });

    await test("24. df.partitionBy(...) with outputFilePath returns error", async () => {
        const outPath = path.join(tmpDir, "partition-out.csv");
        const res = await runQuery({
            inputFilePaths: { df: csvPath },
            inputExpression: 'df.partitionBy("b")',
            outputFilePath: outPath,
            executionTimeoutMs: 5000
        });
        assertEqual(res.isError, true, "partitionBy with outputFilePath should return isError: true");
        assertEqual(
            res.content[0].text,
            "outputFilePath requires the expression to return a DataFrame.",
            "Error message should explain outputFilePath requires a DataFrame"
        );
    });

    await test("25. Unicode and spaces in CSV values", async () => {
        const unicodeCsvPath = path.join(tmpDir, "unicode.csv");
        fs.writeFileSync(unicodeCsvPath, 'id,label\n1,"héllo wörld"\n2,"日本語 テスト"\n', "utf8");
        const res = await runQuery({
            inputFilePaths: { df: unicodeCsvPath },
            inputExpression: 'df.select(["label"]).toDict()',
            executionTimeoutMs: 5000
        });
        assertEqual(res.isError, undefined, `Unicode CSV should not error: ${res.content[0].text}`);
        assertDeepEqual(JSON.parse(res.content[0].text), { label: ["héllo wörld", "日本語 テスト"] }, "Unicode/spaced values should match");
    });

    await test("26. Empty DataFrame output (0 rows after filter)", async () => {
        const outPath = path.join(tmpDir, "empty-out.csv");
        const res = await runQuery({
            inputFilePaths: { df: csvPath },
            inputExpression: 'df.filter($df.col("a").gt(999)).select(["b"])',
            outputFilePath: outPath,
            executionTimeoutMs: 5000
        });
        assertEqual(res.isError, undefined, `Empty DataFrame output should not error: ${res.content[0].text}`);
        assert(fs.existsSync(outPath), "empty-out.csv should exist");
    });
} finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
}
