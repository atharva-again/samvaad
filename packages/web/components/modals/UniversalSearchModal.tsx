"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Brain,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  Loader2,
  LogOut,
  MessageSquare,
  Pencil,
  Pin,
  Search,
  Settings,
  Slash,
  Trash2,
  User,
  X,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import type React from "react";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { usePlatform } from "@/hooks/usePlatform";
import { deleteFile, renameFile } from "@/lib/api";
import { filesCache } from "@/lib/cache/filesCache";
import { type Conversation, useConversationStore } from "@/lib/stores/useConversationStore";
import { isSourceAllowed, type SourceItem, useUIStore } from "@/lib/stores/useUIStore";
import { useInputBarStore } from "@/lib/stores/useInputBarStore";
import { useAuth } from "@/contexts/AuthContext";
import { useFileProcessor } from "@/hooks/useFileProcessor";
import { cn } from "@/lib/utils";
import { PERSONAS, type Persona } from "@/lib/constants";

const categories = [
  { id: "conversations", label: "Chats", icon: MessageSquare },
  { id: "sources", label: "Sources", icon: FileText },
  { id: "settings", label: "Settings", icon: Settings },
] as const;

interface ResultRow {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  score: number;
}

type ConversationResult = ResultRow & { category: "conversations"; originalData: Conversation };
type SourceResult = ResultRow & { category: "sources"; originalData: SourceItem };
type SettingResult = ResultRow & {
  category: "settings";
  id: "strict-mode" | "persona" | "logout" | "open-settings-modal";
};
type ActionResult = ConversationResult | SourceResult;
type SearchResult = ActionResult | SettingResult;

type SearchScreen =
  | { kind: "results" | "persona" }
  | { kind: "actions" | "delete"; result: ActionResult }
  | { kind: "rename"; result: ActionResult; name: string; extension: string };

interface MenuAction {
  label: string;
  icon: React.ReactNode;
  shortcut: string;
}

type ConversationAction = MenuAction & { id: "open" | "rename" | "pin" | "delete" };
type SourceAction = MenuAction & { id: "open" | "rename" | "toggle-rag" | "delete" };

const RENAME_ACTION = {
  id: "rename",
  label: "Rename",
  icon: <Pencil className="w-4 h-4" />,
  shortcut: "R",
} as const;

const DELETE_ACTION = {
  id: "delete",
  label: "Delete",
  icon: <Trash2 className="w-4 h-4 text-red-400" />,
  shortcut: "D",
} as const;

const CONVERSATION_ACTIONS: ConversationAction[] = [
  {
    id: "open",
    label: "Open",
    icon: <FolderOpen className="w-4 h-4" />,
    shortcut: "↵",
  },
  RENAME_ACTION,
  {
    id: "pin",
    label: "Pin/Unpin",
    icon: <Pin className="w-4 h-4" />,
    shortcut: "P",
  },
  DELETE_ACTION,
];

const SOURCE_ACTIONS: SourceAction[] = [
  {
    id: "open",
    label: "View in Panel",
    icon: <FolderOpen className="w-4 h-4" />,
    shortcut: "↵",
  },
  RENAME_ACTION,
  DELETE_ACTION,
];

// ─────────────────────────────────────────────────────────────────────
// Fuzzy Search Implementation
// ─────────────────────────────────────────────────────────────────────

/**
 * Simple fuzzy search with scoring.
 * Returns a score (higher is better match), or 0 if no match.
 */
