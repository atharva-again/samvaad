import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { initializeMicrophone, requestMicrophone } from "./voiceMicrophone";

afterEach(() => vi.unstubAllGlobals());

describe("voice attempt ownership", () => {
  it("releases a granted stream even if the user left during the prompt", async () => {
    const stop = vi.fn();
    const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    const attempt = new AbortController();
    const result = requestMicrophone(attempt.signal);
    attempt.abort();
    expect(await result).toBe(false);
    expect(stop).toHaveBeenCalledOnce();
  });

  it("ignores a late permission denial without hiding failures on the next attempt", async () => {
    const denied = new Error("Permission denied");
    const getUserMedia = vi.fn().mockRejectedValue(denied);
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    const old = new AbortController();
    const first = requestMicrophone(old.signal);
    old.abort();
    const second = requestMicrophone(new AbortController().signal);
    expect(await first).toBe(false);
    await expect(second).rejects.toBe(denied);
  });

  it("reports microphone initialization failures only for the owning session", async () => {
    const failure = new Error("Device removed");
    const enable = vi.fn().mockRejectedValue(failure);
    const old = new AbortController();
    const first = initializeMicrophone(old.signal, enable, true);
    old.abort();
    const second = initializeMicrophone(new AbortController().signal, enable, true);
    await expect(first).resolves.toBeUndefined();
    await expect(second).rejects.toMatchObject({ cause: failure });
  });
});
