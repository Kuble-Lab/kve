// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { desktop } from "../../lib/desktop";
import { renderSelection } from "./MotionPanel";

afterEach(() => vi.restoreAllMocks());

describe("local motion import", () => {
  it("transfers selected media in order and renders only after the last block", async () => {
    const file = new File([new Uint8Array(1024 * 1024 + 17)], "shot.MP4", { type: "video/mp4" });
    const start = vi.spyOn(desktop, "beginMotion").mockResolvedValue("ticket");
    const write = vi.spyOn(desktop, "writeMotion").mockResolvedValue();
    const finish = vi.spyOn(desktop, "renderMotion").mockResolvedValue("clip.mp4");
    const cancel = vi.spyOn(desktop, "cancelMotion").mockResolvedValue();
    const path = await renderSelection({ project: "{}", files: [{ key: "input:videos:0", file }] }, new AbortController().signal, () => {});
    expect(path).toBe("clip.mp4");
    expect(start).toHaveBeenCalledWith("{}", [{ key: "input:videos:0", extension: "mp4", size: file.size }]);
    expect(write.mock.calls.map(([ticket, slot, bytes]) => [ticket, slot, bytes.length])).toEqual([
      ["ticket", 0, 1024 * 1024], ["ticket", 0, 17],
    ]);
    expect(finish).toHaveBeenCalledWith("ticket");
    expect(cancel).not.toHaveBeenCalled();
  });

  it("drops a cancelled transfer and never imports a late result", async () => {
    const controller = new AbortController();
    vi.spyOn(desktop, "beginMotion").mockResolvedValue("pending");
    vi.spyOn(desktop, "renderMotion").mockImplementation(async () => {
      controller.abort();
      return "late.mp4";
    });
    const cancel = vi.spyOn(desktop, "cancelMotion").mockResolvedValue();
    await expect(renderSelection({ project: "{}", files: [] }, controller.signal, () => {})).rejects.toThrow();
    expect(cancel).toHaveBeenCalledWith("pending");
  });

  it("cleans up when a source cannot be transferred", async () => {
    const file = new File(["x"], "input.png");
    vi.spyOn(desktop, "beginMotion").mockResolvedValue("broken");
    vi.spyOn(desktop, "writeMotion").mockRejectedValue(new Error("No space"));
    const finish = vi.spyOn(desktop, "renderMotion").mockResolvedValue("unused");
    const cancel = vi.spyOn(desktop, "cancelMotion").mockResolvedValue();
    await expect(renderSelection({ project: "{}", files: [{ key: "asset:0", file }] }, new AbortController().signal, () => {}))
      .rejects.toThrow("No space");
    expect(cancel).toHaveBeenCalledWith("broken");
    expect(finish).not.toHaveBeenCalled();
  });
});
