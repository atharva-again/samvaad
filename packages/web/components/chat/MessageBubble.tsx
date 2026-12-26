import { ContextMenu } from "@base-ui/react/context-menu";
import { motion } from "framer-motion";
import React, { useRef, useState } from "react";
import { BookMarked, Copy, Loader2, Pencil, StopCircle, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { API_BASE_URL } from "@/lib/config";
import ReactMarkdown, { type Components } from "react-markdown";
import { isMobileViewport } from "@/hooks/usePlatform";
import { vscDarkPlus } from "react-syntax-highlighter/dist/esm/styles/prism";
import remarkGfm from "remark-gfm";
import type { ChatMessage } from "@/lib/api";
import { type CitationItem, useUIStore } from "@/lib/stores/useUIStore";
import { cn } from "@/lib/utils";

const SyntaxHighlighter = React.lazy(() =>
  import("react-syntax-highlighter").then((module) => ({
    default: module.Prism,
  })),
);

interface MessageBubbleProps {
  message: ChatMessage;
  index: number;
  onEdit?: (index: number, content: string) => void;
}

const markdownComponents: Components = {
  code(props: {
    node?: unknown;
    inline?: boolean;
    className?: string;
    children?: React.ReactNode;
  }) {
    const { node: _node, inline: _inline, className, children, ...rest } = props;
    const match = /language-(\w+)/.exec(className || "");
    return match ? (
      <React.Suspense
        fallback={
          <pre className="overflow-x-auto rounded-md bg-[#1e1e1e] p-4 text-sm">
            <code>{String(children).replace(/\n$/, "")}</code>
          </pre>
        }
      >
        <SyntaxHighlighter style={vscDarkPlus} language={match[1]} PreTag="div" {...rest}>
          {String(children).replace(/\n$/, "")}
        </SyntaxHighlighter>
      </React.Suspense>
    ) : (
      <code
        className={cn("bg-white/10 rounded px-1.5 py-0.5 font-mono text-sm", className)}
        {...rest}
      >
        {children}
      </code>
    );
  },
  h1: ({ node: _node, ...props }) => (
    <h1 className="text-2xl font-bold mb-4 mt-6 text-white" {...props} />
  ),
  h2: ({ node: _node, ...props }) => (
    <h2 className="text-xl font-bold mb-3 mt-5 text-white" {...props} />
  ),
  h3: ({ node: _node, ...props }) => (
    <h3 className="text-lg font-semibold mb-2 mt-4 text-white" {...props} />
  ),
  ul: ({ node: _node, ...props }) => <ul className="list-disc pl-6 mb-4 space-y-1" {...props} />,
  ol: ({ node: _node, ...props }) => <ol className="list-decimal pl-6 mb-4 space-y-1" {...props} />,
  strong: ({ node: _node, ...props }) => <strong className="font-bold text-white" {...props} />,
  blockquote: ({ node: _node, ...props }) => (
    <blockquote className="border-l-4 border-signal/50 pl-4 italic my-4 text-white/80" {...props} />
  ),
};

// Separate component with local hover state for instant feedback
interface CitationBadgeProps {
  index: number;
  citationNum: string;
  messageId: string;
  sources: CitationItem[] | undefined;
  citedIndices: number[] | undefined;
  openCitations: (messageId: string, citations: CitationItem[], citedIndices?: number[]) => void;
  setHoveredCitationIndex: (
    index: number | null,
    messageId: string | null,
    source?: "bubble" | "panel" | null,
  ) => void;
}

function CitationBadge({
  index,
  citationNum,
  messageId,
  sources,
  citedIndices,
  openCitations,
  setHoveredCitationIndex,
}: CitationBadgeProps) {
  const [isLocalHovered, setIsLocalHovered] = useState(false);
  // Also check global store to support reverse highlighting (SourcesPanel -> MessageBubble)
  const { hoveredCitationIndex, hoveredCitationMessageId } = useUIStore();
  const isGlobalHovered = hoveredCitationIndex === index && hoveredCitationMessageId === messageId;
  const isHovered = isLocalHovered || isGlobalHovered;

  function showSource() {
    if (messageId && sources) openCitations(messageId, sources, citedIndices);
  }

  return (
    <button
      className={cn(
        "inline-flex items-center justify-center min-w-[1.2rem] h-[1.2rem] max-md:min-w-6 max-md:h-6 text-[0.65rem] font-bold rounded-full align-text-top ml-0.5 cursor-pointer transition-all duration-150 select-none border-none bg-transparent",
        isHovered
          ? "bg-text-primary text-surface scale-110 shadow-[0_0_10px_rgba(255,255,255,0.3)]"
          : "bg-surface-light border border-white/10 text-text-secondary hover:bg-white/20 hover:text-white",
      )}
      onMouseEnter={() => {
        setIsLocalHovered(true);
        setHoveredCitationIndex(index, messageId, "bubble");
      }}
      onMouseLeave={() => {
        setIsLocalHovered(false);
        setHoveredCitationIndex(null, null);
      }}
      onClick={(e) => {
        e.stopPropagation();
        showSource();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          showSource();
        }
      }}
      type="button"
    >
      {citationNum}
    </button>
  );
}

