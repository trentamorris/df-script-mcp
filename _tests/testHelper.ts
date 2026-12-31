import assert from "node:assert/strict";
import type { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";

export type ResourceResult = {
    contents: { uri: string; mimeType: string; text: string }[];
};

export type StaticResourceHandler = () => ResourceResult;
export type TemplateResourceHandler = (uri: URL, variables: Record<string, string | string[]>) => ResourceResult;

export type ToolResult = {
    content: { type: "text"; text: string }[];
    isError?: boolean;
};

export type ToolHandler<TArgs> = (args: TArgs) => Promise<ToolResult>;

export function captureTool<TArgs>(register: (server: McpServer) => void): ToolHandler<TArgs> {
    let handler!: ToolHandler<TArgs>;
    const mockServer = {
        registerTool: (_name: string, _config: unknown, fn: ToolHandler<TArgs>) => {
            handler = fn;
        }
    } as unknown as McpServer;
    register(mockServer);
    return handler;
}

export function captureResource(register: (server: McpServer) => void): { uri: string; handler: StaticResourceHandler } {
    let uri = "";
    let handler!: StaticResourceHandler;
    const mockServer = {
        registerResource: (_name: string, resourceUri: string, _meta: unknown, fn: StaticResourceHandler) => {
            uri = resourceUri;
            handler = fn;
        }
    } as unknown as McpServer;
    register(mockServer);
    return { uri, handler };
}

export function captureResourceTemplate(register: (server: McpServer) => void): { template: ResourceTemplate; handler: TemplateResourceHandler } {
    let template!: ResourceTemplate;
    let handler!: TemplateResourceHandler;
    const mockServer = {
        registerResource: (_name: string, tmpl: ResourceTemplate, _meta: unknown, fn: TemplateResourceHandler) => {
            template = tmpl;
            handler = fn;
        }
    } as unknown as McpServer;
    register(mockServer);
    return { template, handler };
}

export function assertEqual<T>(actual: T, expected: T, message?: string): void {
    assert.strictEqual(actual, expected, message);
}

export function assertDeepEqual<T>(actual: T, expected: T, message?: string): void {
    assert.deepStrictEqual(actual, expected, message);
}

export function test(name: string, fn: () => void | Promise<void>): Promise<void> {
    return Promise.resolve()
        .then(fn)
        .then(() => console.log(`  PASS  ${name}`))
        .catch((err) => {
            console.error(`  FAIL  ${name}`);
            throw err;
        });
}

export { assert };
