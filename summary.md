# Bodhi — Codebase Analysis & Architecture Report

**Date:** 2026-05-03
**Analyst:** Staff Engineer Onboarding Review

---

## 1. Repository Overview

**Project:** Bodhi — AI-powered Buddhist practice companion
**Version:** 0.1.0 (single commit history)
**Purpose:** A web application that combines AI-guided conversation, scripture reading, meditation timers, prayer tracking, image identification, and community analytics into a unified Buddhist practice platform.

### Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 14 (App Router) |
| Language | TypeScript 5 |
| UI | React 18, Tailwind CSS 3.4, Recharts 3.8 |
| Auth | NextAuth v4 (Google OAuth, JWT strategy) |
| Database | MongoDB (Mongoose ODM + native MongoClient for NextAuth adapter) |
| AI / LLM | Anthropic Claude API (`@anthropic-ai/sdk` v0.88) — `claude-sonnet-4-20250514` (chat, identify, journey-summary), `claude-haiku-4-5-20251001` (mood classification) |
| Web Search | Tavily Search API |
| Voice | Browser SpeechRecognition API + OpenAI Whisper fallback |
| Fonts | Google Fonts (Cormorant Garamond, DM Sans) |

### Key Directories

```
src/
  app/              Next.js App Router pages and API routes
    api/            16 route handlers (chat, dashboard, insights, auth, etc.)
  components/       React UI components (auth, monk character, chat, etc.)
  lib/              Pure server utilities (retrieval, personalization, auth, DB, tools)
  models/           Mongoose schemas (User, ChatSession, PracticeLog, ScriptureReading, Prayer)
  data/             Static JSON (reddit_summary_stats.json)
public/
  sounds/           12 MP3 files (ambient + mantra audio)
  prayers/          7 prayer card images
  images/           App images
```

---

## 2. Architecture & Data Flow

### High-Level Architecture

Bodhi is a **monolithic Next.js application** following the App Router pattern. All server logic (API routes, DB access, AI calls) is colocated with the frontend in the `src/app/` tree. There are no external microservices. The system integrates three external services: Anthropic Claude, Tavily Search, and MongoDB Atlas.

### Key Components

| Component | Responsibility |
|-----------|---------------|
| `src/app/api/chat/route.ts` | Core agentic loop — streams Claude responses with tool-use (RAG, web search, learning paths) |
| `src/lib/retrieval.ts` | In-process TF-IDF cosine similarity engine over `scriptures.json` |
| `src/lib/tools.ts` | Tool registry and dispatcher for the three Claude tools |
| `src/lib/personalization.ts` | Derives user context from MongoDB session history |
| `src/lib/auth.ts` | NextAuth configuration (Google OAuth, MongoDB adapter, JWT callbacks) |
| `src/lib/apiAuth.ts` | Resilient session to MongoDB user ID resolver (JWT cookie then getServerSession fallback) |
| `src/lib/classifySession.ts` | Background mood classification via Claude Haiku after each chat turn |
| `src/lib/chatInsights.ts` | NLP utilities (bigram/trigram extraction, sentiment timelines) for the Insights page |
| `src/lib/redditFetcher.ts` | Reddit public JSON API scraper (4 subreddits) |
| `src/lib/redditClassifier.ts` | Keyword regex-based topic and sentiment classifier for Reddit posts |
| `src/models/` | Mongoose schemas: User, ChatSession, PracticeLog, ScriptureReading, Prayer |

### Data Flow — Chat Request

```mermaid
sequenceDiagram
    participant U as Browser (chat/page.tsx)
    participant A as /api/chat
    participant P as lib/personalization
    participant DB as MongoDB
    participant C as Claude API
    participant T as lib/tools
    participant W as Tavily / TF-IDF

    U->>A: POST {messages, sessionId, character}
    A->>A: getSessionUserId() [JWT cookie]
    A->>DB: User.findById + ChatSession.find (last 6)
    DB-->>A: user profile + prior sessions
    A->>P: buildPersonalizationContext()
    P-->>A: personalization block
    A->>C: stream (claude-sonnet-4, tools=[retrieve_scripture, search_web, suggest_learning_path])
    C-->>A: text deltas (streamed to client)
    alt Claude uses tool
        C->>A: tool_use block
        A->>T: executeTool()
        T->>W: TF-IDF or Tavily fetch
        W-->>T: passages / web results
        T-->>A: formatted tool output
        A->>C: stream pass-2 with tool_result
        C-->>A: final text deltas
    end
    A-->>U: text/plain stream (X-Session-Id header)
    A->>DB: ChatSession.upsert + PracticeLog.create
    A->>C: classifyAndSaveSession() [background, haiku model]
```

