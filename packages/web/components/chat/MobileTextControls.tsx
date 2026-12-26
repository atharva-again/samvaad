"use client";

import { Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { MobileChatPreferences } from "./MobileChatPreferences";
import { cn } from "@/lib/utils";

interface MobileTextControlsProps {
  className?: string;
  sideOffset?: number;
}

export function MobileTextControls({ className, sideOffset = 16 }: MobileTextControlsProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          aria-label="Chat settings"
          size="icon"
          variant="ghost"
          className={cn(
            "rounded-full w-12 h-12 text-text-primary hover:bg-white/10 transition-colors",
            className,
          )}
        >
          <Settings className="w-6 h-6" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={sideOffset}
        alignOffset={-12}
        className="w-[90vw] max-w-[320px] max-h-[var(--available-height)] overflow-y-auto overscroll-contain bg-black/95 backdrop-blur-xl border-white/10 text-white p-5 rounded-2xl shadow-2xl shadow-black/50"
      >
        <div className="space-y-6">
          <div className="flex items-center justify-between border-b border-white/10 pb-3">
            <span className="text-sm font-semibold text-white/90">Chat Settings</span>
          </div>

          <MobileChatPreferences />
        </div>
      </PopoverContent>
    </Popover>
  );
}
