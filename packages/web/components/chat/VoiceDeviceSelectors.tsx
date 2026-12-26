import { Mic, Speaker } from "lucide-react";
import { useAudioDevices } from "@/hooks/useAudioDevices";
import { cn } from "@/lib/utils";

export function VoiceDeviceSelectors({ compact }: { compact: boolean }) {
  const { mics, speakers, selectedMic, selectedSpeakerId, updateMic, setSelectedSpeakerId } =
    useAudioDevices();

  const selectors = [
    {
      id: compact ? "mic-select" : "microphone-select",
      label: "Microphone",
      Icon: Mic,
      devices: mics,
      value: selectedMic?.deviceId ?? "",
      select: updateMic,
      empty: compact ? "No mics found" : "No microphones found",
      fallback: (id: string) =>
        compact ? `Mic ${id.slice(0, 5)}...` : `Microphone ${id.slice(0, 8)}...`,
    },
    {
      id: "speaker-select",
      label: "Output Device",
      Icon: Speaker,
      devices: speakers,
      value: selectedSpeakerId,
      select: setSelectedSpeakerId,
      empty: "No speakers found",
      fallback: (id: string) => `Speaker ${id.slice(0, 5)}${compact ? "..." : ""}`,
    },
  ];

  const Label = compact ? "label" : "div";
  return selectors.map(({ id, label, Icon, devices, value, select, empty, fallback }) => (
    <div className="space-y-2" key={id}>
      <Label
        htmlFor={compact ? id : undefined}
        className="text-xs font-medium text-text-secondary flex items-center gap-2"
      >
        <Icon className="w-3.5 h-3.5" /> {label}
      </Label>
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(event) => select(event.target.value)}
          className={cn(
            "w-full text-sm bg-white/5 border border-white/10 rounded-lg px-3 py-2.5 text-white focus:outline-none focus:ring-1 focus:ring-accent focus:border-accent cursor-pointer",
            compact ? "appearance-none" : "hover:bg-white/10 transition-colors",
          )}
        >
          {devices.length === 0 ? (
            <option value="">{empty}</option>
          ) : (
            devices.map(({ deviceId, label }) => (
              <option key={deviceId} value={deviceId} className="bg-neutral-900">
                {label || fallback(deviceId)}
              </option>
            ))
          )}
        </select>
        {compact && (
          <svg
            className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none opacity-50"
            width="10"
            height="6"
            viewBox="0 0 10 6"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M1 1L5 5L9 1"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
    </div>
  ));
}