### State Management

- **Server-side persistence:** MongoDB via Mongoose. All practice events, chat sessions, and readings write to the DB.
- **Client-side state:** React useState/useRef only; no Redux or Zustand. Chat history is persisted to MongoDB and re-loaded via `/api/chat/history`.
- **Auth state:** NextAuth session via JWT cookie. A secondary in-process lookup (`apiAuth.ts`) resolves the MongoDB user ID from the JWT, with fallback to `getServerSession`.
- **RAG index:** Computed at module load time in `retrieval.ts` — a TF-IDF vector index over all scripture passages. Lives in Node.js process memory.
- **Reddit cache:** In-process `Record<string, CacheEntry>` inside `src/app/api/insights/reddit/live/route.ts`. 1-hour TTL. Lost on server restart.

### MongoDB Collections

| Collection | Model | Notes |
|------------|-------|-------|
| `users` | User | Mongoose model + NextAuth adapter target |
| `accounts` | (NextAuth adapter) | Google OAuth tokens |
| `sessions` | (NextAuth adapter) | JWT strategy — likely unused |
| `chatSessions` | ChatSession | Full message history + mood label |
| `practiceLogs` | PracticeLog | Event log for streak/dashboard |
| `scriptureReadings` | ScriptureReading | Per-user reading completions |
| `prayerWall` | Prayer | Public prayer wall entries (no userId) |

---

## 3. How to Run the System

### Prerequisites

- Node.js 18+
- MongoDB (local `mongodb://localhost:27017/bodhi` or Atlas)
- Google OAuth credentials (Google Cloud Console)
- Anthropic API key
- Tavily API key (optional — web search degrades gracefully without it)
- OpenAI API key (optional — Whisper voice fallback only)

### Setup

```bash
git clone <repo>
cd new-bodhi
npm install
```

Create `.env.local`:

```env
ANTHROPIC_API_KEY=sk-ant-...
TAVILY_API_KEY=tvly-...
NEXTAUTH_SECRET=<32-char random string>
MONGODB_URI=mongodb://localhost:27017/bodhi
NEXTAUTH_URL=http://localhost:3000
GOOGLE_CLIENT_ID=<from Google Cloud Console>
GOOGLE_CLIENT_SECRET=<from Google Cloud Console>
OPENAI_API_KEY=<optional, for Whisper voice fallback>
```

```bash
npm run dev      # http://localhost:3000
npm run build    # production build
npm run start    # run production build
npm run lint     # ESLint check
```

### Diagnostics

- `GET /api/debug/auth` — full DNS / TCP / TLS / MongoDB connectivity report
- `GET /api/debug/db` — collection counts and session/user ID alignment check

### Missing or Unclear Setup Steps

1. **No `.env.example`** — new developers must read the README and/or this report to know which env vars are required vs. optional.
2. **Google OAuth setup** is entirely undocumented in the README. Requires creating a project in Google Cloud Console, enabling the OAuth consent screen, and adding `http://localhost:3000/api/auth/callback/google` as an authorized redirect URI.
3. **MongoDB indexes** are declared in Mongoose schemas but there is no migration script. Indexes will be created only on first connection.
4. **No seed data / fixtures** — the app starts empty; users must sign in before any data appears.
5. **Reddit data pipeline** (Python scripts) referenced in the README — the `scripts/` and `data/` folders are absent from this working tree.

---

## 4. Key Issues

### 4.1 Structural Problems

**Issue: Two parallel MongoDB client singletons**
Files: `src/lib/mongodb.ts` (Mongoose) and `src/lib/mongoClient.ts` (native MongoClient for NextAuth adapter)
Both establish independent connection pools to the same database, caching via separate global variables. This doubles connection overhead against Atlas (which has a 500-connection free-tier limit) and requires managing health in two places.

**Issue: Debug endpoints are not production-gated**
Files: `src/app/api/debug/auth/route.ts`, `src/app/api/debug/db/route.ts`
Both files are commented as "should NEVER be exposed in production" but contain no authentication checks or `NODE_ENV` guards. Anyone who knows the URL can enumerate DB collection counts, the server's egress IP, DNS resolvers, and user/session alignment data.

