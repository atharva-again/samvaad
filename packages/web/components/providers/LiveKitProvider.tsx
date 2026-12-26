"use client";

import { Room, RoomEvent, Track, type AudioTrack } from "livekit-client";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { LIVEKIT_VOICE_TOPIC, type LiveKitVoiceEvent } from "@samvaad/voice-protocol";
import { API_BASE_URL } from "@/lib/config";
import { type CitationItem, useUIStore } from "@/lib/stores/useUIStore";

export const VoiceEvent = {
  BotConnected: "bot-connected",
  Connected: "connected",
  BotReady: "bot-ready",
  UserStartedSpeaking: "user-started-speaking",
  BotStartedSpeaking: "bot-started-speaking",
  BotStoppedSpeaking: "bot-stopped-speaking",
  AgentListening: "agent-listening",
  Message: "message",
  UserTranscript: "user-transcript",
  BotLlmStarted: "bot-llm-started",
  Disconnected: "disconnected",
  Error: "error",
} as const;

export interface VoiceTranscriptData {
  final: boolean;
  text: string;
  messageId?: string;
}

interface VoiceConnectOptions {
  conversationId: string;
  enableTts: boolean;
  persona: string;
  strictMode: boolean;
}

interface LiveKitVoiceClient {
  connect: (options: VoiceConnectOptions, signal?: AbortSignal) => Promise<void>;
  disconnect: () => Promise<void>;
  setMicrophoneEnabled: (enabled: boolean) => Promise<void>;
  switchMicrophone: (deviceId: string) => Promise<void>;
  switchSpeaker: (deviceId: string) => Promise<void>;
  activeMicId: string;
  activeSpeakerId: string;
  devices: MediaDeviceInfo[];
  refreshDevices: () => Promise<void>;
  setOutputVolume: (volume: number) => void;
}

type VoiceHandler = (payload?: unknown) => void;

function setAudioElementsVolume(elements: Iterable<HTMLMediaElement>, volume: number): void {
  for (const element of elements) element.volume = volume;
}

interface LiveKitContextValue {
  client: LiveKitVoiceClient;
  subscribe: (event: string, handler: VoiceHandler) => () => void;
}

const LiveKitContext = createContext<LiveKitContextValue | null>(null);

export function useLiveKitClient(): LiveKitVoiceClient | null {
  return useContext(LiveKitContext)?.client ?? null;
}

export function useLiveKitVoiceEvent<T = unknown>(
  event: string,
  handler: (payload: T) => void,
): void {
  const context = useContext(LiveKitContext);
  const handlerRef = useRef(handler);

  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    if (!context) return;
    return context.subscribe(event, (payload) => handlerRef.current(payload as T));
  }, [context, event]);
}

