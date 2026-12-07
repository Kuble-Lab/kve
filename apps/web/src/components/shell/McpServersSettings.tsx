import { useEffect, useState } from "react";
import type { AdditionalMcpServer, AdditionalMcpServerInput } from "@scarlet/shared";
import { errorMessage } from "../../lib/client";
import { computerApi } from "../../lib/computerApi";
import { InlineError, SectionTitle, Toggle } from "../ui/primitives";

interface Draft {
  /** The id being edited, or null for a new server. */
  original: string | null;
  id: string;
  url: string;
  token: string;
}

const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Keeps every saved token: a server sent without `token` keeps the one it has. */
const asInput = (servers: AdditionalMcpServer[]): AdditionalMcpServerInput[] =>
  servers.map(({ id, url, enabled }) => ({ id, url, enabled }));

function draftProblem(draft: Draft, servers: AdditionalMcpServer[]): string {
  const id = draft.id.trim();
  if (!NAME.test(id) || id.length > 48) return "Use a short name of lowercase letters, digits and dashes.";
  if (id === "scarlet") return "The name scarlet is reserved.";
  if (servers.some(s => s.id === id && s.id !== draft.original)) return "Another server already has that name.";
  try {
    if (new URL(draft.url.trim()).protocol !== "https:") return "The address must start with https://.";
  } catch {
    return "Enter the server's full https:// address.";
  }
  return "";
}

/** Settings › Advanced: further HTTP MCP servers handed to the model next to Scarlet's own tools. */
export function McpServersSettings() {
  const [servers, setServers] = useState<AdditionalMcpServer[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    computerApi().mcpServers()
      .then(r => { if (live) setServers(r.servers); })
      .catch(err => { if (live) { setServers([]); setError(errorMessage(err)); } });
    return () => { live = false; };
  }, []);

  async function save(next: AdditionalMcpServerInput[]) {
    setBusy(true);
    setError("");
    try {
      const r = await computerApi().updateMcpServers(next);
      setServers(r.servers);
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!servers) return null;

  async function saveDraft() {
    if (!draft || !servers) return;
    const problem = draftProblem(draft, servers);
    if (problem) { setError(problem); return; }
    const entry: AdditionalMcpServerInput = { id: draft.id.trim(), url: draft.url.trim(), enabled: true };
    // A blank token keeps the saved one when editing; a new server without one simply has none.
    if (draft.token.trim()) entry.token = draft.token.trim();
    const rest = asInput(servers);
    const next = draft.original === null
      ? [...rest, entry]
      : rest.map(s => s.id === draft.original ? { ...entry, enabled: s.enabled } : s);
    if (await save(next)) setDraft(null);
  }

  return (
    <section className="card p-5" aria-label="Additional MCP servers" id="mcp-servers">
      <SectionTitle
        right={!draft && (
          <button type="button" className="btn-ghost text-[12px]" disabled={busy}
            onClick={() => { setError(""); setDraft({ original: null, id: "", url: "", token: "" }); }}>
            Add server
          </button>
        )}
      >
        Additional MCP servers
      </SectionTitle>
      <p className="text-[12.5px] text-muted mb-4">
        Give the model more tools while it edits, next to Scarlet's own. Each server is reached over HTTPS; its access key stays on this computer.
      </p>
      {servers.length > 0 && (
        <ul className="divide-y divide-line/60">
          {servers.map(server => (
            <li key={server.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-fg">{server.id}</div>
                <p className="mt-0.5 truncate font-mono text-[11.5px] text-muted">{server.url}</p>
                <p className="mt-0.5 text-[11.5px] text-dim">{server.hasToken ? "Access key saved" : "No access key"}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button type="button" className="btn-quiet text-[12px] py-1 px-2" disabled={busy}
                  onClick={() => { setError(""); setDraft({ original: server.id, id: server.id, url: server.url, token: "" }); }}>
                  Edit
                </button>
                <button type="button" className="btn-quiet text-[12px] py-1 px-2" disabled={busy}
                  onClick={() => void save(asInput(servers).filter(s => s.id !== server.id))}>
                  Remove
                </button>
                <Toggle
                  checked={server.enabled}
                  disabled={busy}
                  label={`Use ${server.id}`}
                  onChange={v => void save(asInput(servers).map(s => s.id === server.id ? { ...s, enabled: v } : s))}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      {draft && (
        <div className={servers.length > 0 ? "mt-4 border-t border-line/60 pt-4" : ""}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="label">Name</div>
              <input aria-label="Server name" className="field font-mono text-[12px]" value={draft.id}
                onChange={e => setDraft({ ...draft, id: e.target.value })}
                placeholder="kuble-creative-director" autoComplete="off" spellCheck={false} />
            </div>
            <div>
              <div className="label">Address</div>
              <input aria-label="Server address" className="field font-mono text-[12px]" value={draft.url}
                onChange={e => setDraft({ ...draft, url: e.target.value })}
                placeholder="https://cd.kuble.ai/mcp" autoComplete="off" spellCheck={false} />
            </div>
            <div className="sm:col-span-2">
              <div className="label">Access key (sent as Bearer token)</div>
              <input aria-label="Access key" type="password" className="field font-mono text-[12px]" value={draft.token}
                onChange={e => setDraft({ ...draft, token: e.target.value })}
                placeholder={draft.original && servers.find(s => s.id === draft.original)?.hasToken ? "Saved (leave blank to keep)" : "Paste access key (optional)"}
                autoComplete="off" spellCheck={false} />
            </div>
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" className="btn-ghost text-[12px]" disabled={busy} onClick={() => { setDraft(null); setError(""); }}>
              Cancel
            </button>
            <button type="button" className="btn-primary text-[12px]" disabled={busy} onClick={() => void saveDraft()}>
              Save
            </button>
          </div>
        </div>
      )}
      <InlineError>{error}</InlineError>
    </section>
  );
}