**Issue: Secrets committed to `.env.local` in the repository**
File: `.env.local`
The file contains a live Anthropic API key (`sk-ant-api03-...`), a live Tavily key, and the NextAuth secret. The file appears tracked (visible in the working tree alongside committed files). This is a critical secret-exposure risk requiring immediate key rotation.

**Issue: Static prayer and scripture data hardcoded into page components**
Files: `src/app/prayers/page.tsx:16-73` (7 prayers as a const array), `src/lib/scriptures.ts:91-155` (scripture data inline in code)
Content is scattered across three mechanisms: hardcoded TypeScript arrays, a TypeScript module, and a JSON file (`scriptures-library.json`). Adding or editing content requires code changes and a deployment.

---

### 4.2 Code Quality Issues

**Issue: Markdown rendering duplication**
File: `src/app/chat/page.tsx`
ReactMarkdown with an identical custom `components` prop is inlined three times (approximately lines 1031, 1143, and 1403). The same set of `p`, `strong`, `em`, `a`, `ol`, `ul`, `li`, `br` overrides is copy-pasted verbatim. The `MessageBubble` component at `src/components/MessageBubble.tsx` exists but is not used by the chat page.

**Issue: `TEACHER_LABEL` constant duplicated**
Files: `src/app/api/dashboard/stats/route.ts:14-18` and `src/app/api/dashboard/journey-summary/route.ts:12-18`
Identical four-line Record constant. Should be extracted to `src/lib/constants.ts`.

**Issue: Log-grouping pattern duplicated three times**
File: `src/app/api/dashboard/stats/route.ts:143-205`
The `Map<string, {title, count, lastXxx}>` grouping pattern with identical update logic is written three separate times for prayers, identifications, and meditations. Should be a shared helper function.

**Issue: `classifyAndSaveSession` and `extractJsonObject` duplicated**
The single-session classification logic in `src/lib/classifySession.ts:11-17` and the batch version in `src/app/api/insights/bodhi-chat/classify/route.ts:15-21` both define an identical `extractJsonObject` function. The prompt construction is also nearly identical but not shared.

**Issue: Large monolithic `ChatPageInner` component**
File: `src/app/chat/page.tsx` — 1,484 lines in a single file handling text chat, voice chat (SpeechRecognition + MediaRecorder + Whisper fallback), character selection, history drawer, session persistence, TTS playback, and streaming. These are distinct features that should be separated into sub-components and custom hooks.

**Issue: Deprecated exports retained**
File: `src/lib/chatInsights.ts:228-245` — `topTermsFromSessions` and `startOfUtcWeekMonday` are marked `@deprecated` but remain, adding dead code.

---

### 4.3 Performance Risks

**Issue: TF-IDF index rebuilt on every cold start**
File: `src/lib/retrieval.ts:41-79`
The entire scripture corpus is tokenized and vectorized synchronously at module import time. With serverless deployments or frequent cold starts, this happens on every new process instance with no caching.

**Issue: Dashboard fetches up to 200 documents per category on every load**
File: `src/app/api/dashboard/stats/route.ts:67-122`
A `Promise.all` fans out 13 parallel queries, several fetching up to 200 documents (`prayerLogs`, `identifyLogs`, `meditationLogs`, `chatSessions`). The 200-document chat sessions are fully loaded into memory including all messages to derive topic labels. This is an unbounded read as user data grows.

**Issue: Reddit live endpoint blocks for over 2.4 seconds on cache miss**
File: `src/app/api/insights/reddit/live/route.ts`, calling `src/lib/redditFetcher.ts:101-129`
`fetchAllSubreddits` loops over 4 subreddits with a `sleep(600)` between each, plus 2 requests per subreddit. Total wall-clock time on a cache miss is at minimum 2.4 seconds, all inside a synchronous route handler.

**Issue: Background mood classification on every chat turn**
File: `src/app/api/chat/route.ts:176-186`
Every chat completion fires `classifyAndSaveSession()` as a `void` promise, making an Anthropic API (Haiku) call on every turn. This adds unmetered background API spend with no rate limiting, deduplication, or backpressure.

---

### 4.4 Reliability & Scalability Risks

**Issue: In-process Reddit cache is ephemeral and non-distributed**
File: `src/app/api/insights/reddit/live/route.ts:12-26`
`const cache: Record<string, CacheEntry>` lives in the Node.js process heap. In a multi-instance or serverless deployment, each instance has its own cache, multiplying Reddit API calls, and the TTL resets on every deployment.

