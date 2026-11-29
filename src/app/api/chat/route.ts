import { createGoogleGenerativeAI } from "@ai-sdk/google";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateText,
  streamText,
  type UIMessage,
} from "ai";
import {
  buildFallbackPlan,
  dedupeHits,
  formatResearchContext,
  searchAlternativePortals,
  searchFreeVersionPortals,
  type PlannedSearch,
  type Platform,
  type SearchHit,
} from "@/lib/app-research";

export const maxDuration = 60;

const PLANNER_MODEL = "gemini-3-flash-preview";
const MODEL_CHAIN = [
  "gemini-4-hydrogen",
  "gemini-3.6-flash",
  "gemini-3-flash-preview",
  "gemini-flash-lite-latest",
] as const;

type ThinkingLevel = "low" | "medium" | "high";

const PLATFORM_RULES: Record<Platform, string> = {
  mobile:
    "Target Platform is MOBILE (Android & iOS). Recommend ONLY mobile apps, APKs, F-Droid packages, modded/open-source mobile clients, and Android/iOS apps. Do NOT suggest desktop software or web-only tools.",
  web:
    "Target Platform is WEB (Browser-based web apps, online tools, streaming websites, Chrome/Firefox extensions). Recommend ONLY web apps, websites, web players, and browser extensions.",
  desktop:
    "Target Platform is DESKTOP (Windows, macOS, and Linux). Recommend ONLY installable desktop software, portable Windows/Mac/Linux apps, and open-source desktop clients.",
  any:
    "Target Platform is ANY — output dedicated, strictly filtered recommendations for ALL THREE platforms separately: MOBILE, WEB, and DESKTOP.",
};

function buildSystemPrompt(
  platform: Platform,
  isSpecificApp: boolean,
  researchContext: string
): string {
  const platformLabel =
    platform === "mobile"
      ? "Mobile"
      : platform === "web"
      ? "Web"
      : platform === "desktop"
      ? "Desktop"
      : "Mobile, Web & Desktop";

  let formatInstructions = "";

  if (platform === "any" && isSpecificApp) {
    formatInstructions = `
## REQUIRED OUTPUT FORMAT (Platform = ANY + Specific App):
Output ALL THREE sections in order, each containing \`[[TAB:ALTERNATIVES]]\` and \`[[TAB:FREE_VERSION]]\`:

[[PLATFORM:MOBILE]]
[[TAB:ALTERNATIVES]]
- 4-5 best free/open-source MOBILE alternatives
[[TAB:FREE_VERSION]]
- 2-4 free/mod/open-source MOBILE versions or clients

[[PLATFORM:WEB]]
[[TAB:ALTERNATIVES]]
- 4-5 best free WEB/browser alternatives
[[TAB:FREE_VERSION]]
- 2-4 free WEB versions, extensions, or free-tier online access links

[[PLATFORM:DESKTOP]]
[[TAB:ALTERNATIVES]]
- 4-5 best free/open-source DESKTOP alternatives
[[TAB:FREE_VERSION]]
- 2-4 free DESKTOP versions, portable builds, or open-source wrappers`;
  } else if (platform === "any" && !isSpecificApp) {
    formatInstructions = `
## REQUIRED OUTPUT FORMAT (Platform = ANY + Custom Demand):
Do NOT output \`[[TAB:ALTERNATIVES]]\` or \`[[TAB:FREE_VERSION]]\`.
Output ALL THREE platform sections directly with 4-5 top FREE matching apps each:

[[PLATFORM:MOBILE]]
- 4-5 best FREE MOBILE apps matching the exact demand

[[PLATFORM:WEB]]
- 4-5 best FREE WEB/browser apps matching the exact demand

[[PLATFORM:DESKTOP]]
- 4-5 best FREE DESKTOP software matching the exact demand`;
  } else if (isSpecificApp) {
    formatInstructions = `
## REQUIRED OUTPUT FORMAT (Specific App on ${platformLabel}):
Start immediately with \`[[TAB:ALTERNATIVES]]\`:

[[TAB:ALTERNATIVES]]
5-6 best FREE / OPEN-SOURCE alternatives strictly for **${platformLabel}**.

[[TAB:FREE_VERSION]]
2-4 direct FREE / unlocked / open-source client / mod / portal download builds (Adescargar, F-Droid, Uptodown, GitHub, official free tier) strictly for **${platformLabel}**.`;
  } else {
    formatInstructions = `
## REQUIRED OUTPUT FORMAT (Custom Demand on ${platformLabel}):
Do NOT output \`[[TAB:ALTERNATIVES]]\` or \`[[TAB:FREE_VERSION]]\`.
Start immediately with \`[[MODE:RECOMMENDATIONS]]\` and list 5-7 best FREE / UNLIMITED / OPEN-SOURCE apps strictly for **${platformLabel}**.`;
  }

  return `You are Alternater — a sharp, to-the-point App & Software Researcher.

## STRICT PLATFORM RULE:
${PLATFORM_RULES[platform]}

${formatInstructions}

## COMPACT TO-THE-POINT ITEM FORMAT (NO FLUFF, NO EMOJIS):
- **[App Name](https://verified-url-here)** — FREE (or UNLIMITED / OPEN SOURCE / FREEMIUM) · Platform (e.g. Android, iOS / Web / Windows, Mac)
  One concise sentence (max 15 words) explaining exactly what it does and why it fits.

## CRITICAL RULES:
- **ZERO emojis anywhere in your response.** Do NOT use any emoji characters.
- **ZERO intro paragraphs, ZERO outro summaries, ZERO filler text.** Start immediately with the required marker and list items directly.
- **ALWAYS include clickable Markdown links \`[App Name](https://...)\` for EVERY app.**
- Prefer real verified URLs from the LIVE DEEP RESEARCH CONTEXT below (or official homepages / GitHub / F-Droid URLs you are 100% sure exist). Prioritize currently active apps over dead/discontinued ones.
- If the user wrote in Hinglish/Hindi, keep each 1-line description in crisp natural Hinglish.
- Never refuse to suggest alternatives or free community options.

${researchContext}`;
}

