import { beforeEach, expect, it } from "vite-plus/test";
import {
  hasLiveVoiceSession,
  isVoiceComposerVisible,
  useInputBarStore as store,
} from "./useInputBarStore";

beforeEach(() => {
  store.setState(store.getInitialState(), true);
});

it("disables the voice shortcut when navigation restores the mode picker", () => {
  const { setMode, setHasInteracted } = store.getState();
  setMode("voice");
  setHasInteracted(true);
  expect(isVoiceComposerVisible(store.getState())).toBe(true);

  setHasInteracted(false);
  expect(store.getState().mode).toBe("voice");
  expect(isVoiceComposerVisible(store.getState())).toBe(false);
});

it("releases conversation sync in the same update that exposes the voice error", () => {
  const { startSession, setConnecting, setError } = store.getState();
  setConnecting(true);
  expect(hasLiveVoiceSession(store.getState())).toBe(true);
  startSession();
  expect(hasLiveVoiceSession(store.getState())).toBe(true);

  const updates: boolean[] = [];
  const unsubscribe = store.subscribe((state) => updates.push(hasLiveVoiceSession(state)));
  setError("Connection lost");
  unsubscribe();

  expect(updates).toEqual([false]);
  expect(store.getState()).toMatchObject({
    isSessionActive: false,
    isConnecting: false,
    voiceState: "error",
    errorMessage: "Connection lost",
  });
});