**Issue: MongoDB connection failures swallowed silently**
Files: `src/lib/mongodb.ts:47-49`, `src/lib/mongoClient.ts:23-25`
Both connection modules catch errors and only `console.error`. There is no circuit breaker, retry with exponential backoff, or alerting mechanism. Users see silent 503s with no operator visibility.

**Issue: `persistSession` runs fire-and-forget after stream close**
File: `src/app/api/chat/route.ts:314-315`
`void persistSession(assistantText, toolsUsed)` is called in the `finally` block after the stream closes. If the function throws (e.g., DB connection timeout), the error is logged but the client response has already been sent. Chat messages are silently lost.

**Issue: `PracticeLog` model unconditionally deletes its cached version on every import**
File: `src/models/PracticeLog.ts:41-43`
```ts
if (mongoose.models.PracticeLog) {
  delete mongoose.models.PracticeLog;
}
```
This was added to fix hot-reload schema drift but runs in production builds as well. It should be gated behind `process.env.NODE_ENV === 'development'`.

**Issue: No input size guard on chat messages**
File: `src/app/api/chat/route.ts:66-70`
Messages are truncated to 40 entries but there is no per-message character limit. A 100,000-character message will cause an oversized request to the Anthropic API, producing a 400 with no graceful handling.

**Issue: Auth fallback makes extra DB queries on every request when JWT lacks userId**
Files: `src/lib/apiAuth.ts:46-65`, `src/lib/auth.ts:51-65`
When the JWT token lacks a valid `userId` (e.g., sessions minted before the field was added), both the `jwt` callback and `session` callback independently query MongoDB by email. This adds 2 extra DB round-trips per request for affected sessions.

---

### 4.5 Maintainability Risks

**Issue: Zero automated tests**
No test files exist anywhere in the repository. Complex logic in `retrieval.ts` (TF-IDF), `practiceStreak.ts` (streak calculation), `chatInsights.ts` (NLP), and `personalization.ts` (heuristics) is entirely untested.

**Issue: No CI/CD configuration**
No `.github/workflows`, no `Dockerfile`, no deployment config. The only operational artifact is `fix.bat` — a Windows batch script that wipes `.next` and reinstalls deps, suggesting manual local troubleshooting.

**Issue: Magic hex color strings throughout page components**
`src/app/dashboard/page.tsx` and `src/app/chat/page.tsx` use inline style objects with hardcoded hex values (`#242424`, `#3A3A3A`, `#C8A96E`) that bypass the Tailwind design tokens defined in `tailwind.config.ts`. This creates a split design system where changes require hunting through hundreds of inline styles.

---

## 5. Prioritized Recommendations

### Quick Wins (high impact, low effort)

**1. Revoke and rotate leaked API keys immediately**
- **Problem:** Live `ANTHROPIC_API_KEY` and `TAVILY_API_KEY` are present in `.env.local` in the working tree.
- **Why it matters:** Exposed keys can be exploited for unauthorized API spend within minutes.
- **Suggested solution:** Revoke both keys in the Anthropic and Tavily dashboards now. Rotate `NEXTAUTH_SECRET`. Verify `.env.local` is in `.gitignore`. Add `.env.example` with placeholder values.
- **Expected impact:** Eliminates immediate financial and security risk.

**2. Gate debug endpoints behind environment or auth checks**
- **Problem:** `/api/debug/auth` and `/api/debug/db` expose infrastructure details to anyone who knows the URL.
- **Why it matters:** Leaks egress IP, collection sizes, user alignment data; provides reconnaissance.
- **Suggested solution:** Add `if (process.env.NODE_ENV !== 'development') return NextResponse.json({error:'Not found'},{status:404})` at the top of both handlers.
- **Expected impact:** Eliminates a live information-disclosure vulnerability.

**3. Extract shared ReactMarkdown renderer into the existing `MessageBubble` component**
- **Problem:** Identical markdown config duplicated 3x in `src/app/chat/page.tsx`.
- **Why it matters:** Style changes require touching 3 locations; inconsistency is likely over time.
- **Suggested solution:** Move the `components` config into `src/components/MessageBubble.tsx` and use it throughout the chat page.
- **Expected impact:** Reduces `chat/page.tsx` by ~150 lines; single source of truth for message styling.

**4. Add `.env.example` and document Google OAuth setup in README**
- **Problem:** New developers cannot run the app without external research; `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXTAUTH_URL` are undocumented.
- **Suggested solution:** Add `.env.example` with all variables and comments. Expand README with OAuth redirect URI instructions.
- **Expected impact:** Onboarding time from hours to minutes.