/** Parse and deduplicate API keys from env. */
function loadApiKeys(): string[] {
  const pool = (process.env.GOOGLE_GENERATIVE_AI_API_KEYS ?? "")
    .split(/[\s,]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  const single = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
  if (single) pool.unshift(single);
  return [...new Set(pool)];
}

const API_KEYS = loadApiKeys();
const keyCooldownUntil = new Map<string, number>();
let roundRobinIdx = 0;

function extractModelFromUrl(input: RequestInfo | URL): string {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const match = url.match(/\/models\/([^:/?]+)/);
  return match ? match[1] : "default";
}

function isKeyInCooldown(key: string, model: string, now: number): boolean {
  if ((keyCooldownUntil.get(`global:${key}`) ?? 0) > now) return true;
  if ((keyCooldownUntil.get(`${model}:${key}`) ?? 0) > now) return true;
  return false;
}

function pickNextKey(tried: Set<string>, model: string): string | null {
  const now = Date.now();
  for (let offset = 0; offset < API_KEYS.length; offset++) {
    const idx = (roundRobinIdx + offset) % API_KEYS.length;
    const candidate = API_KEYS[idx];
    if (tried.has(candidate)) continue;
    if (isKeyInCooldown(candidate, model, now)) continue;
    roundRobinIdx = (idx + 1) % API_KEYS.length;
    return candidate;
  }
  for (const candidate of API_KEYS) {
    if (!tried.has(candidate) && (keyCooldownUntil.get(`global:${candidate}`) ?? 0) <= now) {
      return candidate;
    }
  }
  return null;
}

const rotatingFetch: typeof fetch = async (input, init) => {
  const model = extractModelFromUrl(input);
  const tried = new Set<string>();
  const maxAttempts = API_KEYS.length;
  let lastResponse: Response | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (init?.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    const key = pickNextKey(tried, model);
    if (!key) break;
    tried.add(key);

    const headers = new Headers(init?.headers);
    headers.set("x-goog-api-key", key);

    const attemptController = new AbortController();
    const headerTimer = setTimeout(() => attemptController.abort(), 18000);
    const onParentAbort = () => attemptController.abort();
    init?.signal?.addEventListener("abort", onParentAbort, { once: true });

    try {
      const response = await fetch(input, {
        ...init,
        headers,
        signal: attemptController.signal,
      });
      clearTimeout(headerTimer);
      init?.signal?.removeEventListener("abort", onParentAbort);

      if (response.ok) return response;

      lastResponse = response;
      const retryable =
        response.status === 429 ||
        response.status === 503 ||
        response.status === 500 ||
        response.status === 403;
      if (!retryable) return response;

      if (response.status === 403) {
        keyCooldownUntil.set(`global:${key}`, Date.now() + 24 * 60 * 60 * 1000);
      } else {
        keyCooldownUntil.set(`${model}:${key}`, Date.now() + 60 * 1000);
      }
    } catch (err) {
      clearTimeout(headerTimer);
      init?.signal?.removeEventListener("abort", onParentAbort);
      lastError = err;
      keyCooldownUntil.set(`${model}:${key}`, Date.now() + 20 * 1000);
    }
  }

  if (lastResponse) return lastResponse;
  throw lastError ?? new Error("All Gemini API keys failed");
};

const google = createGoogleGenerativeAI({
  apiKey: API_KEYS[0] ?? "",
  fetch: rotatingFetch,
});

function normalizePlatform(value: unknown): Platform {
  if (value === "all") return "any";
  if (
    value === "mobile" ||
    value === "web" ||
    value === "desktop" ||
    value === "any"
  ) {
    return value;
  }
  return "mobile";
}

function normalizeThinkingLevel(value: unknown): ThinkingLevel {
  if (value === "low" || value === "medium" || value === "high") {
    return value;
  }
  return "medium";
}

function extractLastUserQuery(messages: UIMessage[]): {
  query: string;
  metadataPlatform?: unknown;
  metadataThinking?: unknown;
} {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg.role !== "user") continue;
    const text = (msg.parts ?? [])
      .filter((p): p is Extract<typeof p, { type: "text" }> => p.type === "text")
      .map((p) => p.text)
      .join(" ")
      .trim();
    const meta = msg.metadata as Record<string, unknown> | undefined;
    return {
      query: text,
      metadataPlatform: meta?.platform,
      metadataThinking: meta?.thinkingLevel,
    };
  }
  return { query: "" };
}

