import { useEffect, useRef, useState } from "react";
import { desktop } from "../../lib/desktop";
import { DialogSurface, Icon } from "../ui/primitives";

export interface MotionSelection {
  project: string;
  files: { key: string; file: File }[];
}

const BLOCK = 1024 * 1024;

// No source paths, credentials or app APIs cross the sandbox. Only the host's own
// button can start a transfer. The native renderer rebuilds all media references.
export async function renderSelection(selection: MotionSelection, signal: AbortSignal, status: (text: string) => void) {
  if (typeof selection?.project !== "string" || !Array.isArray(selection.files)) throw new Error("Invalid motion project.");
  const slots = selection.files.map(({ key, file }) => {
    if (typeof key !== "string" || !(file instanceof File)) throw new Error("Select the media used in this scene.");
    return { key, extension: file.name.split(".").at(-1)!.toLowerCase(), size: file.size };
  });
  signal.throwIfAborted();
  const ticket = await desktop.beginMotion(selection.project, slots);
  const cancel = () => { void desktop.cancelMotion(ticket).catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    for (const [index, { file }] of selection.files.entries()) {
      status("Preparing file " + (index + 1) + " of " + slots.length);
      for (let offset = 0; offset < file.size; offset += BLOCK) {
        signal.throwIfAborted();
        const bytes = await file.slice(offset, offset + BLOCK).arrayBuffer();
        signal.throwIfAborted();
        await desktop.writeMotion(ticket, index, new Uint8Array(bytes));
      }
    }
    signal.throwIfAborted();
    status("Rendering on this computer…");
    const path = await desktop.renderMotion(ticket);
    signal.throwIfAborted();
    return path;
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

const explanation = (error: unknown) => error instanceof Error ? error.message : String(error);

export function MotionPanel({ onClose, onAdd }: { onClose(): void; onAdd(path: string): Promise<void> }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const current = useRef<AbortController | null>(null);
  const [source, setSource] = useState("");
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("");
  const [ready, setReady] = useState(false);
  const [discard, setDiscard] = useState(false);
  const edited = useRef(false);

  useEffect(() => {
    if (!source || ready) return;
    const timer = window.setTimeout(() => setMessage("The editor did not start. Check your Kuble Motion installation and reopen the panel."), 15000);
    return () => window.clearTimeout(timer);
  }, [source, ready]);

  useEffect(() => {
    let active = true;
    const listen = (event: MessageEvent) => {
      if (!frame.current?.contentWindow || event.source !== frame.current.contentWindow) return;
      if (event.data?.type === "kuble-motion:ready") { setReady(true); setMessage(""); }
      if (event.data?.type === "kuble-motion:dirty") edited.current = Boolean(event.data.dirty);
    };
    window.addEventListener("message", listen);
    desktop.motionPanel().then(html => { if (active) setSource(html); }, error => { if (active) setMessage(explanation(error)); });
    return () => {
      active = false;
      current.current?.abort();
      window.removeEventListener("message", listen);
    };
  }, []);

  const close = () => {
    if (current.current) { current.current.abort(); return; }
    if (edited.current && !discard) { setDiscard(true); return; }
    onClose();
  };

  const add = async () => {
    const target = frame.current?.contentWindow;
    if (!target || current.current || !ready) return;
    const controller = new AbortController();
    const { signal } = controller;
    current.current = controller;
    setStatus("Preparing the scene…"); setDiscard(false); setMessage("");
    try {
      const selection = await new Promise<MotionSelection>((resolve, reject) => {
        const id = crypto.randomUUID();
        const clear = () => {
          clearTimeout(timer);
          window.removeEventListener("message", receive);
          signal.removeEventListener("abort", abort);
        };
        const receive = (event: MessageEvent) => {
          if (event.source !== target || event.data?.type !== "kuble-motion:scene" || event.data.id !== id) return;
          clear();
          if (event.data.error) reject(new Error("Check the scene and select all of its media."));
          else resolve(event.data);
        };
        const abort = () => { clear(); reject(new Error("Cancelled")); };
        const timer = window.setTimeout(() => { clear(); reject(new Error("Reopen Kuble Motion and try again.")); }, 10000);
        window.addEventListener("message", receive);
        signal.addEventListener("abort", abort, { once: true });
        target.postMessage({ type: "kuble-motion:request", id }, "*");
      });
      const path = await renderSelection(selection, signal, setStatus);
      signal.throwIfAborted();
      setStatus("Adding to Media…");
      await onAdd(path);
      if (!signal.aborted) {
        if (edited.current) setMessage("Added the video to Media. Save the editable project before closing.");
        else onClose();
      }
    } catch (error) {
      if (!signal.aborted) setMessage(explanation(error));
    } finally {
      if (current.current === controller) { current.current = null; setStatus(""); }
    }
  };

  return <DialogSurface className="motion-panel" onDismiss={close} aria-label="Kuble Motion" focusSelf>
    <header>
      <strong>Kuble Motion</strong>
      {discard ? <>
        <span>Close without saving the editable project?</span>
        <button type="button" className="btn-quiet" onClick={() => setDiscard(false)}>Keep editing</button>
        <button type="button" className="btn-ghost" onClick={onClose}>Discard and close</button>
      </> : <>
        <span role="status">{status || (source && !ready ? "Opening the local editor…" : "")}</span>
        <button type="button" className="btn-primary" disabled={!ready || !!status} onClick={() => void add()}>Render and add to Media</button>
        <button type="button" className="btn-ghost" aria-label={status ? "Cancel rendering" : "Close Kuble Motion"} onClick={close}>
          {status ? "Cancel" : <Icon name="x" size={14} />}
        </button>
      </>}
    </header>
    {message && <div role="status" className="motion-panel-message">{message}</div>}
    {source && <iframe ref={frame} title="Motion editor" sandbox="allow-scripts allow-downloads" srcDoc={source} />}
  </DialogSurface>;
}
