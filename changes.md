# Session Change Log

Changes made to the codebase during the onboarding/debug session.

---

## 1. Dev Sign-In (bypass Google OAuth in development)

**Problem:** Running the app locally required Google OAuth credentials, blocking quick setup and testing.

**Files changed:**
- `src/lib/auth.ts` — added a `CredentialsProvider` (id: `"dev"`) that is registered only when `NODE_ENV === "development"` or `ENABLE_DEV_AUTH === "true"`. It signs in as a fixed dev user (`dev@localhost`, id `000000000000000000000001`) and upserts that user into MongoDB in the background so all features work.
- `src/components/auth/AuthButton.tsx` — added a small "Dev" button next to the Google button, visible only in dev/Docker mode.
- `src/components/auth/AuthGate.tsx` — added a "Dev Sign In" button to the full-page auth gate, same visibility condition.

**How to use:** Click the **Dev Sign In** button on the login screen. No Google credentials needed.

---

## 2. Dev Sign-In Performance Fix

**Problem:** Clicking "Dev Sign In" was slow because two sequential MongoDB operations were awaited before the sign-in response was sent.

**Files changed:**
- `src/lib/auth.ts`
  - `authorize()`: the MongoDB upsert is now fire-and-forget (`void (async () => { ... })()`). The function returns the dev user object immediately.
  - `events.signIn`: added an early return for `dev@localhost` to skip the redundant `lastActiveDate` update that also hit MongoDB.

---

## 3. Fixed Broken Chat (invalid model ID)

**Problem:** Every chat message — both text and voice — returned *"I could not finish that reply. Please try again."* The Anthropic API was rejecting the model ID `claude-sonnet-4-20250514`, which does not exist.

**Files changed** (all occurrences replaced with `claude-sonnet-4-6`):
- `src/app/api/chat/route.ts` (2 occurrences — pass 1 and pass 2 of the streaming loop)
- `src/app/api/identify/route.ts`
- `src/app/api/insights/bodhi-chat/classify/route.ts`
- `src/app/api/dashboard/journey-summary/route.ts`

Note: `src/lib/classifySession.ts` already used the correct `claude-haiku-4-5-20251001` and was not changed.

---

## 4. Improved Chat Error Messages

**Problem:** All API failures — including a depleted API credit balance — showed the same generic fallback message with no actionable information.

**Files changed:**
- `src/app/api/chat/route.ts` — the stream catch block now distinguishes three specific error cases:
  - HTTP 400 with "credit balance" in the message → prompts the user to add credits at `console.anthropic.com`
  - HTTP 401 → flags the API key as invalid
  - HTTP 503/529 → tells the user the service is temporarily overloaded

---

## 5. Docker Support

**Problem:** Running the app required local Node.js, npm, and a running MongoDB instance — significant setup friction.

**New files:**
- `Dockerfile` — multi-stage build (deps → builder → minimal Alpine runner). Uses Next.js standalone output so the final image contains only what is needed to run the server (~200 MB vs ~1 GB).
- `docker-compose.yml` — runs the app container alongside a MongoDB container. Reads API keys from `.env.local` via `env_file:`, then overrides `MONGODB_URI` (localhost → the `mongo` service) and sets `NEXTAUTH_URL`.
- `.dockerignore` — excludes `node_modules/`, `.next/`, and `.env.local` from the build context so secrets are never baked into the image.

**Existing files changed:**
- `next.config.mjs` — added `output: "standalone"` required by the multi-stage Dockerfile.

**How to run:**
```bash
docker compose up --build
```

---

## 6. Fixed TypeScript Build Error (blocked Docker build)

**Problem:** `docker compose up --build` failed with exit code 1. `npm run build` reported:

```
Type error: Property 'posts' does not exist on type 'never'.
src/app/api/insights/reddit/live/route.ts:53
```

**Root cause:** `cache` was typed as `Record<string, CacheEntry>`, making `cache[range]` appear non-nullable to TypeScript. The `isFresh` type guard (`entry is CacheEntry`) applied to a `CacheEntry` value narrows the false branch to `never`. After the early `return` in the true branch, TypeScript carried that `never` narrowing to all subsequent reads of `cache[range]` in the same scope.

**Files changed:**
- `src/app/api/insights/reddit/live/route.ts`
  - Changed `cache` type to `Partial<Record<"24h" | "7d" | "30d", CacheEntry>>` so `cache[range]` is `CacheEntry | undefined`.
  - Removed the `isFresh` type guard function.
  - Replaced the guard call with a plain compound condition (`entry && Date.now() - entry.timestamp < CACHE_TTL_MS`) which does not narrow `entry` to `never` in the false path.
  - Used `entry?.posts` for the stale-data trend comparison.

---

## 7. Dev Sign-In in Docker

**Problem:** After Docker support was added, the Dev Sign In button did not appear. Docker runs Next.js in production mode (`NODE_ENV=production`), so the `NODE_ENV === "development"` condition compiled to `false` in the client bundle.

**Root cause:** `NEXT_PUBLIC_*` env vars are inlined into the JS bundle at `next build` time. The button condition relied on `NODE_ENV === "development"`, which is always `false` in a production build regardless of runtime environment variables.

**Files changed:**
- `src/lib/auth.ts` — condition changed to `NODE_ENV === "development" || ENABLE_DEV_AUTH === "true"`. `ENABLE_DEV_AUTH` is a plain runtime env var read server-side.
- `src/components/auth/AuthButton.tsx` — condition changed to `NODE_ENV === "development" || NEXT_PUBLIC_DEV_AUTH === "true"`.
- `src/components/auth/AuthGate.tsx` — same change as AuthButton.
- `Dockerfile` — added `ARG NEXT_PUBLIC_DEV_AUTH=true` and `ENV NEXT_PUBLIC_DEV_AUTH=$NEXT_PUBLIC_DEV_AUTH` in the builder stage so the value is baked into the client bundle during `npm run build`.
- `docker-compose.yml` — added `ENABLE_DEV_AUTH: "true"` to the runtime `environment` block for the server-side provider registration.

Local `npm run dev` continues to work unchanged via the `NODE_ENV === "development"` fallback.

---

## 8. README Rewrite

**Files changed:**
- `README.md` — restructured with Docker as the primary "Getting Started" path. Added:
  - Step-by-step Docker Desktop installation instructions for macOS, Windows, and Linux
  - `.env.local` setup with explanation of each required key and where to obtain it
  - `docker compose up --build` quickstart
  - Commands for stopping, wiping data, and rebuilding after code changes
  - Local Node.js dev kept as Option 2 for hot-reload workflows
