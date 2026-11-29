export type Platform = "mobile" | "web" | "desktop" | "any";
export type SpecificPlatform = "mobile" | "web" | "desktop";

export interface SearchHit {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

export interface PlannedSearch {
  topic: string;
  isSpecificApp: boolean;
  adescargarQueries: string[];
  freeVersionQueries: string[];
  alternativeQueries: string[];
  fdroidQuery: string;
}

export interface ResearchResult {
  query: string;
  topic: string;
  platform: Platform;
  isSpecificApp: boolean;
  freeVersionHits: SearchHit[];
  alternativeHits: SearchHit[];
  sources: SearchHit[];
}

const REQUEST_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#8211;/g, "-")
    .replace(/&#8217;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Decode Bing's redirect wrapper (`&u=a1<base64url>`) into the clean target URL. */
function decodeBingUrl(rawHref: string): string {
  const href = decodeHtmlEntities(rawHref);
  try {
    const parsed = new URL(href);
    if (parsed.hostname.includes("bing.com") && parsed.pathname.startsWith("/ck/")) {
      const encoded = parsed.searchParams.get("u");
      if (encoded && encoded.startsWith("a1")) {
        const decoded = Buffer.from(encoded.slice(2), "base64url").toString("utf8");
        if (decoded.startsWith("http://") || decoded.startsWith("https://")) {
          return decoded;
        }
      }
    }
  } catch {
    // Keep raw href if parsing fails
  }
  return href;
}

/** Search adescargar.net directly for free/mod/unlocked versions and guides. */
async function searchAdescargar(query: string): Promise<SearchHit[]> {
  if (!query.trim()) return [];
  try {
    const url = `https://adescargar.net/?s=${encodeURIComponent(query.trim())}`;
    const res = await fetch(url, {
      headers: REQUEST_HEADERS,
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const html = await res.text();

    const hits: SearchHit[] = [];
    const seen = new Set<string>();
    const cardRegex =
      /<a[^>]+href="(https:\/\/adescargar\.net\/[^"]+)"[^>]*data-apkt-card[\s\S]*?<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi;

    for (const match of html.matchAll(cardRegex)) {
      const hitUrl = match[1].trim();
      const title = decodeHtmlEntities(match[2]);
      if (!hitUrl || !title || seen.has(hitUrl)) continue;
      seen.add(hitUrl);
      hits.push({
        title,
        url: hitUrl,
        snippet: `Adescargar listing matched "${query}"`,
        source: "adescargar.net",
      });
      if (hits.length >= 5) break;
    }

    return hits;
  } catch {
    return [];
  }
}

/** Search Bing HTML and extract decoded direct URLs + snippets. */
async function searchBing(
  searchQuery: string,
  sourceLabel: string,
  limit = 5
): Promise<SearchHit[]> {
  if (!searchQuery.trim()) return [];
  try {
    const url = `https://www.bing.com/search?q=${encodeURIComponent(searchQuery.trim())}&count=10`;
    const res = await fetch(url, {
      headers: REQUEST_HEADERS,
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const html = await res.text();

    const hits: SearchHit[] = [];
    const seen = new Set<string>();
    const blockRegex = /<li class="b_algo"[\s\S]*?<\/li>/gi;

    for (const blockMatch of html.matchAll(blockRegex)) {
      const block = blockMatch[0];
      const titleMatch = block.match(
        /<h2[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
      );
      if (!titleMatch) continue;

      const cleanUrl = decodeBingUrl(titleMatch[1]);
      if (!cleanUrl.startsWith("http") || seen.has(cleanUrl)) continue;
      seen.add(cleanUrl);

      const title = decodeHtmlEntities(titleMatch[2]);
      const captionMatch = block.match(/<div class="b_caption"[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i);
      const snippet = captionMatch ? decodeHtmlEntities(captionMatch[1]) : "";

      let hostname = sourceLabel;
      try {
        hostname = new URL(cleanUrl).hostname.replace(/^www\./, "");
      } catch {
        // fallback to sourceLabel
      }

      hits.push({
        title,
        url: cleanUrl,
        snippet,
        source: hostname,
      });

      if (hits.length >= limit) break;
    }

    return hits;
  } catch {
    return [];
  }
}

/** Search F-Droid's public JSON API for free & open-source Android apps. */
async function searchFDroid(query: string): Promise<SearchHit[]> {
  if (!query.trim()) return [];
  try {
    const url = `https://search.f-droid.org/api/search_apps?q=${encodeURIComponent(query.trim())}`;
    const res = await fetch(url, {
      headers: { Accept: "application/json", ...REQUEST_HEADERS },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      apps?: Array<{ name?: string; summary?: string; url?: string }>;
    };
    return (data.apps ?? [])
      .filter((a) => a.name && a.url)
      .slice(0, 5)
      .map((a) => ({
        title: a.name!,
        url: a.url!,
        snippet: a.summary ?? "Free & Open-Source Android app on F-Droid",
        source: "f-droid.org",
      }));
  } catch {
    return [];
  }
}

/** Search Apple iTunes Search API for verified iOS free apps when Mobile or Any is selected. */
async function searchITunes(query: string): Promise<SearchHit[]> {
  if (!query.trim()) return [];
  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query.trim())}&entity=software&limit=4`;
    const res = await fetch(url, {
      headers: REQUEST_HEADERS,
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<{
        trackName?: string;
        trackViewUrl?: string;
        formattedPrice?: string;
        description?: string;
      }>;
    };
    return (data.results ?? [])
      .filter((r) => r.trackName && r.trackViewUrl)
      .map((r) => ({
        title: `${r.trackName} (${r.formattedPrice ?? "Free"})`,
        url: r.trackViewUrl!,
        snippet: (r.description ?? "").slice(0, 140),
        source: "apps.apple.com",
      }));
  } catch {
    return [];
  }
}

export function buildFallbackPlan(query: string, platform: Platform): PlannedSearch {
  const q = query.trim().slice(0, 120);
  const words = q.split(/\s+/).filter(Boolean);
  const looksLikeDemand =
    words.length > 3 ||
    /\b(chahiyai|chahiye|free|unlimited|jismai|jisme|bina|without|remove|best|suggest|need|want|app for)\b/i.test(
      q
    );

  const platformTag =
    platform === "mobile"
      ? "android ios"
      : platform === "desktop"
      ? "windows mac linux"
      : platform === "web"
      ? "online web browser"
      : "android web windows mac";

  return {
    topic: q,
    isSpecificApp: !looksLikeDemand,
    adescargarQueries: [q],
    freeVersionQueries:
      platform === "mobile"
        ? [`${q} free apk adescargar uptodown`, `${q} open source client github`]
        : platform === "desktop"
        ? [`${q} free download windows mac`, `${q} open source portable github`]
        : platform === "web"
        ? [`${q} free web version online`, `${q} free browser extension`]
        : [
            `${q} free apk android windows mac download`,
            `${q} free online web open source github`,
          ],
    alternativeQueries:
      platform === "any"
        ? [
            `site:alternativeto.net ${q} free`,
            `site:reddit.com best free ${q} 2025 2026`,
            `free open source ${q} github`,
          ]
        : [
            `site:alternativeto.net ${q} free ${platformTag}`,
            `site:reddit.com best free ${q} ${platformTag} 2025 2026`,
            `free open source ${q} ${platformTag} github`,
          ],
    fdroidQuery: q,
  };
}

export function dedupeHits(list: SearchHit[]): SearchHit[] {
  const seen = new Set<string>();
  return list.filter((item) => {
    if (!item.url || seen.has(item.url)) return false;
    seen.add(item.url);
    return true;
  });
}

/** Run deep parallel search across Adescargar, Uptodown, F-Droid, App Store & Web. */
export async function searchFreeVersionPortals(
  plan: PlannedSearch,
  platform: Platform
): Promise<SearchHit[]> {
  const searchMobilePortals = platform === "mobile" || platform === "any";
  const tasks: Promise<SearchHit[]>[] = [
    ...plan.adescargarQueries.slice(0, 2).map((q) => searchAdescargar(q)),
    ...plan.freeVersionQueries.slice(0, 2).map((q) => searchBing(q, "web", 5)),
    searchMobilePortals ? searchFDroid(plan.fdroidQuery) : Promise.resolve([]),
  ];
  const results = await Promise.all(tasks);
  return dedupeHits(results.flat());
}

/** Run deep parallel search across AlternativeTo, Reddit, GitHub, iTunes & Web. */
export async function searchAlternativePortals(
  plan: PlannedSearch,
  platform: Platform
): Promise<SearchHit[]> {
  const searchMobilePortals = platform === "mobile" || platform === "any";
  const tasks: Promise<SearchHit[]>[] = [
    ...plan.alternativeQueries.slice(0, 3).map((q) => searchBing(q, "web", 5)),
    searchMobilePortals ? searchFDroid(plan.fdroidQuery) : Promise.resolve([]),
    searchMobilePortals ? searchITunes(plan.fdroidQuery) : Promise.resolve([]),
  ];
  const results = await Promise.all(tasks);
  return dedupeHits(results.flat());
}

export function formatResearchContext(result: ResearchResult): string {
  const platformLabels: Record<Platform, string> = {
    mobile: "MOBILE (Android & iOS apps / APKs / mobile clients)",
    web: "WEB (Browser-based web apps, online tools, Chrome/Firefox extensions)",
    desktop: "DESKTOP (Windows, macOS & Linux native software)",
    any: "ANY (ALL THREE PLATFORMS: Mobile + Web + Desktop)",
  };

  const formatList = (hits: SearchHit[]) => {
    if (hits.length === 0) {
      return "- No direct portal matches returned for this exact query; use verified official domains or trusted portals only.";
    }
    return hits
      .slice(0, 14)
      .map(
        (h, i) =>
          `${i + 1}. [${h.source}] ${h.title}\n   URL: ${h.url}${
            h.snippet ? `\n   Info: ${h.snippet}` : ""
          }`
      )
      .join("\n");
  };

  return `## LIVE DEEP RESEARCH CONTEXT
Selected Platform Target: **${platformLabels[result.platform]}**
Request Mode: **${result.isSpecificApp ? "SPECIFIC_APP" : "CUSTOM_DEMAND"}**
User Input: "${result.query}"
Interpreted Need / App: "${result.topic}"

### Portal & Free-Version Search Hits (Adescargar, Uptodown, F-Droid, GitHub, Web):
${formatList(result.freeVersionHits)}

### Deep Web & Alternatives Search Hits (AlternativeTo, Reddit, GitHub, App Store, Web):
${formatList(result.alternativeHits)}`;
}