export function LiveKitProvider({ children }: { children: ReactNode }) {
  const roomRef = useRef<Room | null>(null);
  const speakerDeviceIdRef = useRef("");
  const outputVolumeRef = useRef(1);
  const listenersRef = useRef(new Map<string, Set<VoiceHandler>>());
  const audioElementsRef = useRef(new Set<HTMLMediaElement>());
  const previousAgentStateRef = useRef<"listening" | "thinking" | "speaking" | "idle">("idle");
  const [activeMicId, setActiveMicId] = useState("default");
  const [activeSpeakerId, setActiveSpeakerId] = useState("");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const { setCitations, setSourcesPanelTab, setPendingVoiceCitations } = useUIStore();

  const emit = useCallback((event: string, payload?: unknown) => {
    for (const listener of listenersRef.current.get(event) ?? []) {
      listener(payload);
    }
  }, []);

  const subscribe = useCallback((event: string, handler: VoiceHandler) => {
    const listeners = listenersRef.current.get(event) ?? new Set<VoiceHandler>();
    listeners.add(handler);
    listenersRef.current.set(event, listeners);
    return () => {
      listeners.delete(handler);
      if (listeners.size === 0) listenersRef.current.delete(event);
    };
  }, []);

  const applyOutputSettings = useCallback(async (deviceId?: string) => {
    for (const element of audioElementsRef.current) {
      element.volume = outputVolumeRef.current;
      const targetDeviceId = deviceId ?? speakerDeviceIdRef.current;
      if (targetDeviceId && "setSinkId" in element && typeof element.setSinkId === "function") {
        await element.setSinkId(targetDeviceId).catch((error: unknown) => {
          console.warn("Unable to switch LiveKit audio output device", error);
        });
      }
    }
  }, []);

  const attachAudioTrack = useCallback(
    (track: AudioTrack) => {
      const element = track.attach();
      element.autoplay = true;
      element.volume = outputVolumeRef.current;
      document.body.appendChild(element);
      audioElementsRef.current.add(element);
      void applyOutputSettings();
    },
    [applyOutputSettings],
  );

  const handleWireEvent = useCallback(
    (event: LiveKitVoiceEvent) => {
      switch (event.type) {
        case "agent_ready":
          emit(VoiceEvent.BotConnected);
          emit(VoiceEvent.BotReady);
          break;
        case "agent_state":
          if (event.state === "speaking") {
            emit(VoiceEvent.BotStartedSpeaking);
          } else if (event.state === "listening") {
            emit(
              previousAgentStateRef.current === "speaking"
                ? VoiceEvent.BotStoppedSpeaking
                : VoiceEvent.AgentListening,
            );
          }
          previousAgentStateRef.current = event.state;
          break;
        case "user_message": {
          emit(VoiceEvent.UserStartedSpeaking);
          const transcript: VoiceTranscriptData = {
            final: true,
            text: event.text,
            messageId: event.message_id,
          };
          emit(VoiceEvent.UserTranscript, transcript);
          emit(VoiceEvent.BotLlmStarted);
          break;
        }
        case "citations": {
          const sources = event.sources as CitationItem[];
          setPendingVoiceCitations(sources);
          setCitations("voice-response", sources);
          setSourcesPanelTab("citations");
          emit(VoiceEvent.Message, {
            message: { type: "citations", sources, turn_id: event.turn_id },
          });
          break;
        }
        case "assistant_message_ready":
          emit(VoiceEvent.Message, {
            message: {
              type: "transcript_ready",
              text: event.text,
              message_id: event.message_id,
              turn_id: event.turn_id,
            },
          });
          break;
        case "assistant_message":
          emit(VoiceEvent.Message, {
            message: {
              type: "transcript",
              text: event.text,
              sources: event.sources,
              message_id: event.message_id,
              turn_id: event.turn_id,
              persisted: event.persisted,
              interrupted: event.interrupted,
              conversation_title: event.conversation_title,
            },
          });
          break;
        case "voice_error":
          emit(VoiceEvent.Error, { message: event.message });
          break;
      }
    },
    [emit, setCitations, setPendingVoiceCitations, setSourcesPanelTab],
  );

  const disconnect = useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    roomRef.current = null;
    for (const element of audioElementsRef.current) {
      element.remove();
    }
    audioElementsRef.current.clear();
    await room.disconnect();
  }, []);

  const connect = useCallback(
    async (options: VoiceConnectOptions, signal?: AbortSignal) => {
      signal?.throwIfAborted();
      if (roomRef.current) await disconnect();

      const response = await fetch(`${API_BASE_URL}/livekit/token`, {
        signal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(options),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        throw new Error(result.error ?? "Unable to create a voice session");
      }

      const result = (await response.json()) as {
        serverUrl: string;
        participantToken: string;
        roomName: string;
      };
      signal?.throwIfAborted();
      const room = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = room;
      previousAgentStateRef.current = "idle";
      room.on(RoomEvent.ActiveDeviceChanged, (kind, deviceId) => {
        if (roomRef.current === room && kind === "audioinput") setActiveMicId(deviceId);
      });
      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (roomRef.current !== room) return;
        if (track.kind === Track.Kind.Audio) attachAudioTrack(track as AudioTrack);
      });
      room.on(RoomEvent.TrackUnsubscribed, (track) => {
        if (track.kind === Track.Kind.Audio) {
          for (const element of track.detach()) {
            audioElementsRef.current.delete(element);
            element.remove();
          }
        }
      });
      room.on(RoomEvent.DataReceived, (payload, _participant, _kind, topic) => {
        if (roomRef.current !== room || topic !== LIVEKIT_VOICE_TOPIC) return;
        const event = JSON.parse(new TextDecoder().decode(payload)) as LiveKitVoiceEvent;
        handleWireEvent(event);
      });
      room.on(RoomEvent.Disconnected, (reason) => {
        if (roomRef.current !== room) return;
        roomRef.current = null;
        for (const element of audioElementsRef.current) element.remove();
        audioElementsRef.current.clear();
        emit(VoiceEvent.Disconnected, reason);
      });

      try {
        await room.connect(result.serverUrl, result.participantToken);
        signal?.throwIfAborted();
        if (roomRef.current !== room) return;
        emit(VoiceEvent.Connected);
        // "default" is a browser sentinel, not a concrete device ID. LiveKit/browser
        // already uses the system default after connect; requesting it explicitly can
        // fail with OverconstrainedError and tear down an otherwise healthy room.
        if (activeMicId && activeMicId !== "default") {
          try {
            await room.switchActiveDevice("audioinput", activeMicId);
          } catch (error) {
            if (roomRef.current !== room) return;
            console.warn(
              "[LiveKit] Could not select the preferred microphone; keeping the browser default",
              error,
            );
          }
        }
        signal?.throwIfAborted();
        if (roomRef.current !== room) return;
        await applyOutputSettings();
      } catch (error) {
        if (roomRef.current === room) await disconnect();
        else await room.disconnect();
        throw new Error("LiveKit room initialization failed", { cause: error });
      }
    },
    [activeMicId, applyOutputSettings, attachAudioTrack, disconnect, emit, handleWireEvent],
  );

  const setMicrophoneEnabled = useCallback(async (enabled: boolean) => {
    const room = roomRef.current;
    if (!room) return;
    const publication = await room.localParticipant.setMicrophoneEnabled(enabled);
    if (roomRef.current !== room) publication?.track?.stop();
  }, []);

  const switchMicrophone = useCallback(async (deviceId: string) => {
    const room = roomRef.current;
    if (room) {
      const switched = await room.switchActiveDevice("audioinput", deviceId);
      if (roomRef.current !== room) return;
      if (!switched) throw new Error("LiveKit could not switch microphones");
    }
    setActiveMicId(deviceId);
  }, []);

  const switchSpeaker = useCallback(
    async (deviceId: string) => {
      speakerDeviceIdRef.current = deviceId;
      setActiveSpeakerId(deviceId);
      await applyOutputSettings(deviceId);
    },
    [applyOutputSettings],
  );

  const setOutputVolume = useCallback((volume: number) => {
    outputVolumeRef.current = volume;
    setAudioElementsVolume(audioElementsRef.current, volume);
  }, []);

  const latestEnumeration = useRef<Promise<MediaDeviceInfo[]> | null>(null);
  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const request = navigator.mediaDevices.enumerateDevices();
    latestEnumeration.current = request;
    let available: MediaDeviceInfo[];
    try {
      available = await request;
    } catch (error) {
      // Browsers may refuse enumeration in an inactive document. Keep the last
      // known devices; discovery is not a prerequisite for default audio.
      if (request === latestEnumeration.current) {
        console.warn("[LiveKit] Could not enumerate audio devices", error);
      }
      return;
    }
    if (request !== latestEnumeration.current) return;
    setDevices(available);
    const outputs = available.filter((device) => device.kind === "audiooutput");
    if (outputs.length && !outputs.some((d) => d.deviceId === speakerDeviceIdRef.current)) {
      await switchSpeaker(outputs[0].deviceId);
    }
  }, [switchSpeaker]);

  useEffect(() => {
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.enumerateDevices) return;
    void refreshDevices();
    mediaDevices.addEventListener("devicechange", refreshDevices);
    return () => {
      latestEnumeration.current = null;
      mediaDevices.removeEventListener("devicechange", refreshDevices);
    };
  }, [refreshDevices]);

  useEffect(() => () => void disconnect(), [disconnect]);

  const client = useMemo<LiveKitVoiceClient>(
    () => ({
      connect,
      disconnect,
      setMicrophoneEnabled,
      switchMicrophone,
      switchSpeaker,
      activeMicId,
      activeSpeakerId,
      devices,
      refreshDevices,
      setOutputVolume,
    }),
    [
      activeMicId,
      activeSpeakerId,
      devices,
      refreshDevices,
      connect,
      disconnect,
      setMicrophoneEnabled,
      setOutputVolume,
      switchMicrophone,
      switchSpeaker,
    ],
  );
  const value = useMemo(() => ({ client, subscribe }), [client, subscribe]);

  return <LiveKitContext.Provider value={value}>{children}</LiveKitContext.Provider>;
}
