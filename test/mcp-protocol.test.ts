import { test, expect, describe } from "bun:test";
import { spawn } from "child_process";

function sendMCP(proc: any, message: object): void {
  const json = JSON.stringify(message);
  const content = `Content-Length: ${Buffer.byteLength(json)}\r\n\r\n${json}`;
  proc.stdin.write(content);
}

function parseMCPResponse(data: string): object | null {
  const headerEnd = data.indexOf("\r\n\r\n");
  if (headerEnd === -1) return null;
  const json = data.slice(headerEnd + 4);
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

describe("MCP Protocol", () => {
  test("initialize returns server info", async () => {
    const proc = spawn("bun", ["run", "src/mcp-server.ts"], {
      stdio: ["pipe", "pipe", "pipe"],
    });

    let response = "";
    proc.stdout.on("data", (data: Buffer) => {
      response += data.toString();
    });

    sendMCP(proc, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "test" },
      },
    });

    await new Promise((r) => setTimeout(r, 500));
    proc.kill();

    const parsed = parseMCPResponse(response);
    expect(parsed).toBeTruthy();
    expect((parsed as any).result?.serverInfo?.name).toBe("dwarf-fortress");
  });

  test("tools/list returns tool definitions", async () => {
    const proc = spawn("bun", ["run", "src/mcp-server.ts"], {
      stdio: ["pipe", "pipe", "pipe"],
    });

    let response = "";
    proc.stdout.on("data", (data: Buffer) => {
      response += data.toString();
    });

    // Initialize first
    sendMCP(proc, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test" } },
    });

    await new Promise((r) => setTimeout(r, 200));
    response = ""; // Clear

    sendMCP(proc, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
      params: {},
    });

    await new Promise((r) => setTimeout(r, 500));
    proc.kill();

    const parsed = parseMCPResponse(response);
    expect(parsed).toBeTruthy();
    expect((parsed as any).result?.tools).toBeDefined();
    expect(Array.isArray((parsed as any).result?.tools)).toBe(true);

    const tools = (parsed as any).result.tools;
    const toolNames = tools.map((t: any) => t.name);
    // Core tools
    expect(toolNames).toContain("connect");
    expect(toolNames).toContain("execute");
    expect(toolNames).toContain("observe");
    expect(toolNames).toContain("act");
    expect(toolNames).toContain("dfhack");
    // New tools
    expect(toolNames).toContain("log_error");
    expect(toolNames).toContain("wait_for");
  });
});
