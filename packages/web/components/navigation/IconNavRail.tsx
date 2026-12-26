"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Dialog } from "@base-ui/react/dialog";
import {
  ChevronsLeft,
  ChevronsRight,
  FolderOpen,
  History,
  Menu,
  X,
  MessageSquarePlus,
  Pin,
  Search,
} from "lucide-react";
import { Link, useNavigate } from "@tanstack/react-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  DeleteConfirmModal,
  RenameModal,
  SettingsModal,
  UniversalSearchModal,
} from "@/components/modals";
import { ActionTooltip } from "@/components/ui/action-tooltip";
import { useAuth } from "@/contexts/AuthContext";
import { useGroupedConversations } from "@/hooks/useGroupedConversations";
import { usePlatform } from "@/hooks/usePlatform";
import { type Conversation, useConversationStore } from "@/lib/stores/useConversationStore";
import { useInputBarStore } from "@/lib/stores/useInputBarStore";
import { useUIStore } from "@/lib/stores/useUIStore";
import { cn } from "@/lib/utils";
import { AccountMenu } from "./sidebar/AccountMenu";
import { ConversationItem } from "./sidebar/ConversationItem";
import { NavItem } from "./sidebar/NavItem";
import { PopoverContent } from "./sidebar/PopoverContent";
import { SectionWithPopover } from "./sidebar/SectionWithPopover";

