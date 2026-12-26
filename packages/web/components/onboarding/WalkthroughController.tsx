"use client";

import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { usePlatform } from "@/hooks/usePlatform";
import { useUIStore } from "@/lib/stores/useUIStore";
import { ScribbleOverlay } from "./ScribbleOverlay";

// Steps ordered for linear flow (sidebar top→bottom, then center input)
const getSteps = (isMac: boolean, isMobile: boolean) => {
  const alt = isMac ? "⌥" : "Alt";
  const cmd = isMac ? "⌘" : "Ctrl";

  return [
    {
      targetId: "walkthrough-search-trigger",
      text: "Instantly search across all your conversations and uploaded files",
      shortcut: `${cmd}+K`,
    },
    {
      targetId: "walkthrough-new-chat",
      text: isMobile
        ? "Open the menu for new chats, history and account settings"
        : "Start a fresh conversation with your AI assistant",
      shortcut: `${alt}+N`,
    },
    {
      targetId: "walkthrough-sources-trigger",
      text: "View and manage your sources",
      shortcut: `${alt}+S`,
      openSourcesOnNext: true,
    },
    {
      targetId: "walkthrough-kb-tab",
      text: "Upload and manage your documents to build a personal knowledge base. Your knowledge base is shared across chats.",
    },
    {
      targetId: "walkthrough-citations-tab",
      text: "View AI-retrieved sources and citations for each response",
      openSourcesOnNext: false,
    },
    {
      targetId: "walkthrough-text-mode",
      text: "Type your questions here for text-based conversation",
      shortcut: `${alt}+T`,
    },
    {
      targetId: "walkthrough-voice-mode",
      text: "Switch to voice for hands-free, real-time conversation",
      shortcut: `${alt}+V`,
    },
  ];
};

export function WalkthroughController() {
  const { hasSeenWalkthrough, isWalkthroughStatusLoading, markWalkthroughSeen, isLoading, user } =
    useAuth();
  const { isMac, isMobile } = usePlatform();
  const { setSourcesPanelOpen } = useUIStore();
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [isVisible, setIsVisible] = useState(true);

  if (isLoading || isWalkthroughStatusLoading || !user || !isVisible || hasSeenWalkthrough) {
    return null;
  }

  const steps = getSteps(isMac, isMobile);
  const currentStep = steps[currentStepIndex];
  if (!currentStep) return null;

  const handleNext = () => {
    if (currentStep.openSourcesOnNext !== undefined)
      setSourcesPanelOpen(currentStep.openSourcesOnNext);

    if (currentStepIndex < steps.length - 1) {
      setCurrentStepIndex((prev) => prev + 1);
    } else {
      handleComplete();
    }
  };

  const handleComplete = () => {
    setSourcesPanelOpen(false);
    setIsVisible(false);
    markWalkthroughSeen();
  };

  return (
    <ScribbleOverlay
      targetId={currentStep.targetId}
      text={currentStep.text}
      shortcut={isMobile ? undefined : currentStep.shortcut}
      onNext={handleNext}
      onSkip={handleComplete}
      isLastStep={currentStepIndex === steps.length - 1}
      stepNumber={currentStepIndex + 1}
      totalSteps={steps.length}
    />
  );
}
