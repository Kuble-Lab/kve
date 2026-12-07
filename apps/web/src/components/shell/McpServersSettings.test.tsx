// @vitest-environment happy-dom
import type { AdditionalMcpServer, AdditionalMcpServerInput } from "@scarlet/shared";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../lib/client";
import { McpServersSettings } from "./McpServersSettings";

let el: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
});

afterEach(async () => {
  await act(async () => root.unmount());
  el.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const mount = () => act(async () => root.render(<McpServersSettings />));
const buttonByText = (text: string) => [...el.querySelectorAll("button")].find(b => b.textContent?.trim() === text);
const input = (label: string) => el.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const typeInto = (target: HTMLInputElement, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(target, value);
  target.dispatchEvent(new Event("input", { bubbles: true }));
});

function serve(initial: AdditionalMcpServer[]) {
  let current = initial;
  const sent: AdditionalMcpServerInput[][] = [];
  vi.spyOn(api, "mcpServers").mockImplementation(async () => ({ servers: current }));
  vi.spyOn(api, "updateMcpServers").mockImplementation(async servers => {
    sent.push(servers);
    current = servers.map(({ token, ...s }) => ({ ...s, hasToken: token !== undefined ? token !== "" : !!current.find(c => c.id === s.id)?.hasToken }));
    return { servers: current };
  });
  return sent;
}

describe("McpServersSettings", () => {
  it("adds a server with its access key and never shows the key again", async () => {
    const sent = serve([]);
    await mount();
    await act(async () => buttonByText("Add server")!.click());
    await typeInto(input("Server name"), "kuble-creative-director");
    await typeInto(input("Server address"), "https://cd.kuble.ai/mcp");
    await typeInto(input("Access key"), "secret-key");
    await act(async () => buttonByText("Save")!.click());

    expect(sent).toEqual([[{ id: "kuble-creative-director", url: "https://cd.kuble.ai/mcp", enabled: true, token: "secret-key" }]]);
    expect(el.textContent).toContain("kuble-creative-director");
    expect(el.textContent).toContain("Access key saved");
    expect(el.innerHTML).not.toContain("secret-key");
  });

  it("keeps saved keys when toggling, and refuses the reserved name and plain http", async () => {
    const sent = serve([{ id: "kcd", url: "https://cd.kuble.ai/mcp", enabled: true, hasToken: true }]);
    await mount();
    await act(async () => el.querySelector<HTMLButtonElement>('button[aria-label="Use kcd"]')!.click());
    expect(sent[0]).toEqual([{ id: "kcd", url: "https://cd.kuble.ai/mcp", enabled: false }]);

    await act(async () => buttonByText("Add server")!.click());
    await typeInto(input("Server name"), "scarlet");
    await typeInto(input("Server address"), "https://example.com/mcp");
    await act(async () => buttonByText("Save")!.click());
    expect(el.textContent).toContain("reserved");

    await typeInto(input("Server name"), "other");
    await typeInto(input("Server address"), "http://example.com/mcp");
    await act(async () => buttonByText("Save")!.click());
    expect(el.textContent).toContain("https://");
    expect(sent).toHaveLength(1);
  });
});
