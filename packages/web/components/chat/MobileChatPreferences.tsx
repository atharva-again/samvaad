import { Brain, User } from "lucide-react";
import { capitalize, PERSONAS } from "@/lib/constants";
import { useInputBarStore } from "@/lib/stores/useInputBarStore";
import { cn } from "@/lib/utils";

export function MobileChatPreferences() {
  const { strictMode, toggleStrictMode, persona, setPersona } = useInputBarStore();
  return (
    <>
      <button
        onClick={toggleStrictMode}
        className={cn(
          "flex w-full items-center gap-3 p-3 rounded-xl border transition-all relative overflow-hidden",
          strictMode
            ? "bg-white/10 border-white/20 text-white"
            : "bg-transparent border-white/5 text-text-secondary hover:bg-white/5",
        )}
        type="button"
      >
        <div className="p-2 rounded-lg transition-colors bg-white/5 text-white/80">
          <Brain className="w-4 h-4" />
        </div>
        <div className="flex flex-col items-start">
          <span
            className={cn(
              "text-xs font-semibold",
              strictMode ? "text-white" : "text-text-secondary",
            )}
          >
            {strictMode ? "Strict Mode" : "Hybrid Mode"}
          </span>
          <span className="text-[10px] text-white/40">
            {strictMode ? "Sources Only" : "Sources + GK"}
          </span>
        </div>
      </button>

      <div className="space-y-3">
        <div className="text-xs font-medium text-text-secondary flex items-center gap-2">
          <User className="w-3.5 h-3.5" /> Persona
        </div>
        <div className="flex flex-wrap gap-2">
          {PERSONAS.map((p) => (
            <button
              key={p}
              onClick={() => setPersona(p)}
              className={cn(
                "px-3 py-1.5 rounded-full text-xs font-medium border transition-all flex items-center gap-1.5",
                persona === p
                  ? "bg-white text-black border-white"
                  : "bg-transparent text-text-secondary border-white/10 hover:border-white/20",
              )}
              type="button"
            >
              {capitalize(p)}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