**5. Extract duplicate `TEACHER_LABEL` and log-grouping logic to shared utilities**
- **Problem:** Same constant and grouping pattern duplicated across two dashboard routes.
- **Suggested solution:** Move `TEACHER_LABEL` to `src/lib/constants.ts`; extract a `groupLogsByTitle` helper.
- **Expected impact:** ~30 lines removed; consistent behavior across routes.

---

### Medium-Term Refactors

**6. Split `ChatPageInner` into focused sub-components and custom hooks**
- **Problem:** 1,484-line monolithic client component.
- **Why it matters:** Impossible to test; any change risks breaking unrelated features.
- **Suggested solution:** Extract `useVoiceCapture` hook, `useChatStream` hook, `ChatHistoryDrawer`, `VoiceChatInterface`, `TextChatInterface`. Target: no single file over 300 lines.
- **Expected impact:** Testable units; dramatically improved readability.

**7. Add per-message character limit and role validation on the chat API**
- **Problem:** No input size guard on `/api/chat`.
- **Suggested solution:** Add `MAX_MESSAGE_CHARS = 8000` per message; validate role is `"user"` or `"assistant"` only; return 400 if exceeded.
- **Expected impact:** Hardened API; prevents confusing Anthropic 400s from propagating.

**8. Move Reddit cache to a durable store; decouple scraping from the request path**
- **Problem:** In-process cache resets on deploy; live endpoint blocks 2.4+ seconds on miss.
- **Suggested solution:** Use a background cron job to periodically fetch and store Reddit data in MongoDB. The live endpoint becomes a fast DB read.
- **Expected impact:** Sub-100ms Insights page load; consistent data across instances.

**9. Gate `PracticeLog` cache deletion to development only**
- **Problem:** `delete mongoose.models.PracticeLog` runs unconditionally in production builds.
- **Suggested solution:** Wrap in `if (process.env.NODE_ENV === 'development')`.
- **Expected impact:** Removes a latent production risk; aligns with the other model patterns.

**10. Consolidate duplicate `extractJsonObject` and classification prompts**
- **Problem:** Identical JSON-parsing helper duplicated in `classifySession.ts` and the classify route.
- **Suggested solution:** Export `extractJsonObject` from `src/lib/chatInsights.ts`; import in both callers.
- **Expected impact:** Single fix point for parsing logic changes.

---

### Long-Term Architectural Changes

**11. Replace in-process TF-IDF with a vector database**
- **Problem:** TF-IDF on keyword overlap misses semantic matches (e.g., "impermanence" vs. "anicca"). Cold starts rebuild the index from scratch.
- **Why it matters:** Retrieval quality directly affects AI answer quality.
- **Suggested solution:** Embed scripture passages offline using Anthropic or OpenAI embeddings. Store in MongoDB Atlas Vector Search or Pinecone. Replace `retrievePassages` with a vector similarity call.
- **Expected impact:** Substantially better RAG results; eliminates cold-start rebuild cost.

**12. Introduce a service layer between routes and MongoDB models**
- **Problem:** Business logic is scattered across route handlers with no clear boundary; logic cannot be unit-tested without mocking the entire HTTP cycle.
- **Suggested solution:** Create `src/services/` with `ChatService`, `DashboardService`, `PracticeService`. Route handlers thin out to: auth check → parse input → call service → return JSON.
- **Expected impact:** Enables unit testing; makes routes trivially readable.

**13. Consolidate to a single MongoDB connection strategy**
- **Problem:** Two parallel connection pools (Mongoose + native MongoClient) double Atlas connection usage.
- **Suggested solution:** Use a single native `MongoClient` for both NextAuth adapter and application queries, or configure Mongoose's underlying connection to be shared.
- **Expected impact:** Halves Atlas connection pool usage; single health-check point.

**14. Add per-user rate limiting on LLM-touching endpoints**
- **Problem:** `/api/chat` and `/api/identify` make Anthropic API calls with no per-user quotas.
- **Why it matters:** A single user can generate unbounded API spend; no protection against abuse.
- **Suggested solution:** Use `@upstash/ratelimit` (Redis-backed). Apply limits: 50 chat requests/hour, 20 identify requests/hour.
- **Expected impact:** Cost predictability; abuse prevention.

---

## 6. Proposed Architecture Improvements

