"use client";

import React, { useState } from "react";
import type { SearchHit } from "@/lib/app-research";
import { SourceLogoCluster } from "@/components/SourcePill";

function getHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function findMatchingSourcesForLine(
  line: string,
  sources: SearchHit[]
): SearchHit[] | null {
  const urlMatches = [...line.matchAll(/https?:\/\/[^\s)<>]+/g)].map((m) => m[0]);
  if (urlMatches.length === 0) return null;

  for (const rawUrl of urlMatches) {
    const host = getHost(rawUrl);
    if (!host) continue;
    const matched = (sources ?? []).filter(
      (s) => s.url === rawUrl || getHost(s.url) === host
    );
    if (matched.length > 0) {
      return matched;
    }
    return [
      {
        title: host,
        url: rawUrl,
        snippet: "Direct app / portal link",
        source: host,
      },
    ];
  }
  return null;
}

/** Render inline markdown: bold, code, links. */
function renderInline(text: string): React.ReactNode[] {
  const tokenRegex =
    /(\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`|(https?:\/\/[^\s<>()]+))/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;

  for (const match of text.matchAll(tokenRegex)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      nodes.push(text.slice(lastIndex, idx));
    }

    if (match[2] && match[3]) {
      nodes.push(
        <a
          key={key++}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-fg underline underline-offset-4 decoration-fg-muted hover:text-accent hover:decoration-accent font-semibold transition-colors break-words"
        >
          {match[2]}
        </a>
      );
    } else if (match[4]) {
      nodes.push(
        <strong key={key++} className="text-accent font-semibold">
          {renderInline(match[4])}
        </strong>
      );
    } else if (match[5]) {
      nodes.push(
        <code
          key={key++}
          className="px-1.5 py-0.5 rounded bg-bg-light border border-border text-fg text-[0.85em] font-mono"
        >
          {match[5]}
        </code>
      );
    } else if (match[6]) {
      const cleanUrl = match[6].replace(/[.,;!?]+$/, "");
      const trailing = match[6].slice(cleanUrl.length);
      nodes.push(
        <a
          key={key++}
          href={cleanUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-fg underline underline-offset-4 decoration-fg-muted hover:text-accent hover:decoration-accent font-medium break-all transition-colors"
        >
          {cleanUrl}
        </a>
      );
      if (trailing) nodes.push(trailing);
    }

    lastIndex = idx + match[0].length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

/* ── App card data parsed from AI markdown ── */

interface ParsedApp {
  name: string;
  url: string;
  badge: string;    // FREE, OPEN SOURCE, UNLOCKED, FREEMIUM etc.
  platform: string; // Android, iOS, Web, Windows etc.
  description: string;
  domain: string;
}

/**
 * Try to parse a bullet line like:
 *   - **[App Name](https://url)** — FREE · Android
 * Returns parsed app or null.
 */
function parseAppLine(line: string): Omit<ParsedApp, "description"> | null {
  // Pattern: **[Name](url)** — BADGE · Platform
  const pattern =
    /\*\*\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)\*\*\s*(?:\u2014|--|\u2013|-)\s*([A-Z][A-Z /()]+?)(?:\s*(?:\u00b7|\u2022|,|\/)\s*(.+))?$/;
  const match = line.match(pattern);
  if (!match) return null;

  const name = match[1].trim();
  const url = match[2].trim();
  const badge = match[3].trim();
  const platform = (match[4] || "").trim();
  const domain = getHost(url);

  return { name, url, badge, platform, domain };
}

/* ── Hashed color for fallback icon backgrounds ── */
const ICON_BG_COLORS = [
  "#4285F4", "#EA4335", "#34A853", "#FBBC05",
  "#8E24AA", "#00897B", "#F4511E", "#6D4C41",
  "#1E88E5", "#D81B60", "#039BE5", "#00ACC1",
  "#7CB342", "#C0CA33", "#FB8C00", "#5E35B1",
];

function hashColor(name: string): string {
  const idx = name.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % ICON_BG_COLORS.length;
  return ICON_BG_COLORS[idx];
}

/** Domains whose favicons are generic hosting logos, not the actual app icon. */
const GENERIC_FAVICON_HOSTS = new Set([
  "github.com", "gitlab.com", "f-droid.org", "apt.izzysoft.de",
  "apps.apple.com", "play.google.com", "apkpure.com", "apkmirror.com",
  "uptodown.com", "sourceforge.net", "codeberg.org",
]);

/** Build a chain of icon URLs to try in order. */
function iconSrcChain(domain: string): string[] {
  const srcs: string[] = [];

  // If the domain is a generic host, skip its favicon entirely
  const isGeneric = GENERIC_FAVICON_HOSTS.has(domain) ||
    [...GENERIC_FAVICON_HOSTS].some((h) => domain.endsWith(`.${h}`));

  if (!isGeneric) {
    // 1. Clearbit Logo API — high-res company logos
    srcs.push(`https://logo.clearbit.com/${encodeURIComponent(domain)}`);
    // 2. Google favicon 128px
    srcs.push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`);
  }

  // Always have the DuckDuckGo icon as a last resort (sometimes better than Google for smaller sites)
  if (!isGeneric) {
    srcs.push(`https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`);
  }

  return srcs;
}

/** Large app icon — Play Store style square with rounded corners. */
function AppIcon({
  domain,
  name,
  size = 64,
}: {
  domain: string;
  name: string;
  size?: number;
}) {
  const srcs = iconSrcChain(domain);
  const [srcIdx, setSrcIdx] = useState(0);
  const letter = (name[0] || "A").toUpperCase();
  const bgColor = hashColor(name);

  // If all sources exhausted, show letter fallback
  if (srcIdx >= srcs.length || srcs.length === 0) {
    return (
      <span
        className="rounded-[22%] text-white font-bold flex items-center justify-center shrink-0 shadow-lg"
        style={{
          width: size,
          height: size,
          backgroundColor: bgColor,
          fontSize: size * 0.4,
        }}
      >
        {letter}
      </span>
    );
  }

  return (
    <img
      src={srcs[srcIdx]}
      alt={name}
      onError={() => setSrcIdx((prev) => prev + 1)}
      className="rounded-[22%] object-cover shrink-0 shadow-lg"
      style={{
        width: size,
        height: size,
        backgroundColor: "var(--bg-card)",
      }}
    />
  );
}

/* Badge is now rendered as plain white text — no pill, no background. */

/** Single Play Store style app tile — large square icon on top, name + badge below. */
function AppTile({ app }: { app: ParsedApp }) {
  return (
    <a
      href={app.url}
      target="_blank"
      rel="noopener noreferrer"
      className="group flex flex-col items-center text-center cursor-pointer transition-transform hover:scale-105"
      style={{ width: 90 }}
    >
      {/* Large square icon */}
      <AppIcon domain={app.domain} name={app.name} size={64} />

      {/* App name */}
      <p
        className="text-[11px] font-medium text-fg mt-1.5 leading-tight group-hover:text-accent transition-colors"
        style={{
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
          wordBreak: "break-word",
          maxWidth: 88,
        }}
      >
        {app.name}
      </p>

      {/* Badge — simple white text, no pill */}
      <span className="text-[9px] text-fg/70 font-medium mt-0.5">
        {app.badge}
      </span>

      {/* Platform */}
      {app.platform && (
        <span className="text-[9px] text-fg-muted mt-0.5">{app.platform}</span>
      )}
    </a>
  );
}

/**
 * Parse lines into blocks: app-card groups and plain markdown segments.
 * Consecutive bullet lines that match app pattern become a card group.
 */
type Block =
  | { type: "apps"; apps: ParsedApp[] }
  | { type: "markdown"; lines: string[] };

function parseBlocks(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    // Check if this is a bullet that matches the app pattern
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      const bodyLine = trimmed.slice(2);
      const parsed = parseAppLine(bodyLine);

      if (parsed) {
        // Start collecting an app group
        const apps: ParsedApp[] = [];
        while (i < lines.length) {
          const t = lines[i].trim();
          if (t.startsWith("- ") || t.startsWith("* ")) {
            const body = t.slice(2);
            const p = parseAppLine(body);
            if (p) {
              // Look ahead for description (indented next line)
              let desc = "";
              if (i + 1 < lines.length) {
                const nextLine = lines[i + 1];
                // Description is typically indented or just the next non-bullet line
                const nextTrimmed = nextLine.trim();
                if (
                  nextTrimmed &&
                  !nextTrimmed.startsWith("- ") &&
                  !nextTrimmed.startsWith("* ") &&
                  !nextTrimmed.startsWith("#") &&
                  !nextTrimmed.startsWith("---") &&
                  !parseAppLine(nextTrimmed)
                ) {
                  desc = nextTrimmed;
                  i++; // consume description line
                }
              }
              apps.push({ ...p, description: desc });
              i++;
              continue;
            }
          }
          break;
        }
        if (apps.length > 0) {
          blocks.push({ type: "apps", apps });
          continue;
        }
      }
    }

    // Regular markdown line
    const lastBlock = blocks[blocks.length - 1];
    if (lastBlock && lastBlock.type === "markdown") {
      lastBlock.lines.push(lines[i]);
    } else {
      blocks.push({ type: "markdown", lines: [lines[i]] });
    }
    i++;
  }

  return blocks;
}

export function MarkdownRenderer({
  content,
  sources = [],
}: {
  content: string;
  sources?: SearchHit[];
}) {
  const lines = content.split(/\r?\n/);
  const blocks = parseBlocks(lines);

  return (
    <div className="bot-message space-y-3 text-[0.95rem] leading-relaxed text-fg">
      {blocks.map((block, bi) => {
        if (block.type === "apps") {
          return (
            <div
              key={bi}
              className="animate-fade-in"
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, 90px)",
                gap: "16px 12px",
                justifyContent: "start",
                padding: "8px 0",
              }}
            >
              {block.apps.map((app, ai) => (
                <AppTile key={`${app.url}-${ai}`} app={app} />
              ))}
            </div>
          );
        }

        // Regular markdown lines
        return block.lines.map((line, li) => {
          const trimmed = line.trim();
          const lineKey = `${bi}-${li}`;

          if (!trimmed) {
            return <div key={lineKey} className="h-1" />;
          }

          if (trimmed === "---" || trimmed === "***") {
            return <hr key={lineKey} className="border-border my-2.5" />;
          }

          if (trimmed.startsWith("### ")) {
            return (
              <h3
                key={lineKey}
                className="text-[1.05rem] font-bold text-accent pt-2.5 pb-1 border-b border-border/60"
              >
                {renderInline(trimmed.slice(4))}
              </h3>
            );
          }

          if (trimmed.startsWith("## ")) {
            return (
              <h2 key={lineKey} className="text-lg font-bold text-accent pt-2.5 pb-1">
                {renderInline(trimmed.slice(3))}
              </h2>
            );
          }

          if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
            const itemBody = trimmed.slice(2);
            const matched = findMatchingSourcesForLine(itemBody, sources);
            return (
              <div key={lineKey} className="flex items-start gap-2 pl-1 pt-1">
                <span className="text-fg-muted mt-1 text-xs">&bull;</span>
                <div className="flex-1">
                  {renderInline(itemBody)}
                  {matched && <SourceLogoCluster items={matched} inline />}
                </div>
              </div>
            );
          }

          const matchedInline = findMatchingSourcesForLine(trimmed, sources);
          return (
            <p key={lineKey} className={line.startsWith("  ") ? "pl-4 text-fg/90" : ""}>
              {renderInline(trimmed)}
              {matchedInline && <SourceLogoCluster items={matchedInline} inline />}
            </p>
          );
        });
      })}
    </div>
  );
}
