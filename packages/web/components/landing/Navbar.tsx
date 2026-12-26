"use client";

import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <nav
      className={cn(
        "fixed left-0 right-0 z-[100] transition-all duration-300 ease-out flex justify-center",
        scrolled ? "top-4 sm:top-6" : "top-0",
      )}
    >
      <div
        className={cn(
          "grid grid-cols-[1fr_auto_auto] gap-3 sm:grid-cols-[1fr_auto_1fr] sm:gap-0 items-center transition-all duration-300 ease-out",
          scrolled
            ? "w-[90%] sm:w-[500px] rounded-full bg-white/[0.01] border border-white/10 shadow-xl backdrop-blur-lg px-4 py-2"
            : "w-full max-w-6xl px-4 sm:px-6 py-4 border-b border-transparent bg-transparent",
        )}
      >
        <div
          className={cn(
            "flex items-center gap-2 group cursor-default select-none",
            scrolled && "ml-2",
          )}
        >
          <div className="relative flex flex-col">
            <span
              className={cn(
                "font-medium tracking-tight transition-all duration-300",
                scrolled ? "text-sm text-text-secondary" : "text-lg text-text-primary",
              )}
            >
              Samvaad
            </span>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <a
            href="#features"
            className={cn(
              "text-sm font-medium transition-colors hover:text-white hidden sm:block",
              scrolled ? "text-text-secondary" : "text-text-secondary",
            )}
          >
            Features
          </a>

          <a
            href="https://git.new/samvaad"
            target="_blank"
            className={cn(
              "text-sm font-medium transition-colors hover:text-white",
              scrolled ? "text-text-secondary" : "text-text-secondary",
            )}
          >
            Github
          </a>
        </div>

        <div className="flex items-center justify-end">
          <Link
            to="/login"
            className={cn(
              "inline-flex items-center justify-center rounded-full transition-all duration-300 font-medium",
              scrolled
                ? "h-10 sm:h-8 px-2 sm:px-4 text-xs bg-white/10 hover:bg-white/15 border-transparent text-white"
                : "h-10 sm:h-9 px-2 sm:px-4 py-2 text-sm bg-white/5 hover:bg-white/10 border border-white/10 text-text-primary",
            )}
          >
            Launch App
          </Link>
        </div>
      </div>
    </nav>
  );
}