```mermaid
graph TB
    subgraph Client["Browser (React)"]
        LP[Landing Page]
        CP[Chat Page]
        DP[Dashboard Page]
        IP[Insights Page]
        MP[Meditate / Pray / Scripture pages]
    end

    subgraph NextJS["Next.js App Router (API Routes)"]
        Auth["/api/auth - NextAuth"]
        ChatAPI["/api/chat - streaming"]
        DashAPI["/api/dashboard/*"]
        InsightAPI["/api/insights/*"]
        PracticeAPI["/api/prayer-complete, meditate, scripture-complete"]

        subgraph ServiceLayer["Service Layer (new)"]
            CS[ChatService]
            DS[DashboardService]
            PS[PracticeService]
            IS[InsightService]
        end
    end

    subgraph External["External Services"]
        AnthropicAPI["Anthropic Claude API"]
        TavilyAPI["Tavily Search API"]
        VectorDB["Vector DB (Atlas / Pinecone)"]
        Redis["Redis (Upstash)"]
    end

    subgraph DB["MongoDB Atlas"]
        Users[("users")]
        Sessions[("chatSessions")]
        Logs[("practiceLogs")]
        Readings[("scriptureReadings")]
        Prayers[("prayerWall")]
    end

    CP-->ChatAPI
    DP-->DashAPI
    IP-->InsightAPI
    MP-->PracticeAPI

    ChatAPI-->CS
    DashAPI-->DS
    PracticeAPI-->PS
    InsightAPI-->IS

    CS-->AnthropicAPI
    CS-->TavilyAPI
    CS-->VectorDB
    DS-->Redis
    IS-->Redis

    CS-->DB
    DS-->DB
    PS-->DB
    IS-->DB

    Auth-->DB
```

### Module Boundary Improvements

- `src/services/` layer absorbs all business logic currently embedded in route handlers
- Route handlers thin out to: auth check + input parse + service call + response serialization
- `src/lib/` retains only pure utilities (retrieval, formatting, auth helpers, constants)
- Content management (prayers, scriptures) moves to DB-backed CMS or structured JSON + a build-time loader

### Reliability Improvements

- Redis-backed rate limiting on all LLM-touching endpoints
- Redis-backed Reddit cache (replaces ephemeral in-process object)
- Structured error types with correlation IDs logged to a centralized sink (Axiom, Datadog, Logtail)
- Background queue (Vercel Cron or BullMQ) for mood classification instead of fire-and-forget per request

### Scalability Considerations

- Stateless application tier scales horizontally; all state in MongoDB + Redis
- Vector DB for scripture retrieval decouples RAG quality from cold-start performance
- Streaming responses already correct; no change needed there

---

## 7. Deepening Opportunities

### Observability

Currently only `console.log`/`console.error`. No structured logging, metrics, or distributed tracing.

- **Structured logging:** Replace `console.error` with a JSON logger (Pino, Winston) emitting `level`, `request_id`, `user_id`, `route`, `duration_ms`, `error`. Enables aggregation in Datadog or Axiom.
- **Metrics:** Instrument `/api/chat` with `anthropic_tokens_used`, `tool_call_count`, `stream_duration_ms`. Instrument dashboard with `db_query_duration_ms`.
- **Error tracking:** Add Sentry or Highlight.io. The numerous `catch { /* ignore */ }` blocks are silent failure traps that Sentry would surface automatically.

### Testing Strategy

Currently zero tests. Recommended phased approach:

1. **Unit tests first (highest ROI):** `src/lib/practiceStreak.ts` (pure functions), `src/lib/chatInsights.ts` (NLP), `src/lib/personalization.ts` (heuristics), `src/lib/retrieval.ts` (TF-IDF). All are pure with no I/O dependencies and critical to dashboard data quality.
2. **Integration tests:** API route handlers using `next-test-api-route-handler` or `msw` to mock Anthropic/Tavily. Focus on `/api/chat` (tool dispatch) and `/api/dashboard/stats` (aggregate correctness).
3. **E2E tests:** Playwright for the critical user journey: sign in → start chat → send message → see response → check dashboard streak updates.

### CI/CD

No pipeline exists. Recommended starting point:

```yaml
# .github/workflows/ci.yml
on: [push, pull_request]
jobs:
  lint-typecheck:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci && npm run lint && npx tsc --noEmit
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci && npm test
```

Add Vercel preview deployments with environment variables injected from repository secrets.

### Developer Experience

- **`.env.example`** — already noted; the most critical DX gap.
- **Storybook** — with 20+ UI components and complex state combinations (monk moods, streaming states, auth gates), a component explorer would accelerate UI development.
- **Zod validation at DB boundaries** — lean query results are typed with manual `as` casts. Adding Zod schemas at the MongoDB response boundary would catch type drift at runtime.
- **`scripts/` directory** — the Reddit scraping and analysis Python scripts referenced in the README are absent from this working tree. They should be restored or the README updated.

