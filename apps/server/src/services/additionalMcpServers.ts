import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { join } from "node:path";
import { AdditionalMcpServersInput, type AdditionalMcpServerInput } from "@scarlet/shared";
import type { Ctx } from "../context.js";
import { badRequest } from "../errors.js";
import { readPrivateFile, writePrivateFile } from "./youtubeAuth.js";

// Same owner-only AES-GCM file storage as YouTube. The headless engine has no keychain bridge.
function files(ctx: Ctx) {
  return { store: join(ctx.paths.root, "mcp-credentials.json"), key: join(ctx.paths.root, "mcp-credentials.key") };
}
function readTokens(ctx: Ctx): Record<string, string> {
  const paths = files(ctx);
  try {
    const raw = readPrivateFile(paths.store);
    if (!raw) return Object.create(null) as Record<string, string>;
    const key = readPrivateFile(paths.key)?.trim();
    if (!key || !/^[a-f0-9]{64}$/.test(key)) throw new Error();
    const envelope = JSON.parse(raw);
    const decipher = createDecipheriv("aes-256-gcm", Buffer.from(key, "hex"), Buffer.from(envelope.iv, "base64"));
    decipher.setAuthTag(Buffer.from(envelope.tag, "base64"));
    const tokens: unknown = JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.data, "base64")), decipher.final()]).toString("utf8"));
    if (!tokens || typeof tokens !== "object" || Array.isArray(tokens) || Object.values(tokens).some(token => typeof token !== "string")) throw new Error();
    return Object.assign(Object.create(null), tokens) as Record<string, string>;
  } catch {
    // Never pass a crypto/file error or its input to a log, renderer or telemetry.
    throw badRequest("mcp_credentials_unavailable", "Saved MCP credentials could not be read. Restore the private credential files before changing these connections.");
  }
}
function writeTokens(ctx: Ctx, tokens: Record<string, string>) {
  const paths = files(ctx);
  try {
    let key = readPrivateFile(paths.key)?.trim();
    if (!key) {
      key = randomBytes(32).toString("hex");
      writePrivateFile(paths.key, key + "\n");
    }
    if (!/^[a-f0-9]{64}$/.test(key)) throw new Error();
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "hex"), iv);
    const data = Buffer.concat([cipher.update(JSON.stringify(tokens), "utf8"), cipher.final()]);
    writePrivateFile(paths.store, JSON.stringify({ v: 1, iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64") }) + "\n");
  } catch {
    throw badRequest("mcp_credentials_unavailable", "MCP credentials could not be saved privately. No connections were changed.");
  }
}
export function additionalMcpServers(ctx: Ctx) {
  return ctx.settings().additionalMcpServers;
}
export function saveAdditionalMcpServers(ctx: Ctx, input: AdditionalMcpServerInput[]) {
  const parsed = AdditionalMcpServersInput.safeParse(input);
  if (!parsed.success) throw badRequest("invalid_mcp_servers", "Use unique names (lowercase letters, digits and hyphens, except scarlet), HTTPS URLs without embedded credentials or fragments, and valid bearer tokens.");
  const previous = readTokens(ctx);
  const tokens: Record<string, string> = Object.create(null);
  const servers = parsed.data.map(({ token, ...server }) => {
    const saved = token === undefined ? previous[server.id] : token.trim();
    if (saved) tokens[server.id] = saved;
    return { ...server, hasToken: !!saved };
  });
  writeTokens(ctx, tokens);
  ctx.repos.settings.update({ additionalMcpServers: servers });
  return servers;
}
/** Host-only: never called by a settings read or included in task prompts. */
export function additionalMcpServersForHost(ctx: Ctx) {
  const tokens = readTokens(ctx);
  return additionalMcpServers(ctx).filter(server => server.enabled).flatMap(({ hasToken, ...server }) => {
    // A missing credential must not silently turn an authenticated connection into an anonymous one.
    if (hasToken && !tokens[server.id]) return [];
    return [{ id: server.id, url: server.url, ...(tokens[server.id] && { token: tokens[server.id] }) }];
  });
}
