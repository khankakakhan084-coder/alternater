"use client";

import React from "react";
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

/** Render inline markdown: bold (**text**), inline code (`code`), and white underlined links. */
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

export function MarkdownRenderer({
  content,
  sources = [],
}: {
  content: string;
  sources?: SearchHit[];
}) {
  const lines = content.split(/\r?\n/);

  return (
    <div className="bot-message space-y-2 text-[0.95rem] leading-relaxed text-fg">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={i} className="h-1" />;
        }

        if (trimmed === "---" || trimmed === "***") {
          return <hr key={i} className="border-border my-2.5" />;
        }

        if (trimmed.startsWith("### ")) {
          return (
            <h3
              key={i}
              className="text-[1.05rem] font-bold text-accent pt-2.5 pb-1 border-b border-border/60"
            >
              {renderInline(trimmed.slice(4))}
            </h3>
          );
        }

        if (trimmed.startsWith("## ")) {
          return (
            <h2 key={i} className="text-lg font-bold text-accent pt-2.5 pb-1">
              {renderInline(trimmed.slice(3))}
            </h2>
          );
        }

        if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
          const itemBody = trimmed.slice(2);
          const matched = findMatchingSourcesForLine(itemBody, sources);
          return (
            <div key={i} className="flex items-start gap-2 pl-1 pt-1">
              <span className="text-fg-muted mt-1 text-xs">•</span>
              <div className="flex-1">
                {renderInline(itemBody)}
                {matched && <SourceLogoCluster items={matched} inline />}
              </div>
            </div>
          );
        }

        const matchedInline = findMatchingSourcesForLine(trimmed, sources);
        return (
          <p key={i} className={line.startsWith("  ") ? "pl-4 text-fg/90" : ""}>
            {renderInline(trimmed)}
            {matchedInline && <SourceLogoCluster items={matchedInline} inline />}
          </p>
        );
      })}
    </div>
  );
}