### Documentation Gaps

- No API documentation (OpenAPI/Swagger) — especially important given the `X-Session-Id` streaming protocol in `/api/chat`
- No ADR (Architecture Decision Records) explaining why dual MongoDB connections, why TF-IDF over embeddings, why JWT strategy over database sessions
- No `CONTRIBUTING.md`
- No data model diagram showing collection relationships and foreign key equivalents
- Prayer and scripture content has no documented management workflow — today it requires code changes and a deployment

---

## 8. Demo-Focused Improvements

> These suggestions target a school project live demo: things that make the app look polished, work end-to-end without friction, and are easy to explain to an audience — not production hardening.

### Functionality

**Fix the chat error feedback loop**
The catch block in `/api/chat/route.ts` currently swallows all errors into a generic "_I could not finish_" message. Even for a demo this is bad: if the API key runs out of credits mid-presentation you won't know why. The catch block now partially distinguishes credit/auth errors (fixed in this session), but it should also log the raw error visibly in the browser console in development mode so debugging during the demo is instant.

**Add a `NEXTAUTH_SECRET` auto-generate fallback for dev**
Currently the app silently produces broken JWT cookies if `NEXTAUTH_SECRET` is missing. For a demo setup, auto-generate a dev-only fallback in `src/lib/auth.ts` so the app works out of the box with just an `ANTHROPIC_API_KEY`:
```ts
secret: nextAuthSecret ?? (process.env.NODE_ENV === "development" ? "dev-secret-not-for-production" : undefined),
```

**Add a `.env.example` file**
There is no `.env.example`. Anyone cloning the repo to run it locally must guess all required keys from the source code. Five minutes of work; high payoff for demo setup reliability.

**Prevent empty voice turns from hitting the API**
`runVoiceTurn` in `chat/page.tsx` guards against empty transcripts, but the Whisper-only path (line 622) can return an empty transcript silently. Add an explicit "nothing was recorded" message to `setSpeechError` when `audioBlob.size < 1024` so users know why nothing happened.

**Show a useful empty state on the Dashboard**
The Dashboard calls 13 DB queries; if the dev user has zero history every panel is blank. Add a short "Start a conversation in the Converse tab to see your practice stats here" prompt to each empty card — this makes the demo story clearer.

**Wire up the `fix.bat` file or delete it**
A Windows batch file (`fix.bat`) sits in the project root with no explanation. Delete it before the demo — it raises questions you don't want during a live Q&A.

---

### Code Maintainability

**Split `chat/page.tsx` (1,484 lines) into focused components**
This is the single biggest maintenance bottleneck. Extract these self-contained pieces:
- `VoiceModePanel` — all voice-specific state and JSX (lines ~489–757)
- `TextModePanel` — the conversation view and message list (lines ~1015–1237)
- `CharacterSelector` — the three-card scroll strip (lines ~1241–1292)
- `ChatHistoryDrawer` — the aside + overlay (lines ~859–986)

Each component is already self-contained in the file; splitting is a mechanical lift with no logic changes.

**Extract the shared `MarkdownMessage` component**
`ReactMarkdown` with identical `components` props is copy-pasted three times inside `chat/page.tsx`. Extract it to `src/components/MarkdownMessage.tsx`. One file, one change when styling needs updating.

**Deduplicate `TEACHER_LABEL` constant**
`"Bodhi"` (or equivalent label) is defined as a magic string in multiple modules. Put it in `src/lib/constants.ts` alongside `APP_NAME` which already exists.

**Deduplicate `extractJsonObject`**
The helper that strips markdown fences from a JSON string appears in at least two route handlers. Move it to `src/lib/utils.ts`.

**Remove the MongoDBAdapter when using Credentials-only (dev)**
In development with the dev sign-in, the MongoDB adapter is still wired up but never used for the credentials flow. Add a guard so the adapter is only instantiated when Google credentials are present — this removes one source of confusing startup warnings during demo setup.

---

### Code Quality

**Remove `debug: process.env.NODE_ENV === "development"` from NextAuth**
This flag (`src/lib/auth.ts` line 147) floods the dev console with internal NextAuth state on every request. It's helpful for initial debugging but makes the terminal noisy during a live demo where the audience can see the screen. Remove it or gate it behind an explicit `NEXTAUTH_DEBUG=true` env var.

