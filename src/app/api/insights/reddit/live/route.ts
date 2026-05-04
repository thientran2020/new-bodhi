import { NextRequest, NextResponse } from "next/server";
import { fetchAllSubreddits } from "@/lib/redditFetcher";
import {
  classifyAll,
  buildStats,
  type ClassifiedPost,
  type RedditLiveStats,
} from "@/lib/redditClassifier";

/* ------------------------------------------------------------------ */
/*  In-memory cache (one entry per time range)                         */
/* ------------------------------------------------------------------ */

interface CacheEntry {
  stats: RedditLiveStats;
  posts: ClassifiedPost[];
  timestamp: number;
}

const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
// Partial so cache[range] is CacheEntry | undefined — avoids type-guard narrowing to `never`
const cache: Partial<Record<"24h" | "7d" | "30d", CacheEntry>> = {};

/* ------------------------------------------------------------------ */
/*  GET /api/insights/reddit/live?range=7d                             */
/* ------------------------------------------------------------------ */

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const range = (searchParams.get("range") ?? "7d") as "24h" | "7d" | "30d";

  if (!["24h", "7d", "30d"].includes(range)) {
    return NextResponse.json({ error: "Invalid range" }, { status: 400 });
  }

  // Read once — type is CacheEntry | undefined throughout
  const entry = cache[range];

  // Compound condition (not a type guard) keeps `entry` as CacheEntry | undefined after this block
  if (entry && Date.now() - entry.timestamp < CACHE_TTL_MS) {
    return NextResponse.json(entry.stats);
  }

  try {
    const posts = await fetchAllSubreddits(range);
    const classified = classifyAll(posts);
    // `entry` may be a stale CacheEntry — use its posts for trend comparison if present
    const stats = buildStats(classified, range, entry?.posts);

    cache[range] = { stats, posts: classified, timestamp: Date.now() };

    return NextResponse.json(stats);
  } catch (err) {
    console.error("Reddit live insights error:", err);
    if (entry) {
      return NextResponse.json({ ...entry.stats, _stale: true });
    }
    return NextResponse.json(
      { error: "Failed to fetch Reddit data" },
      { status: 502 }
    );
  }
}