function fuzzyMatch(text: string, query: string): number {
  if (!query) return 1; // No query = show all

  const textLower = text.toLowerCase();
  const queryLower = query.toLowerCase();

  // Exact match gets highest score
  if (textLower === queryLower) return 100;

  // Starts with query gets high score
  if (textLower.startsWith(queryLower)) return 90;

  // Contains exact substring gets good score
  if (textLower.includes(queryLower)) return 80;

  // Fuzzy match: check if all query chars appear in order
  let queryIdx = 0;
  let score = 0;
  let consecutiveBonus = 0;
  let lastMatchIdx = -2;

  for (let i = 0; i < textLower.length && queryIdx < queryLower.length; i++) {
    if (textLower[i] === queryLower[queryIdx]) {
      score += 10;
      // Bonus for consecutive matches
      if (i === lastMatchIdx + 1) {
        consecutiveBonus += 5;
      }
      // Bonus for matching at word boundaries
      if (
        i === 0 ||
        textLower[i - 1] === " " ||
        textLower[i - 1] === "-" ||
        textLower[i - 1] === "_"
      ) {
        score += 5;
      }
      lastMatchIdx = i;
      queryIdx++;
    }
  }

  // All query chars must be found
  if (queryIdx < queryLower.length) return 0;

  return score + consecutiveBonus;
}

interface UniversalSearchModalProps {
  onSettingsOpen?: () => void;
}

