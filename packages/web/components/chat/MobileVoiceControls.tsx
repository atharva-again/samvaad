"use client";

import { Settings, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { VoiceDeviceSelectors } from "./VoiceDeviceSelectors";
import { MobileChatPreferences } from "./MobileChatPreferences";
import { useInputBarStore } from "@/lib/stores/useInputBarStore";
import { cn } from "@/lib/utils";

interface MobileVoiceControlsProps {
  className?: string;
  sideOffset?: number;
}

export function MobileVoiceControls({ className, sideOffset = 16 }: MobileVoiceControlsProps) {
  const { outputVolume, setOutputVolume } = useInputBarStore();

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          aria-label="Voice settings"
          size="icon"
          variant="ghost"
          className={cn(
            "rounded-full w-10 h-10 text-white hover:bg-white/10 transition-colors",
            className,
          )}
        >
          <Settings className="w-5 h-5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="center"
        sideOffset={sideOffset}
        className="w-[90vw] max-w-[320px] max-h-[var(--available-height)] overflow-y-auto overscroll-contain bg-black/95 backdrop-blur-xl border-white/10 text-white p-5 rounded-2xl shadow-2xl shadow-black/50"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <span className="text-sm font-semibold text-white/90">Voice Settings</span>
          </div>

          <MobileChatPreferences />
          <div className="space-y-4 pt-2 border-t border-white/10">
            <VoiceDeviceSelectors compact />
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="volume-input"
                  className="text-xs font-medium text-text-secondary flex items-center gap-2"
                >
                  <Volume2 className="w-3.5 h-3.5" /> Volume
                </label>
                <span className="text-xs font-medium text-white/50">
                  {Math.round(outputVolume * 100)}%
                </span>
              </div>
              <input
                id="volume-input"
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={outputVolume}
                onChange={(event) => setOutputVolume(event.currentTarget.valueAsNumber)}
                className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white"
              />
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