// Text that precedes a citation - highlights when the citation is hovered
interface CitationTextProps {
  text: string;
  precedesCitationIndex: number;
  messageId: string;
}

function CitationText({ text, precedesCitationIndex, messageId }: CitationTextProps) {
  const { hoveredCitationIndex, hoveredCitationMessageId } = useUIStore();
  const isHighlighted =
    hoveredCitationIndex === precedesCitationIndex && hoveredCitationMessageId === messageId;

  return (
    <span
      className={cn(
        "transition-all duration-150",
        isHighlighted && "bg-amber-400/30 text-white rounded-sm px-0.5 py-0.5 -mx-0.5",
      )}
    >
      {text}
    </span>
  );
}

const menuItemClass =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 outline-none data-[highlighted]:bg-white/10 data-[disabled]:opacity-50 [&_svg]:size-4";

export function MessageBubble({ message, index, onEdit }: MessageBubbleProps) {
  const isUser = message.role === "user";
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const messageRef = useRef<HTMLDivElement>(null);

  const {
    openCitations,
    setHoveredCitationIndex,
    sourcesPanelTab,
    setCitations,
    isSourcesPanelOpen,
  } = useUIStore();

  const sources =
    !isUser && Array.isArray(message.sources) && message.sources.length > 0
      ? message.sources
      : undefined;

  // Extract cited indices from content (e.g. [1], [3] or 【1】, 【3】) to filter the sources panel
  const citedIndices = React.useMemo(() => {
    if (!sources) return undefined;
    const indices = new Set<number>();
    for (const match of message.content.matchAll(/(?:\[(\d+)\]|【(\d+)】)/g)) {
      indices.add(Number(match[1] ?? match[2]) - 1);
    }
    return indices.size ? Array.from(indices).sort((a, b) => a - b) : undefined;
  }, [message.content, sources]);

  // Keep renderers stable when only the hovered citation changes.
  const components = React.useMemo<Components>(() => {
    // Helper to process text and inject citation badges
    const renderWithCitations = (text: string) => {
      // Regex to find [N] or 【N】 patterns
      const parts = text.split(/(\[\d+\]|【\d+】)/g);

      // If no citations, return text
      if (parts.length === 1) return text;

      // Map segments to reconstruct elements
      return parts.map((part, position) => {
        // Check if this part is a citation like [1] or 【1】
        const citationMatch = part.match(/^(?:\[(\d+)\]|【(\d+)】)$/);

        if (citationMatch) {
          const citationNum = citationMatch[1] || citationMatch[2];
          const index = parseInt(citationNum, 10) - 1; // 0-indexed

          return (
            <CitationBadge
              key={`citation-${position}`}
              index={index}
              citationNum={citationNum}
              messageId={message.id || ""}
              sources={sources}
              citedIndices={citedIndices}
              openCitations={openCitations}
              setHoveredCitationIndex={setHoveredCitationIndex}
            />
          );
        }

        // Regular text segment - check if it precedes a citation
        const nextPart = parts[position + 1];
        const nextMatch = nextPart?.match(/^(?:\[(\d+)\]|【(\d+)】)$/);

        if (nextMatch) {
          const nextIndex = parseInt(nextMatch[1] || nextMatch[2], 10) - 1;
          return (
            <CitationText
              key={`text-${position}`}
              text={part}
              precedesCitationIndex={nextIndex}
              messageId={message.id || ""}
            />
          );
        }

        return <span key={`span-${position}`}>{part}</span>;
      });
    };

    const renderChildren = (children: React.ReactNode) =>
      React.Children.map(children, (child) =>
        typeof child === "string" ? renderWithCitations(child) : child,
      );

    return {
      ...markdownComponents,
      p: ({ node: _node, children, ...props }) => (
        <p className="mb-4 last:mb-0 leading-relaxed" {...props}>
          {renderChildren(children)}
        </p>
      ),
      li: ({ node: _node, children, ...props }) => (
        <li className="pl-1" {...props}>
          {renderChildren(children)}
        </li>
      ),
    };
  }, [setHoveredCitationIndex, message.id, sources, openCitations, citedIndices]);

  const holdTimer = useRef<number | undefined>(undefined);
  const heldMenu = useRef<(() => void) | null>(null);
  const cancelHold = () => {
    window.clearTimeout(holdTimer.current);
    heldMenu.current = null;
  };
  React.useEffect(() => cancelHold, []);

  // Base UI handles touch holds and right-clicks. Also support a stationary
  // mouse press without hijacking drag selection or inline links.
  const handleMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    cancelHold();
    if (event.button !== 0 || (event.target as Element).closest("button,a")) return;
    const { currentTarget, clientX, clientY } = event;
    const openMenu = () => {
      if (window.getSelection()?.isCollapsed === false) return;
      currentTarget.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX,
          clientY,
          button: 2,
        }),
      );
    };
    holdTimer.current = window.setTimeout(() => {
      // A mouse drag in the responsive preview may still become a swipe.
      if (isMobileViewport()) heldMenu.current = openMenu;
      else openMenu();
    }, 500);
  };

  const handleCopy = async () => {
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(message.content);
      } else {
        // HTTP previews don't expose the async Clipboard API.
        const field = document.createElement("textarea");
        field.value = message.content;
        field.readOnly = true;
        field.className = "fixed top-0 left-0 opacity-0";
        document.body.append(field);
        try {
          field.select();
          if (!document.execCommand("copy")) throw new Error("Copy unavailable");
        } finally {
          field.remove();
        }
      }
      toast.success("Copied to clipboard");
    } catch {
      toast.error("Could not copy this message");
    }
  };

  const handleReadAloud = async () => {
    if (isPlaying) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      setIsPlaying(false);
      return;
    }

    if (isGenerating) return;

    setIsGenerating(true);

    try {
      // 1. Get a temporary token for the text
      const tokenResponse = await fetch(`${API_BASE_URL}/tts/token`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: message.content }),
      });

      if (!tokenResponse.ok) throw new Error("Failed to get TTS token");
      const { token } = await tokenResponse.json();

      // 2. Clear old audio if playing
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }

      // 3. Create Audio with stream URL - Browser handles streaming natively
      const streamUrl = `${API_BASE_URL}/tts/stream/${token}`;
      const audio = new Audio(streamUrl);
      audioRef.current = audio;

      audio.onended = () => {
        setIsPlaying(false);
      };

      audio.onerror = () => {
        setIsPlaying(false);
        toast.error("Failed to play audio");
      };

      // 4. Start playing immediately - browser will buffer small amount and start
      setIsGenerating(false);
      setIsPlaying(true);
      await audio.play();
    } catch (error) {
      console.error(error);
      toast.error("Failed to generate speech");
      setIsGenerating(false);
      setIsPlaying(false);
    }
  };

  // IntersectionObserver: Auto-update citations when scrolling with Citations tab open
  React.useEffect(() => {
    if (!sources || !citedIndices || !messageRef.current) return;

    // Only observe if Citations tab is open
    if (!isSourcesPanelOpen || sourcesPanelTab !== "citations") return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
            // This message is now prominently visible - update citations
            if (message.id) {
              setCitations(message.id, sources, citedIndices);
            }
          }
        });
      },
      {
        root: null, // viewport
        threshold: 0.5, // Trigger when 50% visible
        rootMargin: "-100px 0px -100px 0px", // Focus on center of viewport
      },
    );

    observer.observe(messageRef.current);

    return () => observer.disconnect();
  }, [isSourcesPanelOpen, sourcesPanelTab, message.id, sources, citedIndices, setCitations]);

  return (
    <motion.div
      ref={messageRef}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className={cn("flex w-full mb-4 relative", isUser ? "justify-end" : "justify-start")}
    >
      <ContextMenu.Root>
        <ContextMenu.Trigger
          tabIndex={0}
          role="group"
          aria-label={isUser ? "Your message" : "Samvaad response"}
          aria-haspopup="menu"
          aria-keyshortcuts="Shift+F10"
          onMouseDown={handleMouseDown}
          onMouseMove={cancelHold}
          onMouseUp={() => {
            heldMenu.current?.();
            cancelHold();
          }}
          onMouseLeave={cancelHold}
          className={cn(
            "pointer-coarse:select-none focus-visible:outline-2 focus-visible:outline-white/40 data-[popup-open]:outline-none",
            "min-w-0 max-w-full md:max-w-[70%] rounded-2xl px-3 md:px-5 py-3 text-base leading-relaxed relative",
            isUser
              ? "max-md:max-w-[90%] bg-surface border border-white/10 text-text-primary rounded-br-sm shadow-sm"
              : "bg-transparent text-text-primary rounded-bl-sm pl-0",
          )}
        >
          {!isUser && (
            <div className="flex items-center gap-2 mb-1 opacity-50">
              <div className="w-1.5 h-1.5 rounded-full bg-signal" />
              <span className="text-xs font-mono uppercase tracking-wider">Samvaad</span>
            </div>
          )}

          <div
            className={cn(
              "prose prose-invert max-w-none wrap-anywhere [&_pre]:overflow-x-auto [&_table]:block [&_table]:overflow-x-auto",
              isUser ? "" : "text-text-secondary",
            )}
          >
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
              {message.content}
            </ReactMarkdown>
          </div>
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Positioner className="z-[200]" sideOffset={6} collisionPadding={10}>
            <ContextMenu.Popup
              aria-label="Message actions"
              className="w-48 max-h-[var(--available-height)] overflow-y-auto rounded-2xl border border-white/10 bg-[#191919] p-1.5 text-sm text-white shadow-2xl outline-none"
            >
              <ContextMenu.Item className={menuItemClass} onClick={handleCopy}>
                <Copy /> Copy
              </ContextMenu.Item>
              {isUser && onEdit && (
                <ContextMenu.Item
                  className={menuItemClass}
                  onClick={() => onEdit(index, message.content)}
                >
                  <Pencil /> Edit
                </ContextMenu.Item>
              )}
              {!isUser && (
                <ContextMenu.Item
                  className={menuItemClass}
                  onClick={handleReadAloud}
                  disabled={isGenerating}
                >
                  {isGenerating ? (
                    <Loader2 className="animate-spin" />
                  ) : isPlaying ? (
                    <StopCircle />
                  ) : (
                    <Volume2 />
                  )}
                  {isGenerating ? "Preparing audio…" : isPlaying ? "Stop reading" : "Read aloud"}
                </ContextMenu.Item>
              )}
              {sources && citedIndices && (
                <ContextMenu.Item
                  className={menuItemClass}
                  onClick={() => openCitations(message.id || `msg-${index}`, sources, citedIndices)}
                >
                  <BookMarked /> View citations
                </ContextMenu.Item>
              )}
            </ContextMenu.Popup>
          </ContextMenu.Positioner>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    </motion.div>
  );
}
