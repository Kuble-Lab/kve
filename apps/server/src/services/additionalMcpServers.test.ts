import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { beforeEach, afterEach, expect, it } from "vitest";
import { AdditionalMcpServersInput, TASK_HEADER, ATTEMPT_HEADER } from "@scarlet/shared";
import { createApp, type ScarletApp } from "../app.js";
import { PEER_HEADER } from "../devices/origin.js";
import { accessToken, editorToken } from "../auth.js";
import { additionalMcpServersForHost } from "./additionalMcpServers.js";

let app: ScarletApp, dir: string;
const secret = "opaque-mcp-secret-should-never-be-returned";
const connection = { id: "creative-director", url: "https://mcp.example.test/mcp", enabled: true };
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "kve-mcp-"));
  app = createApp({ dataDir: dir, skillsSeedDir: join(dir, "none"), env: {}, log: () => {} });
});
afterEach(async () => { await app.ctx.close(); await rm(dir, { recursive: true, force: true }); });
async function request(path: string, token: string, method = "GET", body?: unknown) {
  return app.app.request("/api" + path, { method, headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }) });
}
const save = (servers: unknown[]) => request("/settings/mcp-servers", editorToken(app.ctx), "PUT", { servers });

it("stores encrypted owner-only tokens separately and returns only their presence to the editor", async () => {
  const saved = await save([{ ...connection, token: secret }]);
  expect(saved.status).toBe(200);
  expect(await saved.json()).toEqual({ servers: [{ ...connection, hasToken: true }] });
  const database = app.ctx.db.prepare("SELECT json FROM settings WHERE id = 1").get();
  expect(JSON.stringify(database)).not.toContain(secret);
  const file = join(dir, "mcp-credentials.json");
  expect(await readFile(file, "utf8")).not.toContain(secret);
  if (process.platform !== "win32") for (const name of ["mcp-credentials.json", "mcp-credentials.key"]) {
    expect((await stat(join(dir, name))).mode & 0o777).toBe(0o600);
  }
  expect(additionalMcpServersForHost(app.ctx)).toEqual([{ id: connection.id, url: connection.url, token: secret }]);
  for (const path of ["/settings", "/settings/mcp-servers"]) {
    const response = await request(path, editorToken(app.ctx));
    expect(response.status).toBe(200);
    expect(await response.text()).not.toContain(secret);
  }
  expect((await request("/hosts/mcp-servers", editorToken(app.ctx))).status).toBe(403);
  expect((await request("/hosts/mcp-servers", accessToken(app.ctx))).status).toBe(403);
  const registration = await request("/hosts/register", accessToken(app.ctx), "POST", { name: "test", platform: "test", agents: [] });
  const { host: registered, hostSecret } = await registration.json();
  const host = await app.app.request("/api/hosts/mcp-servers", { headers: {
    Authorization: `Bearer ${accessToken(app.ctx)}`, "X-Scarlet-Host-Id": registered.id, "X-Scarlet-Host-Secret": hostSecret,
  } });
  expect(host.status).toBe(200);
  expect(host.headers.get("cache-control")).toBe("no-store");
  expect((await host.json()).servers[0].token).toBe(secret);
  expect((await request("/settings/mcp-servers", accessToken(app.ctx), "PUT", { servers: [] })).status).toBe(403);
});

it("preserves an omitted token across editing and restart, disables, clears and removes credentials", async () => {
  await save([{ ...connection, token: secret }]);
  await app.ctx.close();
  app = createApp({ dataDir: dir, skillsSeedDir: join(dir, "none"), env: {}, log: () => {} });
  expect((await save([{ ...connection, url: "https://mcp.example.test/new" }])).status).toBe(200);
  expect(additionalMcpServersForHost(app.ctx)[0]!.token).toBe(secret);
  await save([{ ...connection, enabled: false }]);
  expect(additionalMcpServersForHost(app.ctx)).toEqual([]);
  const cleared = await save([{ ...connection, token: "" }]);
  expect((await cleared.json()).servers[0].hasToken).toBe(false);
  expect(additionalMcpServersForHost(app.ctx)).toEqual([{ id: connection.id, url: connection.url }]);
  await save([{ ...connection, token: secret }]);
  await save([]);
  await save([connection]);
  expect(additionalMcpServersForHost(app.ctx)[0]!.token).toBeUndefined();
});

it.each([
  [{ ...connection, url: "not a URL" }], [{ ...connection, id: "scarlet" }], [{ ...connection, id: "Not Valid" }], [connection, connection],
  [{ ...connection, url: "http://mcp.example.test/mcp" }], [{ ...connection, url: "https://user:secret@mcp.example.test" }],
  [{ ...connection, url: "https://mcp.example.test/${TOKEN}" }],
  [{ ...connection, token: "secret\nAuthorization: injected" }],
])("rejects invalid settings without reflecting a token", async (...servers) => {
  expect(AdditionalMcpServersInput.safeParse(servers).success).toBe(false);
  const response = await save(servers);
  expect(response.status).toBe(400);
  expect(await response.text()).not.toContain("Authorization: injected");
  expect(app.ctx.settings().additionalMcpServers).toEqual([]);
});

it("never releases credentials to a task or a peer, even with the host's bearer", async () => {
  await save([{ ...connection, token: secret }]);
  for (const extra of [{ [TASK_HEADER]: "task_test", [ATTEMPT_HEADER]: "now" }, { [PEER_HEADER]: "1" }]) {
    const response = await app.app.request("/api/hosts/mcp-servers", { headers: { Authorization: `Bearer ${accessToken(app.ctx)}`, ...extra } });
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain(secret);
  }
});

it("treats names matching object properties as ordinary anonymous connections", async () => {
  const response = await save([{ ...connection, id: "constructor" }]);
  expect(response.status).toBe(200);
  expect((await response.json()).servers[0].hasToken).toBe(false);
  expect(additionalMcpServersForHost(app.ctx)).toEqual([{ id: "constructor", url: connection.url }]);
});

it("accepts ordinary HTTPS query parameters used by MCP servers", async () => {
  const url = "https://mcp.example.test/mcp?api-version=1";
  const response = await save([{ ...connection, url }]);
  expect(response.status).toBe(200);
  expect(additionalMcpServersForHost(app.ctx)[0]!.url).toBe(url);
});