export function IconNavRail({
  drawerOpen,
  setDrawerOpen,
}: {
  drawerOpen: boolean;
  setDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const navigate = useNavigate();
  const { user, isLoading, signOut } = useAuth();
  const {
    isSidebarOpen,
    toggleSidebar,
    isSearchOpen,
    toggleSourcesPanel,
    isSourcesPanelOpen,
    toggleSearch,
  } = useUIStore();
  const [showAccountMenu, setShowAccountMenu] = useState(false);

  const userAvatar = user?.image;
  const userName = user?.name || user?.email;
  const userInitial = userName ? userName.charAt(0).toUpperCase() : "U";
  // Account Menu Hover Logic
  const accountTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const handleAccountMouseEnter = () => {
    if (accountTimeoutRef.current) {
      clearTimeout(accountTimeoutRef.current);
      accountTimeoutRef.current = null;
    }
    setShowAccountMenu(true);
  };

  const handleAccountMouseLeave = () => {
    accountTimeoutRef.current = setTimeout(() => {
      setShowAccountMenu(false);
    }, 100);
  };

  const handleLogout = async () => {
    // Clear local caches for privacy
    const { conversationCache } = await import("@/lib/cache/conversationCache");
    const { filesCache } = await import("@/lib/cache/filesCache");
    await Promise.all([conversationCache.clear(), filesCache.clear()]);

    // Reset store states
    useConversationStore.setState({
      conversations: [],
      messages: [],
      currentConversationId: null,
      pendingConversationId: null,
      conversationStatus: "idle",
      hasFetchedConversations: false,
    });
    useUIStore.setState({
      sources: [],
      hasFetchedSources: false,
    });
    useInputBarStore.setState({
      hasInteracted: false,
    });
    await signOut();
  };

  const {
    conversations,
    currentConversationId,
    isLoadingConversations,
    fetchConversations,
    deleteConversation,
    updateConversationTitle,
    togglePinConversation,
    // Bulk Actions
    isSelectMode,
    selectedIds,
    toggleSelection,
    deleteSelectedConversations,
  } = useConversationStore();
  const { modifier: altKey, isMac, isMobile } = usePlatform();
  const isExpanded = isMobile || isSidebarOpen;
  const metaKey = isMac ? "Cmd" : "Ctrl";

  const [isPinnedMenuOpen, setIsPinnedMenuOpen] = useState(false);
  const [isHistoryMenuOpen, setIsHistoryMenuOpen] = useState(false);

  // Modal states
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null);
  const [renameTarget, setRenameTarget] = useState<Conversation | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);

  const accountMenuRef = useRef<HTMLDivElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);

  // Close account menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(e.target as Node) &&
        accountButtonRef.current &&
        !accountButtonRef.current.contains(e.target as Node)
      ) {
        setShowAccountMenu(false);
      }
    };
    if (showAccountMenu) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showAccountMenu]);

  const handleSearch = useCallback(() => {
    setDrawerOpen(false);
    toggleSearch();
  }, [setDrawerOpen, toggleSearch]);

  function handleSources() {
    setDrawerOpen(false);
    toggleSourcesPanel();
  }

  function openSettings() {
    setDrawerOpen(false);
    setIsSettingsModalOpen(true);
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // New Chat: Alt + N (Option + N)
      if (e.altKey && (e.key === "n" || e.key === "N")) {
        e.preventDefault();
        void navigate({ to: "/" });
      }

      // Toggle Sidebar: Ctrl + / (Cmd + /)
      // Use metaKey for Mac, ctrlKey for Windows/Linux
      const isCmdOrCtrl = isMac ? e.metaKey : e.ctrlKey;
      if (isCmdOrCtrl && e.key === "/") {
        e.preventDefault();
        if (isMobile) setDrawerOpen((open) => !open);
        else toggleSidebar();
      }

      // Universal Search: Cmd/Ctrl + K
      if (isCmdOrCtrl && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        handleSearch();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMac, isMobile, toggleSidebar, navigate, handleSearch, setDrawerOpen]);

  // Fetch conversations on mount (cache-first, then background sync)
  useEffect(() => {
    fetchConversations(); // No forceRefresh = cache-first behavior
  }, [fetchConversations]);

  // ─────────────────────────────────────────────────────────────────────
  // Handlers
  // ─────────────────────────────────────────────────────────────────────
  // Group conversations by date
  const groupedConversations = useGroupedConversations(conversations);

  const pinnedConversations = groupedConversations.pinned;

  const _handleSelectConversation = (id: string) => {
    void navigate({ to: "/chat/$id", params: { id } });
  };

  const handleRenameConversation = (id: string) => {
    const conv = conversations.find((c) => c.id === id);
    setDrawerOpen(false);
    if (conv) setRenameTarget(conv);
  };

  const handlePinConversation = (id: string) => {
    const conv = conversations.find((c) => c.id === id);
    const wasPinned = conv?.isPinned;
    togglePinConversation(id);
    toast.success(wasPinned ? "Unpinned conversation" : "Pinned conversation");
  };

  const handleDeleteConversation = (id: string) => {
    const conv = conversations.find((c) => c.id === id);
    setDrawerOpen(false);
    if (conv) setDeleteTarget(conv);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const title = deleteTarget.title;
    setIsDeleting(true);
    try {
      await deleteConversation(deleteTarget.id);
      setDeleteTarget(null);
      toast.success(`Deleted "${title}"`);
    } catch {
      toast.error("Failed to delete conversation");
    } finally {
      setIsDeleting(false);
    }
  };

  const confirmRename = async (newName: string) => {
    if (!renameTarget) return;
    setIsRenaming(true);
    try {
      await updateConversationTitle(renameTarget.id, newName);
      setRenameTarget(null);
      toast.success("Conversation renamed");
    } catch {
      toast.error("Failed to rename conversation");
    } finally {
      setIsRenaming(false);
    }
  };

  // Bulk Delete Handlers
  const _handleBulkDelete = async () => {
    if (!confirm(`Are you sure you want to delete ${selectedIds.size} conversations?`)) return;
    await deleteSelectedConversations();
  };

  const rail = (
    <div
      onClickCapture={(event) => {
        if (!isSelectMode && event.target instanceof Element && event.target.closest("a"))
          setDrawerOpen(false);
      }}
      className={cn(
        "h-full shrink-0 bg-[#0a0a0a] border-r border-white/5 flex flex-col transition-all duration-300 relative",
        isMobile ? "w-full" : isExpanded ? "w-60" : "w-14",
      )}
    >
      <Link
        to="/"
        className={cn(
          "h-14 border-b border-white/5 shrink-0 flex items-center hover:bg-white/5 transition-colors",
          isExpanded ? "px-5 justify-start" : "justify-center",
        )}
      >
        {isExpanded ? (
          <span className="text-white font-bold text-lg tracking-tight">Samvaad</span>
        ) : (
          <span className="text-white font-bold text-xl">S</span>
        )}
      </Link>

      {/* Navigation */}
      <nav className={cn("flex-1 py-3 px-2", isExpanded ? "overflow-y-auto" : "overflow-visible")}>
        {/* Top Navigation Items */}
        <div className="space-y-1">
          <NavItem
            id={isMobile ? undefined : "walkthrough-search-trigger"}
            icon={<Search className="w-5 h-5" />}
            label="Search"
            shortcut="⌘K"
            isExpanded={isExpanded}
            isActive={isSearchOpen}
            onClick={handleSearch}
            tooltipLabel="Search"
            tooltipShortcut="Mod+K"
          />
          <NavItem
            id={isMobile ? undefined : "walkthrough-new-chat"}
            icon={<MessageSquarePlus className="w-5 h-5" />}
            label="New Chat"
            isExpanded={isExpanded}
            isActive={!currentConversationId && !isSearchOpen && !isSourcesPanelOpen}
            onClick={() => {
              setDrawerOpen(false);
              void navigate({ to: "/" });
            }}
            tooltipLabel="New Chat"
            tooltipShortcut={`${altKey} + N`}
          />
          <NavItem
            id={isMobile ? undefined : "walkthrough-sources-trigger"}
            icon={<FolderOpen className="w-5 h-5" />}
            label="Sources"
            isExpanded={isExpanded}
            isActive={isSourcesPanelOpen}
            onClick={handleSources}
            tooltipLabel="Open Sources"
            tooltipShortcut={`${altKey} + S`}
          />
        </div>

        <div className="h-px bg-white/5 my-3" />

        {/* Pinned Section */}
        <SectionWithPopover
          icon={<Pin className="w-5 h-5" />}
          label="Pinned"
          isExpanded={isExpanded}
          forceOpen={isPinnedMenuOpen}
          popoverContent={
            <PopoverContent
              title="Pinned"
              conversations={pinnedConversations}
              isLoading={isLoadingConversations}
              onRename={handleRenameConversation}
              onPin={handlePinConversation}
              onDelete={handleDeleteConversation}
              onMenuOpenChange={setIsPinnedMenuOpen}
              isSelectMode={isSelectMode}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelection}
            />
          }
        >
          {isLoadingConversations ? (
            /* Skeleton loaders for expanded sidebar */
            <div className="space-y-1 py-1">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="ml-9 w-[calc(100%-36px)] pl-2 pr-8 py-1.5 rounded-md animate-pulse"
                >
                  <div className="h-4 bg-white/10 rounded w-3/4" />
                </div>
              ))}
            </div>
          ) : (
            pinnedConversations.map((conv) => (
              <ConversationItem
                key={conv.id}
                conversation={conv}
                isActive={currentConversationId === conv.id}
                onRename={() => handleRenameConversation(conv.id)}
                onPin={() => handlePinConversation(conv.id)}
                onDelete={() => handleDeleteConversation(conv.id)}
                isSelectMode={isSelectMode}
                isSelected={selectedIds.has(conv.id)}
                onToggleSelect={() => toggleSelection(conv.id)}
              />
            ))
          )}
        </SectionWithPopover>

        {/* History Section */}
        <SectionWithPopover
          icon={<History className="w-5 h-5" />}
          label="History"
          isExpanded={isExpanded}
          forceOpen={isHistoryMenuOpen}
          popoverContent={
            <PopoverContent
              title="History"
              conversations={groupedConversations}
              grouped
              isLoading={isLoadingConversations}
              onRename={handleRenameConversation}
              onPin={handlePinConversation}
              onDelete={handleDeleteConversation}
              onMenuOpenChange={setIsHistoryMenuOpen}
              isSelectMode={isSelectMode}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelection}
            />
          }
        >
          {isLoadingConversations ? (
            /* Skeleton loaders for expanded sidebar */
            <div className="space-y-1 py-1">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="ml-9 w-[calc(100%-36px)] pl-2 pr-8 py-1.5 rounded-md animate-pulse"
                >
                  <div className="h-4 bg-white/10 rounded w-3/4" />
                </div>
              ))}
            </div>
          ) : (
            <>
              {/* Today */}
              {groupedConversations.today.length > 0 && (
                <>
                  <div className="pl-11 pr-3 py-1 text-[10px] text-white/30 uppercase">Today</div>
                  {groupedConversations.today.slice(0, 5).map((conv) => (
                    <ConversationItem
                      key={conv.id}
                      conversation={conv}
                      isActive={currentConversationId === conv.id}
                      onRename={() => handleRenameConversation(conv.id)}
                      onPin={() => handlePinConversation(conv.id)}
                      onDelete={() => handleDeleteConversation(conv.id)}
                      isSelectMode={isSelectMode}
                      isSelected={selectedIds.has(conv.id)}
                      onToggleSelect={() => toggleSelection(conv.id)}
                    />
                  ))}
                </>
              )}
              {/* Yesterday */}
              {groupedConversations.yesterday.length > 0 && (
                <>
                  <div className="pl-11 pr-3 py-1 text-[10px] text-white/30 uppercase mt-2">
                    Yesterday
                  </div>
                  {groupedConversations.yesterday.slice(0, 5).map((conv) => (
                    <ConversationItem
                      key={conv.id}
                      conversation={conv}
                      isActive={currentConversationId === conv.id}
                      onRename={() => handleRenameConversation(conv.id)}
                      onPin={() => handlePinConversation(conv.id)}
                      onDelete={() => handleDeleteConversation(conv.id)}
                      isSelectMode={isSelectMode}
                      isSelected={selectedIds.has(conv.id)}
                      onToggleSelect={() => toggleSelection(conv.id)}
                    />
                  ))}
                </>
              )}
              {/* Previous 7 Days */}
              {groupedConversations.previous7Days.length > 0 && (
                <>
                  <div className="pl-11 pr-3 py-1 text-[10px] text-white/30 uppercase mt-2">
                    Previous 7 Days
                  </div>
                  {groupedConversations.previous7Days.slice(0, 5).map((conv) => (
                    <ConversationItem
                      key={conv.id}
                      conversation={conv}
                      isActive={currentConversationId === conv.id}
                      onRename={() => handleRenameConversation(conv.id)}
                      onPin={() => handlePinConversation(conv.id)}
                      onDelete={() => handleDeleteConversation(conv.id)}
                      isSelectMode={isSelectMode}
                      isSelected={selectedIds.has(conv.id)}
                      onToggleSelect={() => toggleSelection(conv.id)}
                    />
                  ))}
                </>
              )}
              {/* Monthly groups (older conversations) */}
              {Object.entries(groupedConversations.months)
                .sort(([a], [b]) => {
                  // Sort by date descending (most recent month first)
                  const parseMonth = (key: string) => {
                    const [month, year] = key.split(" ");
                    const monthIndex = [
                      "January",
                      "February",
                      "March",
                      "April",
                      "May",
                      "June",
                      "July",
                      "August",
                      "September",
                      "October",
                      "November",
                      "December",
                    ].indexOf(month);
                    return new Date(parseInt(year, 10), monthIndex).getTime();
                  };
                  return parseMonth(b) - parseMonth(a);
                })
                .map(
                  ([monthKey, convs]) =>
                    convs.length > 0 && (
                      <React.Fragment key={monthKey}>
                        <div className="pl-11 pr-3 py-1 text-[10px] text-white/30 uppercase mt-2">
                          {monthKey}
                        </div>
                        {convs.slice(0, 5).map((conv) => (
                          <ConversationItem
                            key={conv.id}
                            conversation={conv}
                            isActive={currentConversationId === conv.id}
                            onRename={() => handleRenameConversation(conv.id)}
                            onPin={() => handlePinConversation(conv.id)}
                            onDelete={() => handleDeleteConversation(conv.id)}
                            isSelectMode={isSelectMode}
                            isSelected={selectedIds.has(conv.id)}
                            onToggleSelect={() => toggleSelection(conv.id)}
                          />
                        ))}
                      </React.Fragment>
                    ),
                )}
              {isExpanded && conversations.length > 10 && (
                <button
                  onClick={handleSearch}
                  className="w-full text-left pl-11 pr-3 py-1.5 text-[12px] text-white/40 hover:text-white/60 transition-colors"
                  type="button"
                >
                  Search conversations
                </button>
              )}
            </>
          )}
        </SectionWithPopover>
      </nav>

      {/* Bottom Section */}
      <div className="p-2 border-t border-white/5">
        {/* User Avatar with Account Menu */}
        <div className="relative">
          <button
            ref={accountButtonRef}
            onClick={
              isMobile ? () => setShowAccountMenu(!showAccountMenu) : handleAccountMouseEnter
            }
            onMouseEnter={isMobile ? undefined : handleAccountMouseEnter}
            onMouseLeave={isMobile ? undefined : handleAccountMouseLeave}
            className={cn(
              "flex items-center transition-colors hover:bg-white/5 cursor-pointer",
              isExpanded
                ? "gap-3 px-3 py-2 rounded-lg w-full"
                : "justify-center w-10 h-10 rounded-full mx-auto",
            )}
            type="button"
          >
            {isLoading ? (
              <>
                <div className="w-7 h-7 rounded-full bg-white/10 animate-pulse shrink-0" />
                {isExpanded && <div className="w-20 h-4 bg-white/10 rounded animate-pulse" />}
              </>
            ) : (
              <>
                {userAvatar ? (
                  <img
                    src={userAvatar}
                    alt="Profile"
                    width={28}
                    height={28}
                    className="w-7 h-7 rounded-full object-cover shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center shrink-0">
                    <span className="text-white text-xs font-medium">{userInitial}</span>
                  </div>
                )}
                {isExpanded && (
                  <span className="text-[13px] text-white/70 truncate">
                    {userName || "My Account"}
                  </span>
                )}
              </>
            )}
          </button>

          {/* Account Menu Popover */}
          <AnimatePresence>
            {showAccountMenu && (
              <motion.div
                ref={accountMenuRef}
                initial={{ opacity: 0, y: 8, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.95 }}
                transition={{ duration: 0.12, ease: "easeOut" }}
                onMouseEnter={isMobile ? undefined : handleAccountMouseEnter}
                onMouseLeave={isMobile ? undefined : handleAccountMouseLeave}
                className={cn(
                  "absolute bottom-full max-h-[calc(100dvh-5rem)] overflow-y-auto mb-2 z-[100]",
                  isExpanded ? "left-0 right-0" : "left-0",
                )}
              >
                <div className="bg-[#0F0F0F] border border-white/10 rounded-xl shadow-2xl overflow-hidden">
                  <AccountMenu
                    onClose={() => setShowAccountMenu(false)}
                    onLogout={handleLogout}
                    onSettingsOpen={openSettings}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Expand/Collapse Toggle */}
        <button
          onClick={toggleSidebar}
          className={cn(
            "hidden md:flex items-center justify-center mt-1 text-white/30 hover:text-white/60 transition-colors hover:bg-white/5 relative group cursor-pointer",
            isExpanded ? "w-full py-2 rounded-lg" : "w-10 h-10 rounded-full mx-auto",
          )}
          type="button"
        >
          {isExpanded ? (
            <ChevronsLeft className="w-4 h-4" />
          ) : (
            <ChevronsRight className="w-4 h-4" />
          )}
          <ActionTooltip
            label={isExpanded ? "Collapse Sidebar" : "Open Sidebar"}
            shortcut={`${metaKey} + /`}
            side="right"
          />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {isMobile ? (
        <Dialog.Root
          open={drawerOpen}
          onOpenChange={(open) => {
            setDrawerOpen(open);
            setShowAccountMenu(false);
          }}
        >
          <header
            data-swipe-panel="chat"
            className="flex h-14 shrink-0 items-center gap-1 border-b border-white/10 px-2"
          >
            <Dialog.Trigger
              id="walkthrough-new-chat"
              aria-label="Open navigation"
              className="grid size-11 place-items-center"
            >
              <Menu size={21} />
            </Dialog.Trigger>
            <Link to="/" className="mr-auto font-semibold tracking-tight">
              Samvaad
            </Link>
            <button
              id="walkthrough-search-trigger"
              aria-label="Search"
              onClick={handleSearch}
              className="grid size-11 place-items-center"
            >
              <Search size={20} />
            </button>
            <button
              id="walkthrough-sources-trigger"
              aria-label="Sources"
              onClick={handleSources}
              className="grid size-11 place-items-center"
            >
              <FolderOpen size={21} />
            </button>
          </header>
          <Dialog.Portal>
            <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/65" />
            <Dialog.Popup
              data-swipe-panel="sidebar"
              className="workspace-viewport z-50 w-[min(86vw,20rem)] text-white outline-none transition-transform duration-200 data-[starting-style]:-translate-x-full data-[ending-style]:-translate-x-full motion-reduce:transition-none"
            >
              <Dialog.Title className="sr-only">Navigation</Dialog.Title>
              {rail}
              <Dialog.Close
                aria-label="Close navigation"
                className="absolute right-2 top-1.5 grid size-11 place-items-center"
              >
                <X size={20} />
              </Dialog.Close>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      ) : (
        rail
      )}
      {/* Modals */}
      <DeleteConfirmModal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        isDeleting={isDeleting}
        itemName={deleteTarget?.title}
      />
      <RenameModal
        isOpen={!!renameTarget}
        onClose={() => setRenameTarget(null)}
        onConfirm={confirmRename}
        isRenaming={isRenaming}
        currentName={renameTarget?.title || ""}
      />
      <UniversalSearchModal onSettingsOpen={openSettings} />
      <SettingsModal isOpen={isSettingsModalOpen} onClose={() => setIsSettingsModalOpen(false)} />
    </>
  );
}
