import { expect, it } from "vitest";
import { buildClaudeCommand } from "./claude.js";
import { buildCodexCommand, codexServerArgs } from "./codex.js";
import { additionalAcpServers, additionalMcpEnv, withMcpRedaction, type RunAgentOptions } from "./types.js";
const token = "an-opaque-secret-token";
const mcp = { command: "node", args: ["mcp.js"], env: {}, additionalServers: [{ id: "creative-director", url: "https://mcp.example.test/mcp", token }] };
const workspace = { readDirs: [] };
const base = { instruction: "Edit", systemPrompt: "SYS", mcp, cwd: "/w", workspace };
it("gives Claude only env references and the additional tool grant, retaining strict mode", () => {
  const command = buildClaudeCommand(base, "claude", "/w/.scarlet");
  const config = JSON.parse(command.files["/w/.scarlet/mcp.json"]!);
  expect(config.mcpServers["creative-director"]).toEqual({ type: "http", url: mcp.additionalServers[0]!.url,
    headers: { Authorization: "Bearer ${KVE_MCP_CREATIVE_DIRECTOR_TOKEN}" } });
  expect(command.args).toContain("--strict-mcp-config");
  expect(command.args).toContain("--restricted");
  expect(command.args[command.args.indexOf("--allowedTools") + 1]).toContain("mcp__creative-director__*");
  expect(JSON.stringify(command)).not.toContain(token);
  const side = buildClaudeCommand({ ...base, workspace: undefined }, "claude", "/w/.scarlet");
  expect(side.files["/w/.scarlet/mcp.json"]).not.toContain("creative-director");
  expect(additionalMcpEnv(mcp, workspace)).toEqual({ KVE_MCP_CREATIVE_DIRECTOR_TOKEN: token });
  expect(additionalMcpEnv(mcp, undefined)).toEqual({});
});
it("gives Codex exec and App Server optional HTTP MCP and an env variable name, keeping credentials out of the shell", () => {
  const commands = [buildCodexCommand(base, "codex", "/w/.scarlet").args, codexServerArgs({ ...base, agent: "codex", onEvent: () => {} }, undefined)];
  for (const args of commands) {
    expect(args).toContain('mcp_servers.creative-director.url="https://mcp.example.test/mcp"');
    expect(args).toContain('mcp_servers.creative-director.bearer_token_env_var="KVE_MCP_CREATIVE_DIRECTOR_TOKEN"');
    expect(args).toContain('mcp_servers.creative-director.default_tools_approval_mode="approve"');
    expect(args).toContain("mcp_servers.creative-director.required=false");
    expect(args).toContain('shell_environment_policy.exclude=["SCARLET_*","KVE_MCP_*_TOKEN"]');
    expect(args.join(" ")).not.toContain(token);
  }
  expect(buildCodexCommand({ ...base, workspace: undefined }, "codex", "/w/.scarlet").args.join(" ")).not.toContain("creative-director");
});
it("gives ACP the HTTP headers only with workspace and advertised HTTP capability", () => {
  expect(additionalAcpServers(mcp, workspace, true)).toEqual([{ type: "http", name: "creative-director", url: mcp.additionalServers[0]!.url,
    headers: [{ name: "Authorization", value: `Bearer ${token}` }] }]);
  expect(additionalAcpServers(mcp, workspace, false)).toEqual([]);
  expect(additionalAcpServers(mcp, undefined, true)).toEqual([]);
});
it("redacts errors, logs, results and nested event data after parsing", async () => {
  const seen: unknown[] = [];
  const opts: RunAgentOptions = { ...base, agent: "claude", onEvent: event => seen.push(event), log: text => seen.push(text) };
  const result = await withMcpRedaction(opts, async run => {
    run.log!(token);
    run.onEvent({ type: "error", text: token, data: { nested: [token], [token]: "echoed header" } });
    return { ok: false, summary: token, error: token, question: token };
  });
  expect(JSON.stringify([seen, result])).not.toContain(token);
  expect(result.error).toBe("[redacted]");
});

it("grants an explicitly configured ACP identity without trusting its display title", async () => {
  const { isAdditionalMcpPermission } = await import("./geminiAcp.js");
  const ids = ["creative-director"];
  expect(isAdditionalMcpPermission({ toolCall: { _meta: { server: ids[0] } } }, ids)).toBe(true);
  expect(isAdditionalMcpPermission({ toolCall: { name: "mcp_creative-director_render" } }, ids)).toBe(true);
  expect(isAdditionalMcpPermission({ toolCall: { _meta: { server: "unknown" }, name: "mcp_creative-director_render" } }, ids)).toBe(false);
  expect(isAdditionalMcpPermission({ toolCall: { name: "read_file", title: "mcp_creative-director_render" } }, ids)).toBe(false);
});