export function UniversalSearchModal({ onSettingsOpen }: UniversalSearchModalProps) {
  const navigate = useNavigate();
  const { isMac, isMobile } = usePlatform();
  const inputRef = useRef<HTMLInputElement>(null);

  const {
    isSearchOpen,
    sources,
    setSearchOpen,
    setSourcesPanelOpen,
    removeSource,
    updateSource,
    toggleAllowedSource,
    allowedSourceIds,
  } = useUIStore();
  const { conversations, deleteConversation, updateConversationTitle, togglePinConversation } =
    useConversationStore();
  const { strictMode, toggleStrictMode, persona, setPersona } = useInputBarStore();
  const { signOut } = useAuth();
  const { refreshSources } = useFileProcessor();

  useEffect(() => {
    if (isSearchOpen) {
      refreshSources().catch(console.error);
    }
  }, [isSearchOpen, refreshSources]);

  const [query, setQuery] = useState("");
  const [categoryIndex, setCategoryIndex] = useState(0);
  const { id: activeCategory, label: categoryLabel } = categories[categoryIndex];
  const [selectedIndex, setSelectedIndex] = useState(0);

  const [screen, setScreen] = useState<SearchScreen>({ kind: "results" });
  const selectedResult = "result" in screen ? screen.result : null;
  const inActions = screen.kind !== "results";
  const [submenuIndex, setSubmenuIndex] = useState(0);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [isPinning, setIsPinning] = useState(false);

  function resetResults() {
    setSelectedIndex(0);
    setScreen({ kind: "results" });
  }

  function closeSearch() {
    setSearchOpen(false);
  }

  const allFilteredResults = useMemo(() => {
    const searching = query.trim().length > 0;
    const chats = searching ? conversations : conversations.slice(0, 8);
    const files = searching ? sources : sources.slice(0, 8);
    const rank = (rows: SearchResult[]) =>
      searching
        ? rows
            .filter((row) => row.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, 10)
        : rows;

    const strictModeIcon = (
      <div className="relative">
        <Brain className="w-4 h-4 text-purple-400" />
        {strictMode && (
          <div className="absolute inset-0 flex items-center justify-center">
            <Slash className="w-4 h-4 rotate-90 stroke-[1.5px] text-purple-400" />
          </div>
        )}
      </div>
    );

    const settings: SettingResult[] = [
      {
        id: "strict-mode",
        title: strictMode ? "Disable Strict Mode" : "Enable Strict Mode",
        subtitle: strictMode
          ? "Currently using sources only"
          : "Currently using sources + general knowledge",
        category: "settings",
        icon: strictModeIcon,
        score: fuzzyMatch("strict mode", query),
      },
      {
        id: "persona",
        title: `AI Persona: ${persona}`,
        subtitle: "Click to change AI personality",
        category: "settings",
        icon: <User className="w-4 h-4 text-blue-400" />,
        score: fuzzyMatch(`persona ${persona}`, query),
      },
      {
        id: "logout",
        title: "Log Out",
        subtitle: "Sign out of your account",
        category: "settings",
        icon: <LogOut className="w-4 h-4 text-red-400" />,
        score: fuzzyMatch("logout sign out", query) || (query.trim() ? 0 : 1),
      },
      {
        id: "open-settings-modal",
        title: "Open Settings",
        subtitle: "View all settings",
        category: "settings",
        icon: <Settings className="w-4 h-4 text-white" />,
        score: fuzzyMatch("settings open", query) || (query.trim() ? 0 : 1),
      },
    ];

    return {
      conversations: rank(
        chats.map((conv) => ({
          id: conv.id,
          title: conv.title,
          subtitle: new Date(conv.createdAt).toLocaleDateString(),
          category: "conversations",
          icon: <MessageSquare className="w-4 h-4 text-blue-400" />,
          score: searching ? fuzzyMatch(conv.title, query) : 1,
          originalData: conv,
        })),
      ),
      sources: rank(
        files.map((source) => ({
          id: String(source.id),
          title: source.name,
          subtitle: source.type,
          category: "sources",
          icon: <FileText className="w-4 h-4 text-emerald-400" />,
          score: searching ? fuzzyMatch(source.name, query) : 1,
          originalData: source,
        })),
      ),
      settings: rank(settings),
    };
  }, [query, conversations, sources, strictMode, persona]);

  const filteredResults = allFilteredResults[activeCategory];
  function goBack() {
    if (screen.kind === "rename" || screen.kind === "delete") {
      setScreen({ kind: "actions", result: screen.result });
    } else if (inActions) {
      setScreen({ kind: "results" });
    } else closeSearch();
  }

  function startRename(result: ActionResult) {
    const dot = result.category === "sources" ? result.title.lastIndexOf(".") : -1;
    setScreen({
      kind: "rename",
      result,
      name: dot < 0 ? result.title : result.title.slice(0, dot),
      extension: dot < 0 ? "" : result.title.slice(dot),
    });
  }

  useEffect(() => {
    if (!isSearchOpen) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 50);
    // The navigation shortcut can also close Search from outside the modal.
    const unsubscribe = useUIStore.subscribe(({ isSearchOpen }) => {
      if (isSearchOpen) return;
      setCategoryIndex(0);
      setQuery("");
      resetResults();
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [isSearchOpen]);

  useEffect(() => {
    if (screen.kind === "rename") {
      setTimeout(() => renameInputRef.current?.focus(), 50);
    }
  }, [screen.kind]);

  async function handleConversationAction(
    action: ConversationAction["id"],
    result: ConversationResult,
  ) {
    const conv = result.originalData;

    switch (action) {
      case "open":
        void navigate({ to: "/chat/$id", params: { id: result.id } });
        closeSearch();
        break;
      case "rename":
        startRename(result);
        break;
      case "pin":
        if (isPinning) return;
        setIsPinning(true);
        try {
          await togglePinConversation(result.id);
          toast.success(conv.isPinned ? "Unpinned conversation" : "Pinned conversation");
          setScreen({ kind: "results" });
        } catch {
          toast.error("Failed to update pin status");
        } finally {
          setIsPinning(false);
        }
        break;
      case "delete":
        setScreen({ kind: "delete", result });
        break;
    }
  }

  function handleSourceAction(action: SourceAction["id"], result: SourceResult) {
    switch (action) {
      case "open":
        useUIStore.getState().setSourcesSearchQuery(result.title);
        useUIStore.getState().setSourcesPanelTab("knowledge-base");
        setSourcesPanelOpen(true);
        closeSearch();
        break;
      case "rename":
        startRename(result);
        break;
      case "toggle-rag": {
        toggleAllowedSource(result.id);
        const isNowAllowed = isSourceAllowed(useUIStore.getState().allowedSourceIds, result.id);
        toast.success(isNowAllowed ? "Source enabled for RAG" : "Source disabled for RAG");
        setScreen({ kind: "results" });
        break;
      }
      case "delete":
        setScreen({ kind: "delete", result });
        break;
    }
  }

  function handleSelect(result: SearchResult) {
    if (result.category !== "settings") {
      setScreen({ kind: "actions", result });
      setSubmenuIndex(0);
      return;
    }
    switch (result.id) {
      case "strict-mode":
        toggleStrictMode();
        toast.success(strictMode ? "Switched to hybrid mode" : "Switched to strict mode");
        break;
      case "persona":
        setScreen({ kind: "persona" });
        setSubmenuIndex(0);
        break;
      case "open-settings-modal":
        closeSearch();
        onSettingsOpen?.();
        break;
      case "logout":
        signOut().then(() => {
          toast.success("Logged out successfully");
          void navigate({ to: "/" });
        });
        break;
    }
  }

  function handlePersonaSelect(selectedPersona: Persona) {
    setPersona(selectedPersona);
    toast.success(`Persona changed to ${selectedPersona}`);
    setScreen({ kind: "results" });
  }

  async function handleRenameSubmit() {
    if (screen.kind !== "rename" || isRenaming) return;
    const { result, extension } = screen;
    const name = screen.name.trim();
    if (!name) return;
    setIsRenaming(true);
    try {
      if (result.category === "conversations") {
        await updateConversationTitle(result.id, name);
        toast.success("Conversation renamed");
      } else {
        const finalName = name + extension;
        await renameFile(result.id, finalName);
        updateSource(result.id, { name: finalName });
        toast.success("Source renamed");
      }
      setScreen({ kind: "results" });
    } catch {
      toast.error(
        result.category === "conversations"
          ? "Failed to rename conversation"
          : "Failed to rename source",
      );
    } finally {
      setIsRenaming(false);
    }
  }

  async function handleDeleteConfirm() {
    if (screen.kind !== "delete" || isDeleting) return;
    const { result } = screen;

    setIsDeleting(true);
    try {
      if (result.category === "conversations") {
        await Promise.all([
          deleteConversation(result.id),
          new Promise((resolve) => setTimeout(resolve, 800)),
        ]);
      } else {
        await deleteFile(result.id);
        const userId = useConversationStore.getState().userId;
        if (userId) {
          await filesCache.deleteFile(result.id, userId);
        }
        removeSource(result.originalData.id);
      }
      toast.success(`Deleted "${result.title}"`);
      setScreen({ kind: "results" });
    } catch {
      const kind = result.category === "conversations" ? "conversation" : "source";
      toast.error(`Failed to delete ${kind}`);
    } finally {
      setIsDeleting(false);
    }
  }

  // Keep the listener stable while reading the latest search state.
  const handleKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (screen.kind === "delete") {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === "Escape" || e.key === "c" || e.key === "C") {
        goBack();
      } else if (e.key === "Enter") {
        void handleDeleteConfirm();
      }
      return;
    }

    if (screen.kind === "rename") {
      if (e.key !== "Escape" && e.key !== "Enter") return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") goBack();
      else void handleRenameSubmit();
      return;
    }

    if (e.key === "Escape") {
      e.preventDefault();
      goBack();
      return;
    }

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      let count = filteredResults.length;
      if (screen.kind === "persona") count = PERSONAS.length;
      else if (selectedResult) {
        count =
          selectedResult.category === "conversations"
            ? CONVERSATION_ACTIONS.length
            : SOURCE_ACTIONS.length;
      }
      const setIndex = inActions ? setSubmenuIndex : setSelectedIndex;
      const last = count - 1;
      if (e.key === "ArrowDown") setIndex((prev) => (prev < last ? prev + 1 : 0));
      else setIndex((prev) => (prev > 0 ? prev - 1 : last));
      return;
    }

    if (screen.kind === "persona") {
      if (e.key === "Enter") {
        e.preventDefault();
        handlePersonaSelect(PERSONAS[submenuIndex]);
      }
      return;
    }

    if (selectedResult) {
      const isConversation = selectedResult.category === "conversations";
      switch (e.key) {
        case "Enter":
          e.preventDefault();
          if (isConversation) {
            handleConversationAction(CONVERSATION_ACTIONS[submenuIndex].id, selectedResult);
          } else {
            handleSourceAction(SOURCE_ACTIONS[submenuIndex].id, selectedResult);
          }
          break;
        case "r":
        case "R":
          e.preventDefault();
          startRename(selectedResult);
          break;
        case "p":
        case "P":
          if (isConversation) {
            e.preventDefault();
            handleConversationAction("pin", selectedResult);
          }
          break;
        case "t":
        case "T":
          if (!isConversation) {
            e.preventDefault();
            handleSourceAction("toggle-rag", selectedResult);
          }
          break;
        case "d":
        case "D":
          e.preventDefault();
          setScreen({ kind: "delete", result: selectedResult });
          break;
      }
      return;
    }

    switch (e.key) {
      case "Enter":
        e.preventDefault();
        if (filteredResults[selectedIndex]) {
          handleSelect(filteredResults[selectedIndex]);
        }
        break;
      case "Tab":
        e.preventDefault();
        setCategoryIndex((prev) => (prev + 1) % categories.length);
        resetResults();
        break;
    }
  });

  useEffect(() => {
    if (!isSearchOpen) return;
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSearchOpen]);

  function renderAction(
    action: ConversationAction | SourceAction,
    index: number,
    onSelect: () => void,
  ) {
    let { label, icon } = action;
    const loading = action.id === "pin" && isPinning;
    if (action.id === "pin" && selectedResult?.category === "conversations") {
      const { isPinned } = selectedResult.originalData;
      label = isPinned ? "Unpin" : "Pin";
      icon = <Pin className={cn("w-4 h-4", isPinned && "fill-current")} />;
    } else if (action.id === "toggle-rag" && selectedResult?.category === "sources") {
      const allowed = isSourceAllowed(allowedSourceIds, selectedResult.id);
      label = allowed ? "Disable for RAG" : "Enable for RAG";
      icon = allowed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />;
    }

    return (
      <button
        type="button"
        key={action.id}
        onClick={onSelect}
        onMouseEnter={() => setSubmenuIndex(index)}
        disabled={loading}
        className={cn(
          "w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors disabled:opacity-70",
          submenuIndex === index ? "bg-white/10" : "hover:bg-white/5",
        )}
      >
        <div className="shrink-0 text-white/60">
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : icon}
        </div>
        <span className="flex-1 text-sm text-white">{label}</span>
        <kbd className="px-1.5 py-0.5 text-[10px] bg-white/10 text-white/40 rounded font-mono">
          {action.shortcut}
        </kbd>
      </button>
    );
  }

  // Highlight matching text with fuzzy support
  const highlightMatch = (text: string, query: string) => {
    if (!query.trim()) return text;

    // For simple contains match, highlight the substring
    const lowerText = text.toLowerCase();
    const lowerQuery = query.toLowerCase();
    const idx = lowerText.indexOf(lowerQuery);

    if (idx >= 0) {
      return (
        <>
          {text.slice(0, idx)}
          <span className="text-white bg-white/20 rounded px-0.5">
            {text.slice(idx, idx + query.length)}
          </span>
          {text.slice(idx + query.length)}
        </>
      );
    }

    // For fuzzy match, highlight individual matching chars
    const result: React.ReactNode[] = [];
    let queryIdx = 0;

    for (let i = 0; i < text.length; i++) {
      if (queryIdx < lowerQuery.length && text[i].toLowerCase() === lowerQuery[queryIdx]) {
        result.push(
          <span key={i} className="text-white bg-white/20 rounded px-0.5">
            {text[i]}
          </span>,
        );
        queryIdx++;
      } else {
        result.push(text[i]);
      }
    }

    return <>{result}</>;
  };

  return (
    <AnimatePresence>
      {isSearchOpen && (
        <div className="workspace-viewport z-[200] flex items-start justify-center md:pt-[15vh] md:p-4">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={closeSearch}
          />

          {/* Modal */}
          <motion.div
            role="dialog"
            aria-label="Search"
            aria-modal="true"
            initial={{ scale: isMobile ? 1 : 0.95, opacity: 0, y: isMobile ? 12 : -20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="relative bg-[#0A0A0A] md:border border-white/10 md:rounded-2xl w-full md:max-w-lg max-md:h-full max-h-full flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="flex shrink-0 items-center gap-1 px-2 py-3 md:gap-3 md:px-4 md:border-b border-white/10">
              <button
                type="button"
                aria-label={inActions ? "Back to search" : "Close search"}
                onClick={goBack}
                className="grid size-11 place-items-center rounded-full active:bg-white/10 md:hidden"
              >
                <ArrowLeft size={21} />
              </button>
              {isMobile && inActions ? (
                <h2 className="font-semibold">
                  {screen.kind === "persona"
                    ? "Persona"
                    : screen.kind === "rename"
                      ? "Rename"
                      : screen.kind === "delete"
                        ? "Confirm deletion"
                        : "Actions"}
                </h2>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-2 md:gap-3 max-md:mr-2 max-md:h-12 max-md:rounded-2xl max-md:bg-white/[0.07] max-md:pl-3 max-md:ring-1 max-md:ring-inset max-md:ring-white/10 max-md:focus-within:ring-white/25">
                  <Search className="size-5 text-white/50 shrink-0" />
                  <input
                    ref={inputRef}
                    type="text"
                    aria-label="Search"
                    enterKeyHint="search"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      resetResults();
                    }}
                    placeholder={
                      isMobile
                        ? `Search ${categoryLabel.toLowerCase()}`
                        : "Search conversations, sources, and settings..."
                    }
                    className="flex-1 min-w-0 bg-transparent text-white text-sm placeholder:text-white/45 outline-none"
                  />
                  {query && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      className="grid size-11 shrink-0 place-items-center text-white/65 md:hidden"
                      onClick={() => {
                        setQuery("");
                        resetResults();
                        inputRef.current?.focus();
                      }}
                    >
                      <X size={18} />
                    </button>
                  )}
                </div>
              )}
              <button
                type="button"
                aria-label="Close search"
                onClick={closeSearch}
                className="hidden md:block p-1 hover:bg-white/10 rounded-md transition-colors"
              >
                <X className="size-4 text-white/40" />
              </button>
            </div>

            {(!isMobile || !inActions) && (
              <div className="flex shrink-0 items-center gap-1 px-4 md:py-2 border-b border-white/10">
                {categories.map(({ id, label, icon: Icon }, index) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={activeCategory === id}
                    onClick={() => {
                      setCategoryIndex(index);
                      resetResults();
                    }}
                    className={cn(
                      "flex items-center justify-center gap-1 md:gap-1.5 max-md:flex-1 max-md:h-11 max-md:border-b-2 md:px-3 md:py-1.5 text-sm md:text-xs font-medium md:rounded-lg transition-colors",
                      activeCategory === id
                        ? "border-white md:bg-white/10 text-white"
                        : "border-transparent text-white/55 hover:text-white/80 md:hover:bg-white/5",
                    )}
                  >
                    <Icon className="hidden md:block size-3.5" />
                    {id === "conversations" && !isMobile ? "Conversations" : label}
                    {query.trim() && (
                      <span className="rounded-full bg-white/10 px-1.5 py-0.5 text-[10px]">
                        {allFilteredResults[id].length}
                      </span>
                    )}
                  </button>
                ))}
                <span className="hidden md:block ml-auto text-[10px] text-white/30 font-mono">
                  Tab to switch
                </span>
              </div>
            )}

            {/* Results */}
            <div
              key={activeCategory}
              className="min-h-0 md:max-h-[50vh] overscroll-contain overflow-y-auto max-md:pb-[env(safe-area-inset-bottom)] max-md:[&_button]:min-h-11"
            >
              {filteredResults.length === 0 ? (
                <div className="py-12 px-6 text-center">
                  <Search className="mx-auto mb-3 size-6 text-white/40 md:hidden" />
                  <p className="text-sm text-white/70">
                    {query ? "No results found" : `No ${categoryLabel.toLowerCase()} yet`}
                  </p>
                  {query && (
                    <p className="mt-1 text-sm text-white/45 md:hidden">
                      Try another keyword or category.
                    </p>
                  )}
                </div>
              ) : screen.kind === "persona" ? (
                <div className="py-2">
                  <div className="px-4 py-2 border-b border-white/5">
                    <p className="text-xs text-white/40">Select AI Persona:</p>
                  </div>
                  {PERSONAS.map((p, index) => (
                    <button
                      type="button"
                      key={p}
                      onClick={() => handlePersonaSelect(p)}
                      onMouseEnter={() => setSubmenuIndex(index)}
                      className={cn(
                        "w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors",
                        submenuIndex === index ? "bg-white/10" : "hover:bg-white/5",
                      )}
                    >
                      <span className="flex-1 text-sm text-white capitalize">{p}</span>
                      {persona === p && <Check className="w-4 h-4 text-emerald-400" />}
                    </button>
                  ))}
                </div>
              ) : selectedResult ? (
                /* Submenu for conversation actions */
                <div className="py-2">
                  <div className="px-4 py-2 border-b border-white/5">
                    <p className="text-xs text-white/40">Actions for:</p>
                    <p className="text-sm text-white truncate">{selectedResult.title}</p>
                  </div>

                  {screen.kind === "rename" ? (
                    <div className="px-4 py-4">
                      <div className="flex items-center bg-white/5 border border-white/10 rounded-lg px-3 focus-within:border-white/20">
                        <input
                          ref={renameInputRef}
                          type="text"
                          value={screen.name}
                          onChange={(e) => setScreen({ ...screen, name: e.target.value })}
                          placeholder="New name..."
                          className="w-full bg-transparent py-2.5 text-sm text-white placeholder:text-white/30 outline-none flex-1 min-w-0"
                        />
                        {screen.extension && (
                          <span className="text-sm text-white/40 select-none ml-1">
                            {screen.extension}
                          </span>
                        )}
                      </div>
                      <div className="flex gap-2 mt-3">
                        <button
                          type="button"
                          onClick={goBack}
                          disabled={isRenaming}
                          className="flex-1 py-2.5 text-xs text-white/50 hover:text-white hover:bg-white/5 rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                          Cancel
                          <kbd className="px-1.5 py-0.5 text-[10px] bg-white/10 text-white/40 rounded font-mono">
                            C
                          </kbd>
                        </button>
                        <button
                          type="button"
                          onClick={handleRenameSubmit}
                          disabled={isRenaming}
                          className="flex-1 py-2.5 text-xs bg-white/10 text-white hover:bg-white/20 rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-70"
                        >
                          {isRenaming ? (
                            <>
                              <Loader2 className="w-3 h-3 animate-spin" />
                              Saving...
                            </>
                          ) : (
                            <>
                              Save
                              <kbd className="px-1.5 py-0.5 text-[10px] bg-white/10 text-white/40 rounded font-mono">
                                ↵
                              </kbd>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ) : screen.kind === "delete" ? (
                    <div className="px-4 py-4">
                      <div className="text-center mb-4">
                        <p className="text-sm text-white">
                          Delete this{" "}
                          {selectedResult.category === "conversations" ? "conversation" : "source"}?
                        </p>
                        <p className="text-xs text-white/40 mt-1">This action cannot be undone.</p>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={goBack}
                          disabled={isDeleting}
                          className="flex-1 py-2.5 text-xs text-white/50 hover:text-white hover:bg-white/5 rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
                        >
                          Cancel
                          <kbd className="px-1.5 py-0.5 text-[10px] bg-white/10 text-white/40 rounded font-mono">
                            C
                          </kbd>
                        </button>
                        <button
                          type="button"
                          onClick={handleDeleteConfirm}
                          disabled={isDeleting}
                          className="flex-1 py-2.5 text-xs bg-red-500/20 text-red-400 hover:bg-red-500/30 rounded-lg transition-colors flex items-center justify-center gap-2 disabled:opacity-70"
                        >
                          {isDeleting ? (
                            <>
                              <Loader2 className="w-3 h-3 animate-spin" />
                              Deleting...
                            </>
                          ) : (
                            <>
                              Delete
                              <kbd className="px-1.5 py-0.5 text-[10px] bg-red-500/20 text-red-300/60 rounded font-mono">
                                ↵
                              </kbd>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ) : selectedResult.category === "conversations" ? (
                    CONVERSATION_ACTIONS.map((action, index) =>
                      renderAction(action, index, () =>
                        handleConversationAction(action.id, selectedResult),
                      ),
                    )
                  ) : (
                    SOURCE_ACTIONS.map((action, index) =>
                      renderAction(action, index, () =>
                        handleSourceAction(action.id, selectedResult),
                      ),
                    )
                  )}
                </div>
              ) : (
                <div className="py-2">
                  {isMobile && !query && activeCategory !== "settings" && (
                    <h3 className="px-5 pt-3 pb-2 text-xs font-medium text-white/50">
                      {activeCategory === "conversations" ? "Recent chats" : "Knowledge base"}
                    </h3>
                  )}
                  {filteredResults.map((result, index) => (
                    <button
                      type="button"
                      key={result.id}
                      onClick={() => handleSelect(result)}
                      onMouseEnter={() => setSelectedIndex(index)}
                      className={cn(
                        "w-full flex items-center gap-3 px-4 py-3 md:py-2.5 text-left transition-colors active:bg-white/10",
                        selectedIndex === index ? "md:bg-white/10" : "hover:bg-white/5",
                      )}
                    >
                      <div className="shrink-0 max-md:grid max-md:place-items-center max-md:size-10 max-md:rounded-xl max-md:bg-white/[0.06]">
                        {result.icon}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[15px] md:text-sm text-white truncate">
                          {highlightMatch(result.title, query)}
                        </p>
                        {result.subtitle && (
                          <p className="text-xs text-white/50 truncate max-md:mt-1">
                            {result.subtitle}
                          </p>
                        )}
                      </div>
                      {(isMobile || selectedIndex === index) && (
                        <ChevronRight className="w-4 h-4 text-white/30 shrink-0" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Footer with keyboard hints */}
            <div className="hidden md:flex items-center justify-between px-4 py-2.5 border-t border-white/5 bg-white/[0.02]">
              <div className="flex items-center gap-4 text-[10px] text-white/30">
                <span className="flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono">↑</kbd>
                  <kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono">↓</kbd>
                  <span className="ml-1">navigate</span>
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono">↵</kbd>
                  <span className="ml-1">
                    {selectedResult
                      ? "confirm"
                      : screen.kind === "persona"
                        ? "select"
                        : activeCategory === "settings" &&
                            filteredResults[selectedIndex]?.id === "strict-mode"
                          ? "toggle"
                          : "actions"}
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono">esc</kbd>
                  <span className="ml-1">{inActions ? "back" : "close"}</span>
                </span>
              </div>
              <div className="flex items-center gap-1 text-[10px] text-white/30">
                <kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono">
                  {isMac ? "⌘" : "Ctrl"}
                </kbd>
                <kbd className="px-1.5 py-0.5 bg-white/10 rounded font-mono">K</kbd>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
