# Alternater

> Find free alternatives & free versions of any app — Mobile, Web, Desktop — with real, verified direct links.

![Gemini 4 Hydrogen](https://img.shields.io/badge/AI-Gemini%204%20Hydrogen-blue?style=flat-square)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black?style=flat-square)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind-4-38bdf8?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-green?style=flat-square)

## Features

- **AI-Powered Search** — Gemini 4 Hydrogen with **Low / Mid / High** reasoning levels
- **Deep Web Scraping** — Live search across Adescargar, F-Droid, AlternativeTo, Reddit, iTunes & Bing
- **Platform Filtering** — Mobile (Android & iOS), Web, Desktop, or **All**
- **Alternatives Tab** — Best free/open-source replacements for any app
- **Free Version Tab** — Direct APK, portal, or free-tier links
- **29 API Key Rotation** — Auto-failover across keys and model chain
- **Stop & Continue** — Pause and resume long searches
- **Source Pills** — Stacked site logos with hover detail cards
- **Voice Input** — Mic support for hands-free queries
- **Monokai Dark Theme** — Clean dark UI with shine-wave animations

## Screenshots

| Home Screen | Search Result |
|-------------|---------------|
| Platform toggle + suggestion chips | Alternatives / Free Version tabs + source pills |

## Tech Stack

| Layer | Tech |
|-------|------|
| Framework | Next.js 16 (App Router) |
| AI SDK | Vercel AI SDK 7 |
| Primary Model | Gemini 4 Hydrogen (Low/Mid/High thinking) |
| Fallback Chain | Gemini 3.6 Flash → Gemini 3 Flash → Gemini Flash Lite |
| Styling | Tailwind CSS 4 (Turbopack) |
| Scraping | Adescargar.net, F-Droid API, iTunes API, Bing HTML, AlternativeTo via Bing |

## Setup

### Prerequisites
- Node.js 18+
- Gemini API key(s) from [aistudio.google.com](https://aistudio.google.com/apikey) (free)

### Install

```bash
# 1. Clone
git clone https://github.com/khankakakhan084-coder/alternater.git
cd alternater

# 2. Install dependencies
npm install

# 3. Create environment file
cp .env.example .env.local
# Edit .env.local and add your Gemini API key(s)

# 4. Run dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Environment Variables

Create a `.env.local` file (never commit this!):

```env
# Comma or space-separated Gemini API keys (up to 29 for rotation)
GOOGLE_GENERATIVE_AI_API_KEYS=key1,key2,key3

# Optional: single fallback key
# GOOGLE_GENERATIVE_AI_API_KEY=your_single_key
```

Get free keys at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).

## Model Chain

| Priority | Model | Notes |
|----------|-------|-------|
| 1st | `gemini-4-hydrogen` | Primary — supports Low/Mid/High thinking |
| 2nd | `gemini-3.6-flash` | First fallback |
| 3rd | `gemini-3-flash-preview` | Second fallback |
| 4th | `gemini-flash-lite-latest` | Last resort |

## Thinking Levels

| Level | Speed | Thinking Tokens | Best For |
|-------|-------|-----------------|----------|
| Low | ~3-4s | ~630 tokens | Quick searches |
| Mid | ~7s | ~936 tokens | Balanced (default) |
| High | ~15-20s | ~3487 tokens | Deep research, complex demands |

## Project Structure

```
src/
├── app/
│   ├── api/chat/route.ts   # Gemini backend: key rotation, search pipeline
│   ├── globals.css         # Monokai dark theme + animations
│   ├── layout.tsx          # Root layout
│   └── page.tsx            # Main UI: PromptBox, Platform/Thinking toggles
├── components/
│   ├── MarkdownRenderer.tsx # Markdown parser with inline source pills
│   └── SourcePill.tsx       # Stacked logo cluster with hover detail card
└── lib/
    └── app-research.ts      # Adescargar, F-Droid, Bing, iTunes scrapers
```

## License

MIT — built by [khankakakhan084-coder](https://github.com/khankakakhan084-coder)
