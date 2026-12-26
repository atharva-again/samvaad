"use client";

import React, { useCallback, useState, useEffect, useLayoutEffect, useRef } from "react";
import { Mic, SendHorizontal, MessageSquare, Play, Square } from "lucide-react";
import { VoiceSessionBar } from "./VoiceSessionBar";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { StrictModeToggle } from "@/components/chat/StrictModeToggle";
import { PersonaSelector } from "@/components/chat/PersonaSelector";
import { VoiceSettings } from "@/components/chat/VoiceSettings";
import { MobileVoiceControls } from "@/components/chat/MobileVoiceControls";
import { MobileTextControls } from "@/components/chat/MobileTextControls";
import { motion, AnimatePresence } from "framer-motion";
import {
  useLiveKitClient,
  useLiveKitVoiceEvent,
  VoiceEvent,
  type VoiceTranscriptData,
} from "@/components/providers/LiveKitProvider";
import { ChatMessage } from "@/lib/api";

import { Button } from "@/components/ui/button";
import { type CitationItem, useUIStore } from "@/lib/stores/useUIStore";
import {
  hasLiveVoiceSession,
  isVoiceComposerVisible,
  useInputBarStore,
} from "@/lib/stores/useInputBarStore";
import { useConversationStore } from "@/lib/stores/useConversationStore";
import { useSettingsStore } from "@/lib/stores/useSettingsStore";
import { toast } from "sonner";
import { AttachmentButton } from "./AttachmentButton";
import { usePlatform } from "@/hooks/usePlatform";
import { useFileProcessor } from "@/hooks/useFileProcessor";
import { initializeMicrophone, requestMicrophone } from "@/lib/voiceMicrophone";

interface InputBarProps {
  onSendMessage: (message: string, persona?: string, strictMode?: boolean) => void;
  isLoading?: boolean;
  onStop?: () => void;
  defaultMessage?: string | null;
  onMessageConsumed?: () => void;
  onVoiceMessage?: (message: ChatMessage & { conversationTitle?: string }) => void;
  conversationId?: string | null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

export function InputBar({
  onSendMessage,
  isLoading,
  onStop,
  defaultMessage,
  onMessageConsumed,
  onVoiceMessage,
  conversationId: routeId,
}: InputBarProps) {
  const {
    currentConversationId,
    pendingConversationId,
    conversationSettings,
    activateConversation,
    updateConversationSettings,
  } = useConversationStore();
  const conversationId = routeId ?? currentConversationId;
  const { settings: globalSettings } = useSettingsStore();
  const USE_MOCK_BACKEND = false; // Toggle this to true for mock backend
  const { toggleSourcesPanel, consumePendingVoiceCitations, setPendingVoiceCitations } =
    useUIStore();

  const inputBar = useInputBarStore();
  const {
    mode,
    setMode,
    hasInteracted,
    setHasInteracted,
    strictMode,
    persona,
    setStrictMode,
    setPersona,
    enableTTS,
    isSessionActive,
    setSessionActive,
    isConnecting,
    setConnecting,
    voiceState,
    setVoiceState,
    setVoiceDuration,
    incrementVoiceDuration,
    micMuted,
    isPTTActive,
    setIsPTTActive,
    outputVolume,
    endSession,
    setError,
  } = inputBar;

  const [message, setMessage] = useState("");
  const [changingMic, setChangingMic] = useState(false);
  const voiceComposerVisible = isVoiceComposerVisible(inputBar);
  const showVoiceSession = hasLiveVoiceSession(inputBar) || voiceState === "error";
  const muted = enableTTS ? micMuted : !isPTTActive;
  const connection = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const currentUserTranscriptRef = useRef<string>(""); // Ref to aggregate user transcripts
  const currentUserMessageIdRef = useRef<string | undefined>(undefined);
  const readyAssistantMessagesRef = useRef(new Set<string>());
  const finalizedAssistantMessagesRef = useRef(new Set<string>());
  const { processFiles } = useFileProcessor();

  useEffect(() => {
    if (
      conversationSettings?.active_strict_mode !== null &&
      conversationSettings?.active_strict_mode !== undefined
    ) {
      setStrictMode(conversationSettings.active_strict_mode);
    }
    if (
      conversationSettings?.active_persona !== null &&
      conversationSettings?.active_persona !== undefined
    ) {
      setPersona(conversationSettings.active_persona);
    }
  }, [conversationSettings, setStrictMode, setPersona]);

  useEffect(() => {
    if (globalSettings && (!conversationId || conversationSettings === null)) {
      setStrictMode(globalSettings.default_strict_mode);
      setPersona(globalSettings.default_persona);
    }
  }, [conversationId, conversationSettings, globalSettings, setStrictMode, setPersona]);

  useEffect(() => {
    if (!conversationId || !conversationSettings) return;

    const strictModeChanged = strictMode !== conversationSettings.active_strict_mode;
    const personaChanged = persona !== conversationSettings.active_persona;

    if (!strictModeChanged && !personaChanged) return;

    const timeoutId = setTimeout(() => {
      updateConversationSettings(conversationId, {
        active_strict_mode: strictMode,
        active_persona: persona,
      }).catch((err) => console.error("Failed to save conversation settings:", err));
    }, 500);

    return () => clearTimeout(timeoutId);
  }, [strictMode, persona, conversationId, conversationSettings, updateConversationSettings]);

  const handleModeSelect = useCallback(
    (selectedMode: "text" | "voice") => {
      console.debug("[InputBar] mode selected:", selectedMode);
      setHasInteracted(true);
      setMode(selectedMode);
    },
    [setHasInteracted, setMode],
  );

  // Keyboard Shortcuts (Alt+T, Alt+V, Alt+A)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.code === "KeyV") {
        e.preventDefault();
        handleModeSelect("voice");
      }
      if (e.altKey && e.code === "KeyT") {
        e.preventDefault();
        handleModeSelect("text");

        // Force focus if already in text mode or switching to it
        if (mode === "text") {
          setTimeout(() => textareaRef.current?.focus(), 0);
        }
      }

