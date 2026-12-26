"use client";

import { Settings, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { VoiceDeviceSelectors } from "./VoiceDeviceSelectors";
import { useInputBarStore } from "@/lib/stores/useInputBarStore";
import { cn } from "@/lib/utils";

interface VoiceSettingsProps {
  className?: string;
  sideOffset?: number;
}

export function VoiceSettings({ className, sideOffset = 24 }: VoiceSettingsProps) {
  const { outputVolume, setOutputVolume } = useInputBarStore();
  const volumePercentage = Math.round(outputVolume * 100);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          className={cn(
            "rounded-full w-10 h-10 text-text-secondary hover:bg-white/10 transition-colors",
            className,
          )}
        >
          <Settings className="w-5 h-5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={sideOffset}
        className="w-80 bg-black/95 backdrop-blur-xl border-white/10 text-white p-5 rounded-2xl"
      >
        <div className="space-y-5">
          {/* Header */}
          <div className="text-sm font-semibold text-white/90 border-b border-white/10 pb-3">
            Voice Settings
          </div>

          <VoiceDeviceSelectors compact={false} />
          <div className="border-t border-white/10" />

          {/* Volume Slider */}
          <div className="space-y-3">
            <div className="text-xs font-medium text-text-secondary flex items-center justify-between">
              <span className="flex items-center gap-2">
                <Volume2 className="w-3.5 h-3.5" /> Output Volume
              </span>
              <span className="text-white font-semibold bg-white/10 px-2 py-0.5 rounded-md text-xs">
                {volumePercentage}%
              </span>
            </div>

            {/* Custom Slider Container */}
            <div className="relative group">
              <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-accent/80 to-accent rounded-full transition-all duration-150"
                  style={{ width: `${volumePercentage}%` }}
                />
              </div>
              <input
                id="volume-input"
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={outputVolume}
                onChange={(event) => setOutputVolume(event.currentTarget.valueAsNumber)}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
              <div
                className="absolute top-1/2 -translate-y-1/2 w-4 h-4 bg-white rounded-full shadow-lg border-2 border-accent pointer-events-none transition-all duration-150 group-hover:scale-110"
                style={{ left: `calc(${volumePercentage}% - 8px)` }}
              />
            </div>

            {/* Volume Presets */}
            <div className="flex justify-between gap-2 pt-1">
              {[0, 0.25, 0.5, 0.75, 1].map((preset) => (
                <button
                  type="button"
                  key={preset}
                  onClick={() => setOutputVolume(preset)}
                  className={cn(
                    "flex-1 py-1.5 rounded-md text-xs font-medium transition-all",
                    Math.abs(outputVolume - preset) < 0.05
                      ? "bg-accent/20 text-accent border border-accent/30"
                      : "bg-white/5 text-white/60 hover:bg-white/10 hover:text-white/80",
                  )}
                >
                  {preset === 0 ? "Mute" : `${Math.round(preset * 100)}%`}
                </button>
              ))}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
