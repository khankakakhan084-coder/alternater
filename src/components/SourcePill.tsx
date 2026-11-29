"use client";

import React, { useState, useRef, useEffect } from "react";
import type { SearchHit } from "@/lib/app-research";

function getDomain(url: string, fallback: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return fallback;
  }
}

/** Circular site logo/favicon with single-letter fallback (no domain text shown outside popover). */
function DomainLogo({
  domain,
  sizeClass = "w-4 h-4",
  ring = false,
}: {
  domain: string;
  sizeClass?: string;
  ring?: boolean;
}) {
  const [imgError, setImgError] = useState(false);
  const letter = (domain[0] || "S").toUpperCase();
  const ringClass = ring ? "ring-2 ring-bg" : "";

  if (imgError) {
    return (
      <span
        className={`${sizeClass} ${ringClass} rounded-full bg-bg-light border border-border text-fg text-[10px] font-bold flex items-center justify-center shrink-0`}
      >
        {letter}
      </span>
    );
  }

  return (
    <img
      src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=32`}
      alt={domain}
      onError={() => setImgError(true)}
      className={`${sizeClass} ${ringClass} rounded-full object-cover shrink-0 bg-bg`}
    />
  );
}

/** Logo-only inline source trigger or stacked overlapping source cluster with smart upward/downward detail card. */
export function SourceLogoCluster({
  items,
  inline = false,
}: {
  items: SearchHit[];
  inline?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<{
    vertical: "up" | "down";
    horizontal: "left" | "right";
  }>({ vertical: "up", horizontal: "left" });

  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const containerRef = useRef<HTMLSpanElement>(null);

  if (!items || items.length === 0) return null;

  // Deduplicate unique domains for stacked logos
  const uniqueDomains: string[] = [];
  const seenDomains = new Set<string>();
  for (const item of items) {
    const d = getDomain(item.url, item.source);
    if (!seenDomains.has(d)) {
      seenDomains.add(d);
      uniqueDomains.push(d);
    }
  }

  const visibleDomains = inline ? uniqueDomains.slice(0, 1) : uniqueDomains.slice(0, 6);
  const extraCount = !inline && uniqueDomains.length > 6 ? uniqueDomains.length - 6 : 0;

  const computePlacement = () => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const vertical = spaceBelow < 340 ? "up" : "down";
    const horizontal = rect.left + 320 > window.innerWidth - 12 ? "right" : "left";
    setPlacement({ vertical, horizontal });
  };

  const scheduleClose = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => setOpen(false), 140);
  };

  const openNow = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    computePlacement();
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const verticalClass =
    placement.vertical === "up" ? "bottom-full mb-2" : "top-full mt-2";
  const horizontalClass =
    placement.horizontal === "right" ? "right-0" : "left-0";

  return (
    <span
      ref={containerRef}
      className={`relative inline-block align-middle ${inline ? "ml-1.5" : ""}`}
      onMouseEnter={openNow}
      onMouseLeave={scheduleClose}
    >
      <button
        type="button"
        aria-label="View sources"
        onClick={() => {
          if (!open) {
            computePlacement();
            setOpen(true);
          } else {
            setOpen(false);
          }
        }}
        className={`inline-flex items-center cursor-pointer transition-all align-middle ${
          inline
            ? "p-0.5 rounded-full bg-bg-card border border-border hover:border-fg-muted/70"
            : "rounded-full bg-bg-card border border-border hover:border-fg-muted/70 px-2 py-1"
        }`}
      >
        <span className="inline-flex items-center -space-x-2">
          {visibleDomains.map((domain, idx) => (
            <span
              key={domain}
              style={{ zIndex: visibleDomains.length - idx }}
              className="relative inline-flex"
            >
              <DomainLogo
                domain={domain}
                sizeClass={inline ? "w-4 h-4" : "w-5 h-5"}
                ring={!inline || visibleDomains.length > 1}
              />
            </span>
          ))}
        </span>
        {extraCount > 0 && (
          <span className="ml-1.5 text-[11px] font-medium text-fg-muted pr-0.5">
            +{extraCount}
          </span>
        )}
      </button>

      {open && (
        <div
          onMouseEnter={openNow}
          onMouseLeave={scheduleClose}
          className={`absolute ${verticalClass} ${horizontalClass} w-72 sm:w-80 max-w-[85vw] rounded-2xl bg-bg-card border border-border shadow-2xl p-3.5 z-50 text-left animate-fade-in`}
        >
          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
            {items.map((item, idx) => {
              const itemDomain = getDomain(item.url, item.source);
              return (
                <div
                  key={`${item.url}-${idx}`}
                  className={idx > 0 ? "pt-3 border-t border-border" : ""}
                >
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block group"
                  >
                    <div className="flex items-center gap-2 text-xs text-fg-muted mb-1">
                      <DomainLogo domain={itemDomain} sizeClass="w-3.5 h-3.5" />
                      <span className="truncate">{itemDomain}</span>
                    </div>
                    <p className="text-sm font-semibold text-fg group-hover:underline leading-snug">
                      {item.title}
                    </p>
                    {item.snippet && (
                      <p className="text-xs text-fg-muted mt-1 line-clamp-2 leading-relaxed">
                        {item.snippet}
                      </p>
                    )}
                  </a>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </span>
  );
}