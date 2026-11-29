"use client";

import { useChat } from "@ai-sdk/react";
import { type UIMessage } from "ai";
import { useRef, useEffect, useState, useCallback } from "react";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { SourceLogoCluster } from "@/components/SourcePill";
import type { Platform, SearchHit, SpecificPlatform } from "@/lib/app-research";

type ResultTab = "alternatives" | "free_version";
type ThinkingLevel = "low" | "medium" | "high";

interface ProgressStep {
  id: string;
  label: string;
  status: "done" | "active";
}

interface ProgressData {
  steps?: ProgressStep[];
  done?: boolean;
  sources?: SearchHit[];
}

interface StoppedMeta {
  query: string;
  platform: Platform;
  thinkingLevel: ThinkingLevel;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const PLATFORM_OPTIONS: Array<{
  id: Platform;
  label: string;
  placeholder: string;
}> = [
  {
    id: "mobile",
    label: "Mobile",
    placeholder: "Search mobile apps or describe what you need...",
  },
  {
    id: "web",
    label: "Web",
    placeholder: "Search web apps or describe what you need...",
  },
  {
    id: "desktop",
    label: "Desktop",
    placeholder: "Search desktop software or describe what you need...",
  },
  {
    id: "any",
    label: "All",
    placeholder: "Search any app or describe what you need...",
  },
];

const SPECIFIC_PLATFORMS: Array<{ id: SpecificPlatform; label: string }> = [
  { id: "mobile", label: "Mobile" },
  { id: "web", label: "Web" },
  { id: "desktop", label: "Desktop" },
];

const THINKING_OPTIONS: Array<{
  id: ThinkingLevel;
  label: string;
  hint: string;
}> = [
  { id: "low", label: "Low", hint: "Fast (~3-4s)" },
  { id: "medium", label: "Mid", hint: "Balanced (~7s)" },
  { id: "high", label: "High", hint: "Deepest (~15-20s)" },
];

const SUGGESTIONS_BY_PLATFORM: Record<Platform, string[]> = {
  mobile: [
    "YouTube",
    "Netflix",
    "Spotify",
    "CapCut",
    "Hindi Dub Streaming",
    "Truecaller",
    "PicsArt",
  ],
  web: [
    "Canva Pro",
    "Photoshop",
    "ChatGPT Plus",
    "Remove.bg",
    "Grammarly",
    "Notion",
    "Figma",
  ],
  desktop: [
    "Photoshop",
    "Premiere Pro",
    "Microsoft Office",
    "IDM",
    "FL Studio",
    "WinRAR",
    "After Effects",
  ],
  any: [
    "Photoshop",
    "Spotify",
    "Free Unlimited BG Remover",
    "Netflix",
    "Canva Pro",
    "YouTube",
  ],
};

function BrandLogo({ className = "w-12 h-12" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      className={className}
      aria-label="Alternater"
    >
      <path
        d="M32 10L12 54h9.5l4.1-9.6h12.8l4.1 9.6H52L32 10zm-3.2 26.8L32 28.4l3.2 8.4h-6.4z"
        fill="currentColor"
      />
    </svg>
  );
}

function PlatformIcon({
  platform,
  className = "w-3.5 h-3.5",
}: {
  platform: Platform;
  className?: string;
}) {
  if (platform === "mobile") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
        <rect x="6" y="2" width="12" height="20" rx="2.5" />
        <path d="M11 18h2" strokeLinecap="round" />
      </svg>
    );
  }
  if (platform === "web") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
        <circle cx="12" cy="12" r="9" />
        <path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
      </svg>
    );
  }
  if (platform === "desktop") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
        <rect x="3" y="4" width="18" height="12" rx="2" />
        <path d="M8 20h8M12 16v4" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <rect x="3" y="3" width="8" height="8" rx="1.5" />
      <rect x="13" y="3" width="8" height="8" rx="1.5" />
      <rect x="3" y="13" width="8" height="8" rx="1.5" />
      <rect x="13" y="13" width="8" height="8" rx="1.5" />
    </svg>
  );
}

function SendArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" className="w-3.5 h-3.5">
      <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StopIcon() {
  return (
    <span className="w-3 h-3 rounded-[3px] bg-red inline-block" />
  );
}

