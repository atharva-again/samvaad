import { ChatView } from "@/components/chat/ChatView";
import { SourcesPanel } from "@/components/chat/SourcesPanel";
import { IconNavRail } from "@/components/navigation/IconNavRail";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { isMobileViewport } from "@/hooks/usePlatform";
import { useUIStore } from "@/lib/stores/useUIStore";

interface Swipe {
  id: number;
  x: number;
  y: number;
  time: number;
  panel: HTMLElement;
  horizontal: boolean;
}

export function ChatWorkspace({ conversationId }: { conversationId?: string }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const swipe = useRef<Swipe | null>(null);

  function cancelSwipe() {
    swipe.current = null;
  }

  function startSwipe(event: PointerEvent) {
    cancelSwipe();
    if (!event.isPrimary || event.button !== 0 || !isMobileViewport()) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const panel = target.closest<HTMLElement>("[data-swipe-panel]");
    if (!panel || target.closest("input, textarea, select, [contenteditable], [role=slider]"))
      return;
    const scrollable = target.closest("pre, table, .overflow-x-auto");
    if (scrollable && scrollable.scrollWidth > scrollable.clientWidth) return;
    swipe.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      time: event.timeStamp,
      panel,
      horizontal: false,
    };
  }

  function trackSwipe(event: PointerEvent) {
    const start = swipe.current;
    if (!start || start.id !== event.pointerId || start.horizontal) return;
    const dx = Math.abs(event.clientX - start.x);
    const dy = Math.abs(event.clientY - start.y);
    if (Math.max(dx, dy) < 10) return;
    // Lock direction, but don't time out a slow drag. An actual context menu
    // takes precedence over swiping the message underneath it.
    if (dy > dx * 1.2 || document.querySelector('[role="menu"]')) {
      cancelSwipe();
    } else if (dx > dy * 1.25) {
      start.horizontal = true;
      // Release on the panel, not a button or conversation link under the finger.
      start.panel.setPointerCapture(event.pointerId);
    }
  }

  function endSwipe(event: PointerEvent) {
    const start = swipe.current;
    cancelSwipe();
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const duration = event.timeStamp - start.time;
    if (!start.horizontal && Math.abs(dx) < Math.abs(dy) * 1.25) return;
    if (Math.abs(dx) < (duration < 220 ? 28 : 44)) return;

    const ui = useUIStore.getState();
    if (ui.isSearchOpen) return;
    const panel = start.panel.dataset.swipePanel;
    if (panel === "sidebar" && dx < 0) setDrawerOpen(false);
    if (panel === "sources" && dx > 0) ui.setSourcesPanelOpen(false);
    if (panel !== "chat" || drawerOpen || ui.isSourcesPanelOpen) return;

    if (dx > 0) {
      setDrawerOpen(true);
    } else {
      ui.setSourcesPanelTab("knowledge-base");
      ui.setSourcesPanelOpen(true);
    }
  }

  // Safari resizes the visual viewport, not the layout viewport, for the keyboard.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const update = () => {
      if (viewport.scale === 1) {
        root.style.setProperty("--workspace-height", `${viewport.height}px`);
        root.style.setProperty("--workspace-top", `${viewport.offsetTop}px`);
      }
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      root.style.removeProperty("--workspace-height");
      root.style.removeProperty("--workspace-top");
    };
  }, []);

  return (
    <main
      className="workspace-viewport flex flex-col md:flex-row bg-[#0a0a0a] text-white overflow-hidden"
      onPointerDownCapture={startSwipe}
      onPointerMoveCapture={trackSwipe}
      onPointerUpCapture={endSwipe}
      onPointerCancelCapture={cancelSwipe}
      onContextMenuCapture={cancelSwipe}
      onDragStartCapture={(event) => {
        if (swipe.current) event.preventDefault();
      }}
    >
      <IconNavRail drawerOpen={drawerOpen} setDrawerOpen={setDrawerOpen} />
      <ChatView conversationId={conversationId} />
      <SourcesPanel />
    </main>
  );
}
