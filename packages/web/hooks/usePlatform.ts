import { useSyncExternalStore } from "react";

export function isMobileViewport(width = window.innerWidth) {
  return width < 768;
}

function subscribeToResize(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

export function usePlatform() {
  const width = useSyncExternalStore(
    subscribeToResize,
    () => window.innerWidth,
    () => Infinity,
  );
  const isMac =
    typeof window !== "undefined" &&
    (/Mac|iPod|iPhone|iPad/.test(navigator.platform) || /Mac/.test(navigator.userAgent));
  return {
    isMac,
    modifier: isMac ? "Option" : "Alt",
    isMobile: isMobileViewport(width),
    overlaySources: width < 1280,
  };
}