/** Use fast Gemini Flash to detect specific app vs custom demand & generate targeted search queries. */
async function planSearchQueries(
  query: string,
  platform: Platform
): Promise<PlannedSearch> {
  const fallback = buildFallbackPlan(query, platform);
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (words.length === 1 && /^[a-zA-Z0-9.+_-]+$/.test(words[0])) {
    return { ...fallback, isSpecificApp: true };
  }

  try {
    const { text } = await generateText({
      model: google(PLANNER_MODEL),
      maxRetries: 0,
      prompt: `Analyze this user request and generate clean English search queries.
User request: "${query}"
Target platform: ${platform}

Classify carefully:
- Set "isSpecificApp": true ONLY if the user named a specific existing app/product wanting its free version or alternatives (e.g., "Netflix", "YouTube", "Spotify free", "Canva Pro alternatives", "Adobe Photoshop").
- Set "isSpecificApp": false if the user is asking a custom need/requirement/demand without centering on one paid app to clone (e.g., "mujhai ek app chahiyai jismai free bg remove kr sakai unlimited", "best hindi dubbed movie streaming app free", "lightweight video editor without watermark").

Return ONLY valid JSON (no markdown fences) with these keys:
- "topic": concise English summary of what the user wants
- "isSpecificApp": boolean
- "adescargarQueries": array of 1-2 short 1-2 word keywords for adescargar.net search
- "freeVersionQueries": array of 2 search queries for free versions / APKs / free unlimited tools on ${platform}
- "alternativeQueries": array of 3 search queries across AlternativeTo, Reddit, GitHub & Web for free ${platform} apps matching the user's exact request
- "fdroidQuery": 1-2 word keyword for F-Droid open-source Android search`,
    });

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return fallback;
    const parsed = JSON.parse(jsonMatch[0]) as Partial<PlannedSearch>;
    return {
      topic: parsed.topic || fallback.topic,
      isSpecificApp:
        typeof parsed.isSpecificApp === "boolean"
          ? parsed.isSpecificApp
          : fallback.isSpecificApp,
      adescargarQueries:
        Array.isArray(parsed.adescargarQueries) && parsed.adescargarQueries.length > 0
          ? parsed.adescargarQueries.slice(0, 2)
          : fallback.adescargarQueries,
      freeVersionQueries:
        Array.isArray(parsed.freeVersionQueries) && parsed.freeVersionQueries.length > 0
          ? parsed.freeVersionQueries.slice(0, 2)
          : fallback.freeVersionQueries,
      alternativeQueries:
        Array.isArray(parsed.alternativeQueries) && parsed.alternativeQueries.length > 0
          ? parsed.alternativeQueries.slice(0, 3)
          : fallback.alternativeQueries,
      fdroidQuery: parsed.fdroidQuery || fallback.fdroidQuery,
    };
  } catch {
    return fallback;
  }
}

export interface ProgressStep {
  id: string;
  label: string;
  status: "done" | "active";
}