**Replace `any`-typed `catch` blocks with typed error inspection**
Seventeen catch blocks across the codebase use bare `catch` or `catch (err)` with no type information. Adopt a shared `getErrorMessage(err: unknown): string` utility so error logging is consistent and the caught value is never accidentally passed to a typed context.

**Fix the `PracticeLog` double-write on retry**
`persistSession` in `/api/chat/route.ts` is called in the `finally` block unconditionally. If the stream errors after partial text is emitted, `PracticeLog.create()` still fires — logging a failed chat turn as a completed practice event. Gate `PracticeLog.create` on `assistantText.trim().length > 0` (already guarded) AND `toolsUsed` only if the round trip completed cleanly.

**Consistent async/void discipline**
Eighteen call sites use `void` to fire-and-forget async functions (correct), but eight others use bare `someAsyncFn()` without `void` or `await`, creating unhandled-promise-rejection risks. Run `eslint --rule '@typescript-eslint/no-floating-promises: error'` and fix the flagged sites.

---

### Usability (Developer / Setup)

**Add a health-check page at `/api/health`**
Returns JSON with: `{ anthropic: "ok"|"error", mongodb: "ok"|"error", tavily: "ok"|"error" }`. Three lines of ping logic per service. During a demo, opening `/api/health` before presenting confirms all integrations are live without opening browser devtools.

**Surface the model ID as a single constant**
`"claude-sonnet-4-6"` is hardcoded in four separate route files. Define it once in `src/lib/constants.ts`:
```ts
export const CHAT_MODEL = "claude-sonnet-4-6";
export const CLASSIFY_MODEL = "claude-haiku-4-5-20251001";
```
One file to update when a new model ships.

**Add a prefill `?question=` deep link to the Converse tab**
The deep link already works in the code (`searchParams.get("question")`). Document it in the README and use it in the demo: a link like `/chat?question=What+is+the+Four+Noble+Truths` opens the chat with a pre-filled question — great for demoing specific features without typing on stage.

**Make the dev sign-in button more visible**
Currently the "Dev" button in `AuthButton.tsx` is a small muted text button beside the Google button. For a demo where you repeatedly sign in and out, make it prominent in dev mode — a full-width "Sign in as Dev User" button with a distinct color that can't be confused for the Google button.

---

### UI / UX

**Add toast notifications for actions**
Completing a prayer, finishing a meditation, or saving a scripture reading produces no visible feedback. Users can't tell if the action succeeded. A lightweight toast (a fixed bottom banner that auto-dismisses after 3 seconds) on success makes the feature feel real. No library needed — a single `useToast` hook with a `useState` + `setTimeout` is enough.

**Show a typing cursor during the thinking state**
In text mode, the thinking state (`isLoading && !isStreaming`) shows three bouncing dots. Once streaming starts the cursor appears. But there's a noticeable blank flash between the dots disappearing and the first token arriving. Keeping the dots visible until the first delta arrives (don't hide them on `isStreaming = true`, hide them on `assistantText.length > 0`) eliminates the visual glitch.

**Voice mode: show a countdown during recording**
The voice button says "Listening…" but nothing indicates how long recording will run. Add a simple countdown ring or progress bar (5 seconds in the Whisper-only path, unlimited in the SpeechRecognition path). This removes the demo awkwardness of users not knowing when to stop talking.

**Smooth the character-selector scroll on mobile**
The three character cards in voice mode use `min-w-max` on the flex container, which overflows on narrow screens. Add `scroll-snap-type: x mandatory` and `scroll-snap-align: start` to the container and cards for a tactile swipe experience on phones.

**Add a subtle welcome animation on first load**
`GREETING` ("Welcome. I'm Bodhi…") appears instantly. A simple fade-in over 400 ms (`animate-fade-in` is already defined in the CSS) and a 300 ms typing delay before the greeting text renders gives the impression of a "live" AI presence — useful in a demo context.

**Distinguish streaming text visually from completed text**
The blinking cursor appears while streaming, but streamed and finalized messages look identical. Adding a very subtle left border (`border-l-2 border-[#C8A96E]/30`) to assistant messages would visually separate them from user messages without breaking the dark theme.

**Fix the empty voice-mode response box**
When the voice mode is first opened, the assistant box shows "I am listening with compassion." regardless of which character is selected. Use each character's actual opening line (one short sentence per character) so the card feels live from the first frame. Example: Bodhidharma's box could default to "What do you actually want to know?" — fits the character and surprises the audience.
