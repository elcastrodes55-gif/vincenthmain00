"use client";

import { HelpCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface InfoTooltipProps {
  term: string;
  explanation: string;
  align?: "left" | "right" | "center";
}

/**
 * Beginner-friendly tap/hover `?` tooltip explaining trading terminology
 * in simple, calm Bahasa Indonesia.
 */
export default function InfoTooltip({
  term,
  explanation,
  align = "center",
}: InfoTooltipProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const posClass =
    align === "left"
      ? "left-0"
      : align === "right"
        ? "right-0"
        : "left-1/2 -translate-x-1/2";

  return (
    <span
      ref={ref}
      className="relative inline-flex items-center align-middle"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label={`Penjelasan ${term}`}
        className="ml-1 inline-flex h-4 w-4 items-center justify-center rounded-full text-[#64748B] transition-colors hover:text-[#D4A853] focus:outline-none"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {open && (
        <span
          role="tooltip"
          className={`absolute bottom-full z-50 mb-2 w-60 rounded-xl border border-white/12 bg-[#121722]/95 p-3 text-left font-sans text-[11px] font-normal leading-relaxed text-[#CBD5E1] shadow-2xl backdrop-blur-xl ${posClass}`}
        >
          <span className="mb-1 block font-semibold text-[#F5D08A]">{term}</span>
          <span>{explanation}</span>
        </span>
      )}
    </span>
  );
}
