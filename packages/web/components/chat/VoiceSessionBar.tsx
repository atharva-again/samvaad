import { Keyboard, Mic, MicOff, PhoneOff, RotateCw } from "lucide-react";
import { MobileVoiceControls } from "./MobileVoiceControls";
import { useInputBarStore } from "@/lib/stores/useInputBarStore";
import { cn } from "@/lib/utils";

const states = {
  listening: ["Listening", "text-sky-300"],
  processing: ["Thinking", "text-amber-300"],
  answering: ["Speaking", "text-emerald-300"],
  connecting: ["Connecting", "text-white/70"],
  muted: ["Muted", "text-white/60"],
  error: ["Disconnected", "text-red-300"],
} as const;

const bars = [4, 8, 5, 13, 21, 10, 15, 6, 12, 19, 26, 14, 7, 11, 20, 12, 6, 10, 4];

interface VoiceSessionBarProps {
  muted: boolean;
  changingMic: boolean;
  onToggleMic: () => void;
  onEnd: () => void;
  onText: () => void;
  onRetry: () => void;
}

export function VoiceSessionBar({
  muted,
  changingMic,
  onToggleMic,
  onEnd,
  onText,
  onRetry,
}: VoiceSessionBarProps) {
  const { voiceState, isConnecting, voiceDuration, errorMessage } = useInputBarStore();
  const state = isConnecting
    ? "connecting"
    : muted && voiceState === "listening"
      ? "muted"
      : voiceState;
  const [label, color] = states[state];
  const elapsed = [Math.floor(voiceDuration / 60), voiceDuration % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");

  return (
    <section
      id="walkthrough-voice-mode"
      aria-label="Voice session"
      className="min-w-0 flex-1 rounded-[26px] border border-white/10 bg-[#141414] p-3 shadow-xl @xl:grid @xl:grid-cols-[1fr_auto] @xl:items-center @xl:rounded-[32px] @xl:p-[7px]"
    >
      <div
        className={cn(
          "flex min-w-0 min-h-8 items-center gap-3 px-2 pb-3 transition-colors @xl:mr-3 @xl:border-r @xl:border-white/10 @xl:px-4 @xl:pb-0",
          color,
        )}
      >
        <span role="status" className="text-sm font-medium @xl:min-w-20">
          {label}
        </span>
        <div
          aria-hidden="true"
          className="flex h-7 min-w-0 flex-1 items-center justify-center gap-0.5"
        >
          {state === "processing" || state === "connecting" ? (
            [0, 1, 2].map((index) => (
              <span
                key={index}
                className="mx-0.5 size-1.5 rounded-full bg-current motion-safe:animate-pulse"
                style={{ animationDelay: `${index * -220}ms`, animationDuration: "1.1s" }}
              />
            ))
          ) : state === "muted" || state === "error" ? (
            <span className="h-px w-full max-w-24 bg-current opacity-25" />
          ) : (
            bars.map((height, index) => (
              <span
                key={index}
                className="voice-wave w-[3px] rounded-full bg-current"
                style={{
                  height: state === "answering" ? height : height * 0.72,
                  animationDelay: `${index * -137}ms`,
                }}
              />
            ))
          )}
        </div>
        <span className="font-mono text-sm tabular-nums text-white/75">{elapsed}</span>
      </div>
      {state === "error" && (
        <p
          role="alert"
          className="px-2 pb-3 text-sm text-white/80 wrap-anywhere @xl:col-span-2 @xl:row-start-2 @xl:px-4 @xl:py-2"
        >
          {errorMessage}
        </p>
      )}
      <div className="flex items-center gap-2">
        {state === "error" ? (
          <button
            type="button"
            onClick={onRetry}
            aria-label="Retry connection"
            className="grid size-12 place-items-center rounded-full bg-white text-black"
          >
            <RotateCw size={20} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleMic}
            disabled={changingMic || isConnecting}
            aria-label={muted ? "Unmute microphone" : "Mute microphone"}
            className={cn(
              "grid size-12 place-items-center rounded-full transition-colors disabled:opacity-50",
              muted ? "bg-red-400/15 text-red-300" : "bg-white text-black",
            )}
          >
            {muted ? <MicOff size={20} /> : <Mic size={20} />}
          </button>
        )}
        <MobileVoiceControls className="size-12 bg-white/[0.08] [&_svg]:size-5" />
        <button
          type="button"
          id="walkthrough-text-mode"
          onClick={onText}
          aria-label="End voice session and switch to text"
          className="grid size-12 place-items-center rounded-full bg-white/[0.08] hover:bg-white/15"
        >
          <Keyboard size={20} />
        </button>
        <button
          type="button"
          onClick={onEnd}
          aria-label="End voice session"
          className="ml-auto flex h-12 max-w-36 flex-1 items-center justify-center gap-2 rounded-full bg-red-600 text-sm font-semibold text-white hover:bg-red-500 @xl:w-24 @xl:flex-none"
        >
          <PhoneOff size={18} /> End
        </button>
      </div>
    </section>
  );
}