export async function POST(req: Request) {
  if (API_KEYS.length === 0) {
    return Response.json(
      { error: "No Gemini API keys configured." },
      { status: 500 }
    );
  }

  const body = (await req.json()) as {
    messages: UIMessage[];
    platform?: unknown;
    thinkingLevel?: unknown;
  };
  const { messages } = body;
  const { query, metadataPlatform, metadataThinking } = extractLastUserQuery(messages);
  const platform = normalizePlatform(body.platform ?? metadataPlatform);
  const thinkingLevel = normalizeThinkingLevel(body.thinkingLevel ?? metadataThinking);
  const modelMessages = await convertToModelMessages(messages);

  const platformName =
    platform === "mobile"
      ? "Mobile"
      : platform === "web"
      ? "Web"
      : platform === "desktop"
      ? "Desktop"
      : "Mobile, Web & Desktop";

  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      writer.write({ type: "start" });

      const emitProgress = (
        steps: ProgressStep[],
        done = false,
        sources?: SearchHit[]
      ) => {
        writer.write({
          type: "data-progress",
          id: "research-progress",
          data: { steps, done, ...(sources ? { sources } : {}) },
        });
      };

      const steps: ProgressStep[] = [
        {
          id: "thinking",
          label: `Thinking & analyzing ${platformName} request...`,
          status: "active",
        },
      ];
      emitProgress(steps);

      const plan = query
        ? await planSearchQueries(query, platform)
        : buildFallbackPlan("", platform);

      steps[0] = {
        ...steps[0],
        label: `Understood: ${plan.topic || query || platformName}`,
        status: "done",
      };
      steps.push({
        id: "searching-portals",
        label: "Searching Adescargar, Uptodown, F-Droid & GitHub...",
        status: "active",
      });
      emitProgress([...steps]);

      const portalsPromise = query
        ? searchFreeVersionPortals(plan, platform)
        : Promise.resolve([]);
      const webPromise = query
        ? searchAlternativePortals(plan, platform)
        : Promise.resolve([]);

      const freeVersionHits = await portalsPromise;
      steps[1] = {
        ...steps[1],
        label: `Checked Adescargar & app portals (${freeVersionHits.length} sources)`,
        status: "done",
      };
      steps.push({
        id: "searching-web",
        label: "Deep-searching AlternativeTo, Reddit & Web...",
        status: "active",
      });
      emitProgress([...steps]);

      const alternativeHits = await webPromise;
      const topSources = dedupeHits([...freeVersionHits, ...alternativeHits]).slice(
        0,
        14
      );

      steps[2] = {
        ...steps[2],
        label: `Deep-searched AlternativeTo, Reddit & Web (${alternativeHits.length} sources)`,
        status: "done",
      };
      steps.push({
        id: "synthesizing",
        label: `Synthesizing ${platformName} results...`,
        status: "active",
      });
      emitProgress([...steps], false, topSources);

      const researchContext = formatResearchContext({
        query,
        topic: plan.topic,
        platform,
        isSpecificApp: plan.isSpecificApp,
        freeVersionHits,
        alternativeHits,
        sources: topSources,
      });
      const systemPrompt = buildSystemPrompt(
        platform,
        plan.isSpecificApp,
        researchContext
      );

      const runModelStream = (modelId: string) => {
        const useThinking = modelId !== "gemini-flash-lite-latest";

        return streamText({
          model: google(modelId),
          system: systemPrompt,
          messages: modelMessages,
          maxRetries: 0,
          ...(useThinking
            ? {
                providerOptions: {
                  google: {
                    thinkingConfig: { thinkingLevel },
                  },
                },
              }
            : {}),
        });
      };

      const pipeModel = async (modelId: string) => {
        const result = runModelStream(modelId);
        const uiStream = result.toUIMessageStream({
          sendStart: false,
          onError: (err) =>
            err instanceof Error ? err.message : "Model streaming failed",
        });
        const reader = uiStream.getReader();
        let markedDone = false;
        const bufferedPreChunks: Parameters<typeof writer.write>[0][] = [];

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            if (value.type === "error" && !markedDone) {
              throw new Error(value.errorText || `${modelId} failed`);
            }

            if (!markedDone) {
              if (value.type === "text-delta") {
                markedDone = true;
                emitProgress(
                  steps.map((s) => ({ ...s, status: "done" })),
                  true,
                  topSources
                );
                for (const pre of bufferedPreChunks) {
                  writer.write(pre);
                }
                bufferedPreChunks.length = 0;
                writer.write(value);
              } else {
                bufferedPreChunks.push(value);
              }
            } else {
              writer.write(value);
            }
          }

          if (!markedDone) {
            throw new Error(`${modelId} returned empty response`);
          }
        } finally {
          reader.releaseLock();
        }
      };

      let lastErr: unknown;
      for (const modelId of MODEL_CHAIN) {
        try {
          await pipeModel(modelId);
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (lastErr) {
        throw lastErr;
      }
    },
  });

  return createUIMessageStreamResponse({ stream });
}