      // The file picker is available even before a mode has been chosen.
      if (e.altKey && e.code === "KeyA") {
        e.preventDefault();
        fileInputRef.current?.click();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mode, handleModeSelect]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files);
      await processFiles(files);
      e.target.value = "";
    }
  };

  useEffect(() => {
    if (defaultMessage && onMessageConsumed) {
      console.debug("[InputBar] Loading default message for edit:", defaultMessage);
      const timeoutId = setTimeout(() => {
        setMessage(defaultMessage);
        onMessageConsumed();
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(
            textareaRef.current.value.length,
            textareaRef.current.value.length,
          );
        }
      }, 0);
      return () => clearTimeout(timeoutId);
    }
  }, [defaultMessage, onMessageConsumed]);

  // Measure after React commits edits, mode changes and composer width changes.
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = "auto";
      textarea.style.height = textarea.scrollHeight + "px";
    }
  });

  useEffect(() => {
    if (mode === "text" && textareaRef.current && !window.matchMedia("(pointer: coarse)").matches) {
      // Small timeout to ensure the element is painted and ready to receive focus
      // especially if there's an animation
      setTimeout(() => {
        textareaRef.current?.focus();
      }, 50);
    }
  }, [mode, hasInteracted]);

  const client = useLiveKitClient();
  const setMicrophone = client?.setMicrophoneEnabled;

  // With TTS disabled, Space acts as push-to-talk.
  useEffect(() => {
    if (mode !== "voice" || enableTTS || !isSessionActive) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || isPTTActive || e.target !== document.body) return;
      e.preventDefault();
      setIsPTTActive(true);
      void setMicrophone?.(true);
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !isPTTActive) return;
      e.preventDefault();
      setIsPTTActive(false);
      void setMicrophone?.(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [mode, enableTTS, isSessionActive, isPTTActive, setMicrophone, setIsPTTActive]);

  const disconnect = client?.disconnect;
  const stopConnection = useCallback(() => {
    connection.current?.abort();
    connection.current = null;
    setChangingMic(false);
    void disconnect?.();
  }, [disconnect]);

  const handleDisconnect = useCallback(() => {
    stopConnection();
    endSession();
  }, [stopConnection, endSession]);

  // Activation on "/" changes the store ID, not the route. Only leaving the
  // voice controls or changing the actual route should tear down the room.
  useLayoutEffect(() => {
    if (voiceComposerVisible) return handleDisconnect;
  }, [voiceComposerVisible, routeId, handleDisconnect]);

  const failSession = useCallback(
    (message: string) => {
      stopConnection();
      setError(message);
    },
    [stopConnection, setError],
  );

  const ready = isSessionActive && !isConnecting && voiceState !== "error";
  useEffect(() => {
    const attempt = connection.current;
    if (!ready || !setMicrophone || !attempt) return;
    const state = useInputBarStore.getState();
    const enabled = state.enableTTS ? !state.micMuted : state.isPTTActive;
    void initializeMicrophone(attempt.signal, setMicrophone, enabled).catch((error: Error) => {
      if (!attempt.signal.aborted) failSession(error.message);
    });
  }, [ready, setMicrophone, failSession]);

  const toggleMicrophone = async () => {
    if (changingMic || !ready || !setMicrophone) return;
    const session = connection.current;
    setChangingMic(true);
    try {
      const enableMic = muted;
      await setMicrophone(enableMic);
      if (session?.signal.aborted || connection.current !== session) return;
      if (enableTTS) useInputBarStore.setState({ micMuted: !enableMic });
      else setIsPTTActive(enableMic);
    } catch {
      if (session?.signal.aborted) return;
      toast.error("Could not change the microphone. Check your device permissions.");
    } finally {
      if (connection.current === session) setChangingMic(false);
    }
  };

  useEffect(() => {
    client?.setOutputVolume(outputVolume);
  }, [client, outputVolume]);

  useLiveKitVoiceEvent(VoiceEvent.BotConnected, () => {
    console.debug("[InputBar] LiveKit agent connected");
  });

  useLiveKitVoiceEvent(VoiceEvent.Connected, () => {
    console.debug("[InputBar] LiveKit room connected");
  });

  useLiveKitVoiceEvent(VoiceEvent.BotReady, () => {
    console.debug("[InputBar] LiveKit agent ready - setting isConnecting to false");
    setConnecting(false);
    setVoiceState("listening");
    toast.success("Voice agent ready");
  });

  const handleStartSession = useCallback(async () => {
    handleDisconnect();
    const attempt = new AbortController();
    connection.current = attempt;
    if (USE_MOCK_BACKEND) {
      setConnecting(true);
      setTimeout(() => {
        if (attempt.signal.aborted) return;
        setConnecting(false);
        setSessionActive(true);
        toast.success("Voice agent ready (MOCK)");
      }, 1500);
      return;
    }

    if (!client) {
      console.debug("[InputBar] cannot join yet: LiveKit client not initialized");
      return;
    }

    setConnecting(true);

    let activeConversationId = conversationId || pendingConversationId;
    if (!activeConversationId) {
      toast.error("No conversation ID available");
      setConnecting(false);
      return;
    }

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        toast.error("Microphone unavailable. Open Samvaad over HTTPS in a supported browser.");
        setConnecting(false);
        return;
      }
      try {
        if (!(await requestMicrophone(attempt.signal))) return;
      } catch (permErr) {
        if (attempt.signal.aborted) return;
        console.warn("[InputBar] microphone permission denied", permErr);
        toast.error("Microphone permission denied. Please enable the mic to use Voice Mode.");
        setMode("text");
        setConnecting(false);
        return;
      }

      if (attempt.signal.aborted) return;
      // Permission can reveal labels and device IDs without a devicechange event.
      void client.refreshDevices();
      // A new conversation has only a client-side pending ID until it is activated.
      // Persist it before asking the API for a LiveKit token, which verifies ownership.
      if (!conversationId && pendingConversationId) {
        activeConversationId = await activateConversation({
          mode: "voice",
          id: pendingConversationId,
        });
      }

      if (attempt.signal.aborted) return;
      await client.connect(
        {
          conversationId: activeConversationId,
          enableTts: enableTTS,
          persona,
          strictMode,
        },
        attempt.signal,
      );

      if (attempt.signal.aborted) return;
      setSessionActive(true);
    } catch (error) {
      if (attempt.signal.aborted) return;
      console.error("[InputBar] Failed to connect voice mode:", error);
      failSession("Failed to connect");
    }
  }, [
    USE_MOCK_BACKEND,
    activateConversation,
    client,
    conversationId,
    enableTTS,
    pendingConversationId,
    persona,
    setConnecting,
    failSession,
    handleDisconnect,
    setMode,
    setSessionActive,
    strictMode,
  ]);

  useEffect(() => {
    if (!voiceComposerVisible || showVoiceSession) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.target !== document.body || useUIStore.getState().isSearchOpen)
        return;
      e.preventDefault();
      void handleStartSession();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [voiceComposerVisible, showVoiceSession, handleStartSession]);

  useEffect(() => {
    const attempt = connection.current;
    if (!attempt || !isConnecting || !isSessionActive) return;
    const timeout = setTimeout(() => {
      if (!attempt.signal.aborted && useInputBarStore.getState().isConnecting) {
        failSession("Connection timed out");
        setVoiceDuration(0);
      }
    }, 30000);
    return () => clearTimeout(timeout);
  }, [isConnecting, isSessionActive, failSession, setVoiceDuration]);

  // Debugging: log when the LiveKit client object changes so we can trace readiness.
  useEffect(() => {
    console.debug("[InputBar] LiveKit client changed:", client);
    if (!client) {
      console.debug("[InputBar] LiveKit client not ready yet - UI will wait before joining rooms.");
    } else {
      console.debug("[InputBar] LiveKit client ready.");
    }
  }, [client]);

  useLiveKitVoiceEvent(VoiceEvent.UserStartedSpeaking, (evt?: unknown) => {
    console.debug("[InputBar] VoiceEvent.UserStartedSpeaking", evt);
    setVoiceState("listening");
    // Clear the user transcript aggregator for a new utterance
    currentUserTranscriptRef.current = "";
    currentUserMessageIdRef.current = undefined;
  });

  useLiveKitVoiceEvent(VoiceEvent.BotStartedSpeaking, (evt?: unknown) => {
    console.debug("[InputBar] VoiceEvent.BotStartedSpeaking", evt);
    setVoiceState("answering");
  });

  useLiveKitVoiceEvent(VoiceEvent.BotStoppedSpeaking, (evt?: unknown) => {
    console.debug("[InputBar] VoiceEvent.BotStoppedSpeaking", evt);
    setVoiceState("listening");
  });

  useLiveKitVoiceEvent(VoiceEvent.AgentListening, () => {
    setVoiceState("listening");
  });

  useLiveKitVoiceEvent(VoiceEvent.Message, (data?: unknown) => {
    const envelope = asRecord(data);
    const message = asRecord(envelope?.message) ?? asRecord(envelope?.data) ?? envelope;
    const messageType = message?.type;
    const messageSources = Array.isArray(message?.sources)
      ? (message.sources as CitationItem[])
      : undefined;
    const messageText = typeof message?.text === "string" ? message.text : "";

    if (messageType === "citations" && messageSources) {
      console.debug("[InputBar] Received citations from LiveKit:", messageSources.length);
      setPendingVoiceCitations(messageSources);
    }
    const messageId = typeof message?.message_id === "string" ? message.message_id : undefined;
    if (
      messageType === "transcript_ready" &&
      messageText &&
      messageId &&
      !readyAssistantMessagesRef.current.has(messageId)
    ) {
      readyAssistantMessagesRef.current.add(messageId);
      const pendingCitations = consumePendingVoiceCitations();
      onVoiceMessage?.({
        id: messageId,
        role: "assistant",
        content: messageText,
        sources: messageSources ?? (pendingCitations.length > 0 ? pendingCitations : undefined),
      });
    }
    if (
      messageType === "transcript" &&
      messageText &&
      (!messageId || !finalizedAssistantMessagesRef.current.has(messageId))
    ) {
      if (message?.persisted === false) {
        toast.error("This voice reply could not be saved. Copy it before leaving this chat.");
      }
      const pendingCitations = consumePendingVoiceCitations();
      const sources = messageSources
        ? messageSources
        : pendingCitations.length > 0
          ? pendingCitations
          : undefined;
      onVoiceMessage?.({
        id: messageId,
        role: "assistant",
        content: messageText,
        sources,
        conversationTitle:
          typeof message?.conversation_title === "string" ? message.conversation_title : undefined,
      });
      if (messageId) finalizedAssistantMessagesRef.current.add(messageId);
    }
  });

  // Voice transcript handlers - capture transcripts to display in chat
  useLiveKitVoiceEvent(VoiceEvent.UserTranscript, (data: VoiceTranscriptData) => {
    console.debug("[InputBar] VoiceEvent.UserTranscript:", data);
    // Aggregate final transcripts - don't send immediately
    // The complete message will be sent when bot starts responding
    if (data.final && data.text && data.text.trim()) {
      if (currentUserTranscriptRef.current) {
        currentUserTranscriptRef.current += " ";
      }
      currentUserTranscriptRef.current += data.text.trim();
      currentUserMessageIdRef.current = data.messageId;
      console.debug("[InputBar] Aggregated user text:", currentUserTranscriptRef.current);
    }
  });

  useLiveKitVoiceEvent(VoiceEvent.BotLlmStarted, () => {
    console.debug("[InputBar] VoiceEvent.BotLlmStarted");
    setVoiceState("processing");

    const fullUserMessage = currentUserTranscriptRef.current.trim();
    if (fullUserMessage) {
      console.debug("[InputBar] Sending aggregated user message:", fullUserMessage);
      onVoiceMessage?.({
        id: currentUserMessageIdRef.current,
        role: "user",
        content: fullUserMessage,
      });
      currentUserTranscriptRef.current = "";
    }
  });

  useLiveKitVoiceEvent(VoiceEvent.Disconnected, () => {
    if (connection.current) failSession("Connection lost");
  });

  useLiveKitVoiceEvent(VoiceEvent.Error, (error?: unknown) => {
    console.error("[InputBar] LiveKit voice error:", error);

    let message = "Connection error";
    const errorStr = JSON.stringify(error ?? {}).toLowerCase();

    if (errorStr.includes("timeout") || errorStr.includes("timed out")) {
      message = "Connection timed out";
    } else if (errorStr.includes("network") || errorStr.includes("disconnected")) {
      message = "Network connection lost";
    } else if (errorStr.includes("microphone") || errorStr.includes("permission")) {
      message = "Microphone access required";
    } else if (errorStr.includes("rate") || errorStr.includes("limit")) {
      message = "Too many requests";
    } else if (errorStr.includes("service") || errorStr.includes("unavailable")) {
      message = "Service unavailable";
    }

    failSession(message);
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim() && !isLoading) {
      onSendMessage(message, persona, strictMode);
      setMessage("");
    }
  };

  useEffect(() => {
    if (mode !== "voice" || !ready) return;
    const interval = window.setInterval(incrementVoiceDuration, 1000);
    return () => window.clearInterval(interval);
  }, [mode, ready, incrementVoiceDuration]);

  const { modifier, isMobile } = usePlatform();

  let controls: React.ReactNode;
  if (!hasInteracted) {
    controls = (
      <div className="h-16 w-full max-w-lg bg-black/40 backdrop-blur-2xl border border-white/10 rounded-full p-1.5 flex items-center justify-center gap-1 shadow-2xl ring-1 ring-white/5">
        <button
          id="walkthrough-text-mode"
          onClick={() => handleModeSelect("text")}
          className="relative flex-1 h-full rounded-full flex items-center justify-center gap-2 transition-all duration-300 group hover:bg-white/5 text-white cursor-pointer"
        >
          <MessageSquare className="w-5 h-5 transition-colors text-white" />
          <span className="text-base @lg:text-lg font-medium">Text Mode</span>
          <ActionTooltip label="Text Mode" shortcut={`${modifier}+T`} side="top" />
        </button>

        <div className="w-px h-6 bg-white/10 mx-1" />

        <button
          id="walkthrough-voice-mode"
          onClick={() => handleModeSelect("voice")}
          className="relative flex-1 h-full rounded-full flex items-center justify-center gap-2 transition-all duration-300 group hover:bg-white/5 text-white cursor-pointer"
        >
          <Mic className="w-5 h-5 transition-colors text-white" />
          <span className="text-base @lg:text-lg font-medium">Voice Mode</span>
          <ActionTooltip label="Voice Mode" shortcut={`${modifier}+V`} side="top" />
        </button>
      </div>
    );
  } else if (mode === "text") {
    controls = (
      <>
        <form
          onSubmit={handleSubmit}
          className="min-w-0 flex-1 bg-surface/80 backdrop-blur-md border border-white/10 rounded-[32px] shadow-lg transition-all focus-within:ring-1 focus-within:ring-white/20 flex flex-row items-end min-h-[3.5rem] md:min-h-[4rem] overflow-hidden md:overflow-visible"
        >
          <textarea
            id="walkthrough-text-mode"
            ref={textareaRef}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            aria-label="Message"
            placeholder={isMobile ? "Ask anything..." : "Find answers to your curiosity"}
            rows={1}
            className="min-w-0 flex-1 bg-transparent border-none py-3 md:py-4 pl-4 md:pl-6 pr-1 text-base @2xl:text-lg focus:outline-none placeholder:text-text-secondary/50 resize-none overflow-hidden max-h-[min(200px,30dvh)] overflow-y-auto min-h-[3.5rem] md:min-h-[4rem]"
          />

          <div className="flex items-center gap-0.5 md:gap-1 pr-2 md:pr-3 pb-1 md:pb-2 shrink-0">
            <Button
              aria-label={isLoading ? "Stop response" : "Send message"}
              type={isLoading ? "button" : "submit"}
              size="icon"
              variant="ghost"
              disabled={!isLoading && !message.trim()}
              onClick={(e) => {
                if (isLoading && onStop) {
                  e.preventDefault();
                  onStop();
                }
              }}
              className="rounded-full w-12 h-12 text-text-primary hover:bg-transparent overflow-hidden"
            >
              <AnimatePresence mode="wait">
                {isLoading ? (
                  <motion.div
                    key="stop"
                    initial={{ scale: 0.5, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.5, opacity: 0 }}
                    className="relative w-full h-full flex items-center justify-center group/stop"
                  >
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
                      className="absolute inset-2 rounded-full border-2 border-white/10 border-t-white"
                    />

                    <div className="relative w-8 h-8 rounded-full bg-white/10 group-hover/stop:bg-red-500/20 flex items-center justify-center transition-colors duration-300 backdrop-blur-sm">
                      <Square className="w-3 h-3 fill-white text-white group-hover/stop:scale-90 transition-transform" />
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="send"
                    initial={{ scale: 0.5, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.5, opacity: 0 }}
                    className="w-full h-full flex items-center justify-center hover:bg-white/10 rounded-full transition-colors"
                  >
                    <SendHorizontal className="w-6 h-6" />
                  </motion.div>
                )}
              </AnimatePresence>
            </Button>

            <div className="w-px h-6 bg-white/10 mx-1" />

            <div className="hidden @2xl:flex items-center gap-1">
              <StrictModeToggle />
              <PersonaSelector />
            </div>

            <div className="flex @2xl:hidden">
              <MobileTextControls />
            </div>
          </div>
        </form>

        <Button
          id="walkthrough-voice-mode"
          type="button"
          size="icon"
          className="relative group h-14 w-14 md:h-16 md:w-16 rounded-full bg-black/40 backdrop-blur-2xl border border-white/10 hover:bg-white/10 text-text-primary shadow-lg shrink-0"
          aria-label="Voice mode"
          onClick={() => setMode("voice")}
        >
          <Mic className="w-6 h-6" />
          <ActionTooltip label="Voice Mode" shortcut={`${modifier}+V`} side="top" />
        </Button>
      </>
    );
  } else if (showVoiceSession) {
    controls = (
      <VoiceSessionBar
        muted={muted}
        changingMic={changingMic}
        onToggleMic={toggleMicrophone}
        onEnd={handleDisconnect}
        onText={() => setMode("text")}
        onRetry={handleStartSession}
      />
    );
  } else {
    controls = (
      <>
        <div
          id="walkthrough-voice-mode"
          className="flex min-w-0 flex-1 items-center rounded-full border border-white/10 bg-surface p-1.5"
        >
          <Button
            variant="ghost"
            className="min-w-0 flex-1 h-11 @2xl:h-12 rounded-full text-white"
            onClick={handleStartSession}
          >
            <Play className="fill-current" />
            <span>
              Start Voice<span className="hidden @sm:inline"> Session</span>
            </span>
          </Button>
          <div className="hidden @2xl:flex items-center gap-2">
            <StrictModeToggle />
            <PersonaSelector />
            <VoiceSettings />
          </div>
          <div className="@2xl:hidden">
            <MobileVoiceControls />
          </div>
        </div>
        <Button
          id="walkthrough-text-mode"
          type="button"
          size="icon"
          aria-label="Text mode"
          className="relative group size-14 @2xl:size-16 rounded-full bg-black/40 border border-white/10 shrink-0"
          onClick={() => setMode("text")}
        >
          <MessageSquare />
          <ActionTooltip label="Text Mode" shortcut={`${modifier}+T`} side="top" />
        </Button>
      </>
    );
  }

  return (
    <div className="w-full max-w-3xl mx-auto @container shrink-0 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:p-4 md:mb-6 mt-auto">
      <input
        type="file"
        multiple
        ref={fileInputRef}
        className="hidden"
        onChange={handleFileSelect}
      />
      <div
        className={
          hasInteracted && mode === "text"
            ? "flex items-end gap-2 @2xl:gap-3"
            : "flex items-center justify-center gap-3"
        }
      >
        {hasInteracted && (
          <div className="hidden @2xl:block">
            <AttachmentButton
              onUploadClick={() => fileInputRef.current?.click()}
              onViewFilesClick={toggleSourcesPanel}
            />
          </div>
        )}
        {controls}
      </div>
    </div>
  );
}