function MicIcon({ listening }: { listening: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={`w-4 h-4 ${listening ? "text-red animate-pulse" : ""}`}
    >
      <rect x="9" y="2" width="6" height="11" rx="3" />
      <path d="M5 10a7 7 0 0 0 14 0M12 17v5M8 22h8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PlatformToggle({
  platform,
  onChange,
  disabled,
}: {
  platform: Platform;
  onChange: (next: Platform) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="tablist"
      aria-label="Target platform"
      className="inline-flex flex-wrap items-center gap-1"
    >
      {PLATFORM_OPTIONS.map((opt) => {
        const active = platform === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={disabled}
            onClick={() => onChange(opt.id)}
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all cursor-pointer disabled:cursor-not-allowed ${
              active
                ? "bg-accent text-bg shadow-sm"
                : "text-fg-muted hover:text-fg hover:bg-bg-card/70"
            }`}
          >
            <PlatformIcon platform={opt.id} className="w-3 h-3 shrink-0" />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function ThinkingToggle({
  level,
  onChange,
  disabled,
}: {
  level: ThinkingLevel;
  onChange: (next: ThinkingLevel) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="tablist"
      aria-label="Reasoning level"
      className="inline-flex items-center gap-0.5 rounded-full bg-bg border border-border p-0.5"
    >
      {THINKING_OPTIONS.map((opt) => {
        const active = level === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={disabled}
            title={opt.hint}
            onClick={() => onChange(opt.id)}
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-all cursor-pointer disabled:cursor-not-allowed ${
              active
                ? "bg-accent text-bg shadow-sm"
                : "text-fg-muted hover:text-fg"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function PromptBox({
  inputRef,
  value,
  onChange,
  placeholder,
  platform,
  onPlatformChange,
  thinkingLevel,
  onThinkingChange,
  isStreaming,
  isListening,
  onToggleMic,
  onStop,
  onSubmit,
  floating,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (val: string) => void;
  placeholder: string;
  platform: Platform;
  onPlatformChange: (p: Platform) => void;
  thinkingLevel: ThinkingLevel;
  onThinkingChange: (t: ThinkingLevel) => void;
  isStreaming: boolean;
  isListening: boolean;
  onToggleMic: () => void;
  onStop: () => void;
  onSubmit: (e: React.FormEvent) => void;
  floating?: boolean;
}) {
  return (
    <form onSubmit={onSubmit} className="w-full">
      <div
        className={`rounded-2xl border border-border bg-bg-light/95 transition-colors focus-within:border-fg-muted/60 ${
          floating ? "backdrop-blur-md shadow-xl" : "shadow-lg"
        }`}
      >
        {/* Top bar: left-aligned platform toggle + right-aligned Low/Mid/High reasoning toggle */}
        <div className="px-3 pt-2 pb-1.5 border-b border-border/70 flex flex-wrap items-center justify-between gap-2">
          <PlatformToggle
            platform={platform}
            onChange={onPlatformChange}
            disabled={isStreaming}
          />
          <ThinkingToggle
            level={thinkingLevel}
            onChange={onThinkingChange}
            disabled={isStreaming}
          />
        </div>

        {/* Input row */}
        <div className="px-3.5 py-2.5 flex items-center gap-2">
          <input
            ref={inputRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className="flex-1 min-w-0 py-1 bg-transparent text-fg text-sm sm:text-base focus:outline-none placeholder:text-fg-muted"
          />

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleMic}
              aria-label={isListening ? "Stop voice input" : "Start voice input"}
              title="Voice input"
              className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                isListening
                  ? "text-red bg-red/10"
                  : "text-fg-muted hover:text-fg"
              }`}
            >
              <MicIcon listening={isListening} />
            </button>

            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop generation"
                title="Stop"
                className="w-7 h-7 rounded-full bg-fg-muted/20 hover:bg-fg-muted/30 flex items-center justify-center transition-colors cursor-pointer"
              >
                <StopIcon />
              </button>
            ) : (
              <button
                type="submit"
                aria-label="Send search"
                disabled={!value.trim()}
                className="w-7 h-7 rounded-full bg-accent text-bg flex items-center justify-center hover:opacity-90 disabled:opacity-35 disabled:cursor-not-allowed transition-opacity cursor-pointer"
              >
                <SendArrowIcon />
              </button>
            )}
          </div>
        </div>
      </div>
    </form>
  );
}

function GeminiThinkingBlock({
  steps,
  isDone,
  hasText,
  isStreamingMessage,
  isStopped,
  onContinue,
}: {
  steps: ProgressStep[];
  isDone: boolean;
  hasText: boolean;
  isStreamingMessage: boolean;
  isStopped?: boolean;
  onContinue?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  if (isStopped) {
    return (
      <div className="mb-3 flex items-center gap-4 text-xs sm:text-sm text-fg-muted animate-fade-in">
        <span className="inline-flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-fg-muted inline-block" />
          <span>Stopped by user</span>
        </span>
        {onContinue && (
          <button
            type="button"
            onClick={onContinue}
            className="inline-flex items-center gap-1.5 text-fg-muted hover:text-fg transition-colors cursor-pointer font-medium"
          >
            <svg viewBox="0 0 16 16" fill="currentColor" className="w-3 h-3">
              <path d="M4 3.2v9.6L12.5 8 4 3.2z" />
            </svg>
            <span>Continue</span>
          </button>
        )}
      </div>
    );
  }

  const activeStep =
    steps.find((s) => s.status === "active") ?? steps[steps.length - 1];
  const isInProgress = isStreamingMessage && (!isDone || !hasText);

  return (
    <div className="mb-3 animate-fade-in">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="inline-flex items-center gap-2 text-xs sm:text-sm text-fg-muted hover:text-fg transition-colors cursor-pointer py-1"
      >
        <span
          className={`inline-flex items-center justify-center w-4 h-4 ${
            isInProgress ? "animate-spin-slow text-accent" : "text-fg-muted"
          }`}
        >
          <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
            <path d="M12 2L14.4 9.6L22 12L14.4 14.4L12 22L9.6 14.4L2 12L9.6 9.6L12 2Z" />
          </svg>
        </span>
        <span className={isInProgress ? "shine-wave font-medium" : "font-medium text-fg-muted"}>
          {isInProgress
            ? activeStep?.label ?? "Thinking..."
            : `Researched across ${steps.length} stages`}
        </span>
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          className={`w-3.5 h-3.5 transition-transform duration-200 text-fg-muted ${
            expanded ? "rotate-180" : ""
          }`}
        >
          <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {expanded && steps.length > 0 && (
        <div className="mt-1.5 ml-2 pl-4 border-l border-border space-y-1.5 py-1">
          {steps.map((step) => (
            <div key={step.id} className="flex items-center gap-2 text-xs text-fg-muted">
              {step.status === "done" || !isStreamingMessage ? (
                <span className="text-fg-muted text-[11px] font-bold">✓</span>
              ) : (
                <span className="w-2 h-2 rounded-full bg-accent animate-pulse shrink-0" />
              )}
              <span className={step.status === "active" && isStreamingMessage ? "text-fg" : ""}>
                {step.label}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BottomSourcesBar({ sources }: { sources: SearchHit[] }) {
  if (!sources || sources.length === 0) return null;

  return (
    <div className="mt-4 pt-2 flex items-center animate-fade-in">
      <SourceLogoCluster items={sources} />
    </div>
  );
}

function splitPlatformSections(rawText: string): Record<SpecificPlatform, string> | null {
  const markers: Array<{ id: SpecificPlatform; tag: string }> = [
    { id: "mobile", tag: "[[PLATFORM:MOBILE]]" },
    { id: "web", tag: "[[PLATFORM:WEB]]" },
    { id: "desktop", tag: "[[PLATFORM:DESKTOP]]" },
  ];

  const found = markers
    .map((m) => ({ ...m, index: rawText.indexOf(m.tag) }))
    .filter((m) => m.index !== -1)
    .sort((a, b) => a.index - b.index);

  if (found.length === 0) return null;

  const sections: Record<SpecificPlatform, string> = {
    mobile: "",
    web: "",
    desktop: "",
  };

  for (let i = 0; i < found.length; i++) {
    const start = found[i].index + found[i].tag.length;
    const end = i + 1 < found.length ? found[i + 1].index : rawText.length;
    sections[found[i].id] = rawText.slice(start, end).trim();
  }

  return sections;
}

function splitAppTabs(text: string): {
  isTabbed: boolean;
  alternatives: string;
  freeVersion: string;
  hasFreeMarker: boolean;
  plain: string;
} {
  const altMarker = "[[TAB:ALTERNATIVES]]";
  const freeMarker = "[[TAB:FREE_VERSION]]";
  const recMarker = "[[MODE:RECOMMENDATIONS]]";

  const hasAlt = text.includes(altMarker);
  const hasFree = text.includes(freeMarker);

  if (!hasAlt && !hasFree) {
    const clean = text
      .replace(recMarker, "")
      .replace(/^\[\[[A-Z_:]*\]?\]?/, "")
      .trim();
    return {
      isTabbed: false,
      alternatives: "",
      freeVersion: "",
      hasFreeMarker: false,
      plain: clean,
    };
  }

  const altIdx = text.indexOf(altMarker);
  const freeIdx = text.indexOf(freeMarker);
  let alternatives = "";
  let freeVersion = "";

  if (altIdx !== -1 && freeIdx !== -1) {
    if (altIdx < freeIdx) {
      alternatives = text.slice(altIdx + altMarker.length, freeIdx).trim();
      freeVersion = text.slice(freeIdx + freeMarker.length).trim();
    } else {
      freeVersion = text.slice(freeIdx + freeMarker.length, altIdx).trim();
      alternatives = text.slice(altIdx + altMarker.length).trim();
    }
  } else if (altIdx !== -1) {
    alternatives = text.slice(altIdx + altMarker.length).trim();
  } else if (freeIdx !== -1) {
    freeVersion = text.slice(freeIdx + freeMarker.length).trim();
  }

  return {
    isTabbed: true,
    alternatives,
    freeVersion,
    hasFreeMarker: hasFree,
    plain: "",
  };
}

function AssistantResponse({
  rawText,
  progressData,
  isStreamingMessage,
  isStopped,
  onContinue,
}: {
  rawText: string;
  progressData: ProgressData | null;
  isStreamingMessage: boolean;
  isStopped: boolean;
  onContinue?: () => void;
}) {
  const [selectedPlatform, setSelectedPlatform] = useState<SpecificPlatform>("mobile");
  const [activeTab, setActiveTab] = useState<ResultTab>("alternatives");

  const sources = progressData?.sources ?? [];
  const platformSections = splitPlatformSections(rawText);
  const activeBodyText = platformSections
    ? platformSections[selectedPlatform]
    : rawText;
  const parsed = splitAppTabs(activeBodyText);

  return (
    <div className="py-1 animate-fade-in">
      {(isStopped || (progressData?.steps && progressData.steps.length > 0)) && (
        <GeminiThinkingBlock
          steps={progressData?.steps ?? []}
          isDone={Boolean(progressData?.done)}
          hasText={rawText.trim().length > 0}
          isStreamingMessage={isStreamingMessage}
          isStopped={isStopped}
          onContinue={onContinue}
        />
      )}

      {/* Platform toggle above content when user searched with All */}
      {platformSections && (
        <div className="mb-2.5">
          <div
            role="tablist"
            aria-label="Filter results by platform"
            className="inline-flex items-center gap-1 rounded-full bg-bg-light border border-border p-1"
          >
            {SPECIFIC_PLATFORMS.map((p) => {
              const active = selectedPlatform === p.id;
              const hasContent = platformSections[p.id].length > 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedPlatform(p.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-all cursor-pointer ${
                    active
                      ? "bg-accent text-bg shadow-sm"
                      : "text-fg-muted hover:text-fg"
                  }`}
                >
                  <PlatformIcon platform={p.id} className="w-3.5 h-3.5" />
                  <span>{p.label}</span>
                  {!hasContent && isStreamingMessage && !isStopped && (
                    <span className="w-1.5 h-1.5 rounded-full bg-fg-muted animate-pulse" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Alternatives | Free Version toggle */}
      {parsed.isTabbed && (
        <div className="mb-4">
          <div
            role="tablist"
            aria-label="Result categories"
            className="inline-flex items-center gap-1 rounded-full bg-bg-light border border-border p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "alternatives"}
              onClick={() => setActiveTab("alternatives")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                activeTab === "alternatives"
                  ? "bg-accent text-bg shadow-sm"
                  : "text-fg-muted hover:text-fg"
              }`}
            >
              <span>Alternatives</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "free_version"}
              onClick={() => setActiveTab("free_version")}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                activeTab === "free_version"
                  ? "bg-accent text-bg shadow-sm"
                  : "text-fg-muted hover:text-fg"
              }`}
            >
              <span>Free Version</span>
              {!parsed.hasFreeMarker && isStreamingMessage && !isStopped && (
                <span className="w-1.5 h-1.5 rounded-full bg-fg-muted animate-pulse" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* Main Markdown Output */}
      {platformSections && !activeBodyText ? (
        !isStopped && (
          <p className="text-sm text-fg-muted shine-wave">
            {isStreamingMessage
              ? `Loading ${selectedPlatform} results...`
              : `No ${selectedPlatform} items found in this response.`}
          </p>
        )
      ) : parsed.isTabbed ? (
        activeTab === "alternatives" ? (
          parsed.alternatives ? (
            <MarkdownRenderer content={parsed.alternatives} sources={sources} />
          ) : (
            !isStopped && (
              <p className="text-sm text-fg-muted shine-wave">
                Loading alternatives...
              </p>
            )
          )
        ) : parsed.freeVersion ? (
          <MarkdownRenderer content={parsed.freeVersion} sources={sources} />
        ) : (
          !isStopped && (
            <p className="text-sm text-fg-muted shine-wave">
              {isStreamingMessage
                ? "Preparing free version links..."
                : "No direct free version listings returned."}
            </p>
          )
        )
      ) : (
        parsed.plain && <MarkdownRenderer content={parsed.plain} sources={sources} />
      )}

      {progressData?.done && !isStopped && sources.length > 0 && (
        <BottomSourcesBar sources={sources} />
      )}
    </div>
  );
}

function getMessageText(message: UIMessage): string {
  if (!message.parts) return "";
  return message.parts
    .filter((part): part is Extract<typeof part, { type: "text" }> => part.type === "text")
    .map((part) => part.text)
    .join("");
}

function getProgressData(message: UIMessage): ProgressData | null {
  if (!message.parts) return null;
  for (const part of message.parts) {
    if (part.type === "data-progress" && "data" in part && part.data) {
      return part.data as ProgressData;
    }
  }
  return null;
}

function getMessagePlatform(message: UIMessage): Platform | null {
  const meta = message.metadata as Record<string, unknown> | undefined;
  const p = meta?.platform;
  if (p === "mobile" || p === "web" || p === "desktop" || p === "any") return p;
  return null;
}

function getMessageThinking(message: UIMessage): ThinkingLevel | null {
  const meta = message.metadata as Record<string, unknown> | undefined;
  const t = meta?.thinkingLevel;
  if (t === "low" || t === "medium" || t === "high") return t;
  return null;
}

function getPlatformDisplayLabel(p: Platform): string {
  return p === "any" ? "All" : p;
}

export default function Home() {
  const chat = useChat();
  const {
    messages,
    setMessages,
    sendMessage,
    stop,
    status,
    error,
    regenerate,
    clearError,
  } = chat;

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastUserMsgRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  const [hasSearched, setHasSearched] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [platform, setPlatform] = useState<Platform>("mobile");
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel>("medium");
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [stoppedMap, setStoppedMap] = useState<Record<string, StoppedMeta>>({});

  const isStreaming = status === "streaming" || status === "submitted";
  const currentOption =
    PLATFORM_OPTIONS.find((o) => o.id === platform) ?? PLATFORM_OPTIONS[0];

  const userMessagesCount = messages.filter((m) => m.role === "user").length;

  useEffect(() => {
    if (userMessagesCount > 0 && lastUserMsgRef.current) {
      lastUserMsgRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [userMessagesCount]);

  useEffect(() => {
    inputRef.current?.focus();
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const updateScrollArrowVisibility = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollDown(distanceFromBottom > 80);
  }, []);

  useEffect(() => {
    updateScrollArrowVisibility();
  }, [messages, updateScrollArrowVisibility]);

  const scrollToBottom = () => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  };

  const toggleMic = () => {
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const recognition = new SpeechRec();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = "en-IN";

    const baseText = inputValue ? `${inputValue.trim()} ` : "";
    recognition.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      setInputValue(`${baseText}${transcript}`);
    };
    recognition.onerror = () => setIsListening(false);
    recognition.onend = () => setIsListening(false);

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
    inputRef.current?.focus();
  };

  const submitAppQuery = (
    queryText: string,
    overridePlatform?: Platform,
    overrideThinking?: ThinkingLevel
  ) => {
    const trimmed = queryText.trim();
    if (!trimmed || isStreaming) return;
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
    }
    const targetPlatform = overridePlatform ?? platform;
    const targetThinking = overrideThinking ?? thinkingLevel;
    setHasSearched(true);
    sendMessage(
      {
        text: trimmed,
        metadata: { platform: targetPlatform, thinkingLevel: targetThinking },
      },
      { body: { platform: targetPlatform, thinkingLevel: targetThinking } }
    );
  };

  const handleStop = () => {
    let lastUserQuery = "";
    let lastUserPlatform: Platform = platform;
    let lastUserThinking: ThinkingLevel = thinkingLevel;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        lastUserQuery = getMessageText(messages[i]);
        lastUserPlatform = getMessagePlatform(messages[i]) ?? platform;
        lastUserThinking = getMessageThinking(messages[i]) ?? thinkingLevel;
        break;
      }
    }

    stop();

    const lastMsg = messages[messages.length - 1];
    if (lastMsg && lastMsg.role === "assistant") {
      setStoppedMap((prev) => ({
        ...prev,
        [lastMsg.id]: {
          query: lastUserQuery,
          platform: lastUserPlatform,
          thinkingLevel: lastUserThinking,
        },
      }));
    } else if (lastUserQuery) {
      const stoppedId = `stopped-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        { id: stoppedId, role: "assistant", parts: [] } as UIMessage,
      ]);
      setStoppedMap((prev) => ({
        ...prev,
        [stoppedId]: {
          query: lastUserQuery,
          platform: lastUserPlatform,
          thinkingLevel: lastUserThinking,
        },
      }));
    }
  };

  const handleContinueStopped = (stoppedId: string) => {
    const meta = stoppedMap[stoppedId];
    if (!meta || !meta.query || isStreaming) return;

    const idx = messages.findIndex((m) => m.id === stoppedId);
    if (idx !== -1) {
      const toRemove = new Set<number>([idx]);
      if (idx > 0 && messages[idx - 1].role === "user") {
        toRemove.add(idx - 1);
      }
      setMessages(messages.filter((_, i) => !toRemove.has(i)));
    }

    setStoppedMap((prev) => {
      const next = { ...prev };
      delete next[stoppedId];
      return next;
    });

    setTimeout(() => {
      submitAppQuery(meta.query, meta.platform, meta.thinkingLevel);
    }, 20);
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim() || isStreaming) return;
    submitAppQuery(inputValue);
    setInputValue("");
  };

  const handleSuggestionClick = (app: string) => {
    submitAppQuery(app);
  };

  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "user") {
      lastUserIdx = i;
      break;
    }
  }

  return (
    <div className="flex flex-col h-[100dvh] w-full overflow-x-hidden relative">
      {/* Hero Screen */}
      {!hasSearched && (
        <div className="flex-1 flex flex-col items-center justify-center px-3 sm:px-4 pb-10 animate-fade-in">
          <div className="flex flex-col items-center mb-6">
            <BrandLogo className="w-12 h-12 sm:w-14 sm:h-14 text-fg-muted/80 mb-3" />
            <h1 className="text-xl sm:text-2xl font-medium text-fg text-center max-w-xl tracking-tight">
              Search apps by name or need, with free versions &amp; alternatives
            </h1>
          </div>

          {/* Single-line scrollable suggestion chips */}
          <div className="max-w-3xl w-full mb-3">
            <div className="flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar py-1">
              {SUGGESTIONS_BY_PLATFORM[platform].map((app) => (
                <button
                  key={app}
                  type="button"
                  onClick={() => handleSuggestionClick(app)}
                  className="shrink-0 whitespace-nowrap px-3.5 py-1.5 bg-bg-light text-fg-muted text-xs sm:text-sm rounded-full border border-border hover:border-fg-muted hover:text-fg transition-colors cursor-pointer"
                >
                  {app}
                </button>
              ))}
            </div>
          </div>

          <div className="max-w-3xl w-full">
            <PromptBox
              inputRef={inputRef}
              value={inputValue}
              onChange={setInputValue}
              placeholder={currentOption.placeholder}
              platform={platform}
              onPlatformChange={setPlatform}
              thinkingLevel={thinkingLevel}
              onThinkingChange={setThinkingLevel}
              isStreaming={isStreaming}
              isListening={isListening}
              onToggleMic={toggleMic}
              onStop={handleStop}
              onSubmit={onSubmit}
            />
          </div>
        </div>
      )}

      {/* Messages area */}
      {hasSearched && (
        <div
          ref={scrollRef}
          onScroll={updateScrollArrowVisibility}
          className="flex-1 overflow-y-auto w-full pt-4 sm:pt-6 pb-40"
        >
          <div className="max-w-3xl mx-auto px-3 sm:px-4 space-y-5">
            {messages.map((m, idx) => {
              const text = getMessageText(m);
              const progressData = getProgressData(m);
              const msgPlatform = getMessagePlatform(m);
              const isLast = idx === messages.length - 1;
              const isStopped = Boolean(stoppedMap[m.id]);

              if (m.role === "user") {
                if (!text) return null;
                return (
                  <div
                    key={m.id}
                    ref={idx === lastUserIdx ? lastUserMsgRef : undefined}
                    className="flex justify-end animate-fade-in scroll-mt-4"
                  >
                    <div className="bg-bg-card border border-border text-fg px-4 py-2.5 rounded-2xl rounded-br-sm max-w-[85%] sm:max-w-md text-sm sm:text-base flex flex-wrap items-center gap-2 shadow-sm">
                      {msgPlatform && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent text-bg px-2.5 py-0.5 text-[11px] font-semibold capitalize shrink-0">
                          <PlatformIcon platform={msgPlatform} className="w-3 h-3" />
                          {getPlatformDisplayLabel(msgPlatform)}
                        </span>
                      )}
                      <span className="break-words">{text}</span>
                    </div>
                  </div>
                );
              }

              if (!text && !progressData && !isStopped) return null;

              return (
                <div key={m.id}>
                  <AssistantResponse
                    rawText={text}
                    progressData={progressData}
                    isStreamingMessage={isStreaming && isLast}
                    isStopped={isStopped}
                    onContinue={
                      isStopped ? () => handleContinueStopped(m.id) : undefined
                    }
                  />
                </div>
              );
            })}

            {isStreaming &&
              messages.length > 0 &&
              messages[messages.length - 1].role === "user" && (
                <GeminiThinkingBlock
                  steps={[
                    {
                      id: "init",
                      label: "Thinking & starting research...",
                      status: "active",
                    },
                  ]}
                  isDone={false}
                  hasText={false}
                  isStreamingMessage={true}
                />
              )}

            {error && (
              <div className="border border-red/60 rounded-2xl p-3.5 flex items-center justify-between gap-3 animate-fade-in">
                <p className="text-sm text-fg">
                  Something went wrong. Please try again.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    clearError();
                    regenerate({ body: { platform, thinkingLevel } });
                  }}
                  className="px-4 py-1.5 bg-accent text-bg text-xs sm:text-sm font-semibold rounded-full hover:opacity-90 transition-opacity shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating Bottom Prompt Box */}
      {hasSearched && (
        <div className="pointer-events-none fixed bottom-0 left-0 right-0 px-3 pb-3 pt-2 sm:px-4 sm:pb-4 bg-transparent z-30">
          <div className="max-w-3xl mx-auto relative">
            {showScrollDown && (
              <div className="flex justify-center mb-2.5">
                <button
                  type="button"
                  onClick={scrollToBottom}
                  aria-label="Scroll to bottom"
                  className="pointer-events-auto w-9 h-9 rounded-full bg-bg-light border border-border text-fg hover:border-accent flex items-center justify-center shadow-lg transition-all cursor-pointer animate-fade-in"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="w-4 h-4">
                    <path d="M12 5v14M5 12l7 7 7-7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
            )}

            <div className="pointer-events-auto">
              <PromptBox
                inputRef={inputRef}
                value={inputValue}
                onChange={setInputValue}
                placeholder={currentOption.placeholder}
                platform={platform}
                onPlatformChange={setPlatform}
                thinkingLevel={thinkingLevel}
                onThinkingChange={setThinkingLevel}
                isStreaming={isStreaming}
                isListening={isListening}
                onToggleMic={toggleMic}
                onStop={handleStop}
                onSubmit={onSubmit}
                floating
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}