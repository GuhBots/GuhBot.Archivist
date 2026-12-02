import type Database from "better-sqlite3";
import type { Actor, ArchivistContext } from "./context.js";
import { localDateTime } from "./dates.js";
import { ArchivistError } from "./errors.js";
import { nameAt } from "./history.js";
import { openForActor } from "./records.js";

/**
 * Who added the most records to an archive, all time and in one month.
 * Every record already stores the Discord ID of the contributor who created
 * it and when, so the leaderboard records nothing of its own. Only records
 * that still exist count. Deleting a record, or merging a character into
 * another, takes it off its adder's count. Months follow the archive's
 * timezone, as the heatmap's days do, so everyone sees the same board.
 */

export const LEADERBOARD_KINDS = [
  "all",
  "artifact",
  "event",
  "character",
  "account",
  "place",
  "request",
] as const;
export type LeaderboardKind = (typeof LEADERBOARD_KINDS)[number];

/** Which count ranks the board: the chosen month's, or all time. */
export const LEADERBOARD_PERIODS = ["all", "month"] as const;
export type LeaderboardPeriod = (typeof LEADERBOARD_PERIODS)[number];

export const DEFAULT_LEADERBOARD_LIMIT = 10;
export const MAX_LEADERBOARD_LIMIT = 50;

/** The tables each kind counts. Places are servers and channels, as the left column lists them. */
const TABLES: Record<Exclude<LeaderboardKind, "all">, readonly string[]> = {
  artifact: ["artifacts"],
  event: ["events"],
  character: ["characters"],
  account: ["accounts"],
  place: ["servers", "channels"],
  request: ["research_requests"],
};

/** Creators that are Discord user IDs. Rows Archivist writes itself carry `archivist` instead. */
const DISCORD_USER = /^\d{1,20}$/;

export interface LeaderboardEntry {
  /**
   * The rank by the ranked period's count. Contributors with the same count
   * share a rank and the next rank is skipped, as in 1, 2, 2, 4. Null when
   * they added nothing in that period.
   */
  rank: number | null;
  userId: string;
  /**
   * The latest name of the archive account with this Discord ID, else the
   * name they last signed in to the website with, else null.
   */
  name: string | null;
  /** That archive account's latest avatar, served from the archive's media. */
  avatarMediaId: string | null;
  /** Their Discord avatar from their latest website sign-in, when no archive account has one. */
  avatarUrl: string | null;
  accountId: string | null;
  /** The character the archive account belongs to. */
  character: { id: string; knownName: string } | null;
  /** Records they added in the chosen month. */
  month: number;
  allTime: number;
}

export interface Leaderboard {
  kind: LeaderboardKind;
  period: LeaderboardPeriod;
  /** The month the `month` counts cover, as `YYYY-MM` in the archive's timezone. */
  month: string;
  /** This month in the archive's timezone. */
  currentMonth: string;
  /** The month of the earliest counted record, or null when there is none. */
  firstMonth: string | null;
  timezone: string;
  totals: {
    /** Records added in the chosen month. */
    month: number;
    allTime: number;
    /** Contributors with at least one record in the ranked period. */
    contributors: number;
  };
  /** The top of the ranked period, best first. */
  entries: LeaderboardEntry[];
  /** The contributor asking, ranked or not. */
  you: LeaderboardEntry;
}

export interface LeaderboardInput {
  archiveId: unknown;
  kind?: unknown;
  period?: unknown;
  month?: unknown;
  limit?: unknown;
}

function invalid(field: string, message: string): ArchivistError {
  return new ArchivistError("invalid_input", message, { field });
}

function choice<T extends string>(
  field: string,
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  if (value === undefined || value === "") return fallback;
  if (!allowed.includes(value as T)) {
    throw invalid(field, `${field} must be one of ${allowed.join(", ")}.`);
  }
  return value as T;
}

function monthValue(value: unknown, fallback: string): string {
  if (value === undefined || value === "") return fallback;
  if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) {
    throw invalid("month", "Give a month such as 2026-11.");
  }
  return value;
}

function limitValue(value: unknown): number {
  if (value === undefined || value === "") return DEFAULT_LEADERBOARD_LIMIT;
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LEADERBOARD_LIMIT) {
    throw invalid("limit", `limit must be a whole number from 1 to ${MAX_LEADERBOARD_LIMIT}.`);
  }
  return limit;
}

/** The month an instant falls in for the archive, as `YYYY-MM`. */
function monthOf(instantMs: number, timeZone: string): string {
  return localDateTime(instantMs, timeZone).slice(0, 7);
}

type Contributor = Omit<LeaderboardEntry, "rank" | "month" | "allTime">;

/**
 * Names a contributor. The archive's own account record comes first, since
 * it is what the archive's pages show. The website session is a fallback
 * for contributors no account names, and lasts only as long as the session.
 */
function describe(context: ArchivistContext, db: Database.Database, userId: string): Contributor {
  const account = db
    .prepare(
      `SELECT a.id, a.label, c.id AS characterId, c.known_name AS knownName
       FROM accounts a LEFT JOIN characters c ON c.id = a.character_id
       WHERE a.discord_id = ?`,
    )
    .get(userId) as
    { id: string; label: string; characterId: string | null; knownName: string | null } | undefined;
  const session = context.botDb
    .prepare(
      `SELECT display_name AS name, avatar_url AS avatarUrl FROM archivist_sessions
       WHERE discord_user_id = ? ORDER BY created_ms DESC LIMIT 1`,
    )
    .get(userId) as { name: string | null; avatarUrl: string | null } | undefined;
  const avatar = account
    ? (db
        .prepare(
          `SELECT v.media_id AS mediaId FROM account_avatars v
           LEFT JOIN date_values d ON d.id = v.observed_date_id
           WHERE v.account_id = ?
           ORDER BY d.archive_day IS NULL, d.archive_day DESC, coalesce(d.instant_ms, 0) DESC, v.id DESC
           LIMIT 1`,
        )
        .get(account.id) as { mediaId: string } | undefined)
    : undefined;
  return {
    userId,
    name: account ? (nameAt(db, "account", account.id) ?? account.label) : (session?.name ?? null),
    avatarMediaId: avatar?.mediaId ?? null,
    avatarUrl: avatar ? null : (session?.avatarUrl ?? null),
    accountId: account?.id ?? null,
    character:
      account?.characterId && account.knownName
        ? { id: account.characterId, knownName: account.knownName }
        : null,
  };
}

export function leaderboard(
  context: ArchivistContext,
  actor: Actor,
  input: LeaderboardInput,
): Leaderboard {
  const kind = choice("kind", input.kind, LEADERBOARD_KINDS, "artifact");
  const period = choice("period", input.period, LEADERBOARD_PERIODS, "all");
  const limit = limitValue(input.limit);
  const { store, details } = openForActor(context, actor, input.archiveId);
  const timezone = details.timezone;
  const currentMonth = monthOf(context.now().getTime(), timezone);
  const month = monthValue(input.month, currentMonth);

  const tables = kind === "all" ? Object.values(TABLES).flat() : TABLES[kind];
  const counts = new Map<string, { month: number; allTime: number }>();
  let earliest: number | null = null;
  for (const table of tables) {
    const rows = store.db
      .prepare(`SELECT created_by AS userId, created_at AS createdAt FROM ${table}`)
      .all() as { userId: string; createdAt: string }[];
    for (const row of rows) {
      if (!DISCORD_USER.test(row.userId)) continue;
      const count = counts.get(row.userId) ?? { month: 0, allTime: 0 };
      count.allTime += 1;
      const createdMs = Date.parse(row.createdAt);
      if (Number.isFinite(createdMs)) {
        if (monthOf(createdMs, timezone) === month) count.month += 1;
        if (earliest === null || createdMs < earliest) earliest = createdMs;
      }
      counts.set(row.userId, count);
    }
  }

  const ranked = period === "month" ? "month" : "allTime";
  const other = period === "month" ? "allTime" : "month";
  const contributors = [...counts]
    .filter(([, count]) => count[ranked] > 0)
    .map(([userId, count]) => ({ ...describe(context, store.db, userId), ...count }));
  // Ties keep one rank. Within a tie, the other period's count and then the name decide the order.
  contributors.sort(
    (a, b) =>
      b[ranked] - a[ranked] ||
      b[other] - a[other] ||
      (a.name ?? "￿").localeCompare(b.name ?? "￿", undefined, { sensitivity: "base" }) ||
      a.userId.localeCompare(b.userId),
  );
  const entries: LeaderboardEntry[] = [];
  for (const [index, contributor] of contributors.entries()) {
    const previous = entries[index - 1];
    const rank = previous && previous[ranked] === contributor[ranked] ? previous.rank : index + 1;
    entries.push({ ...contributor, rank });
  }

  const you =
    entries.find((entry) => entry.userId === actor.userId) ??
    ({
      ...describe(context, store.db, actor.userId),
      ...(counts.get(actor.userId) ?? { month: 0, allTime: 0 }),
      rank: null,
    } satisfies LeaderboardEntry);
  let monthTotal = 0;
  let allTimeTotal = 0;
  for (const count of counts.values()) {
    monthTotal += count.month;
    allTimeTotal += count.allTime;
  }
  return {
    kind,
    period,
    month,
    currentMonth,
    firstMonth: earliest === null ? null : monthOf(earliest, timezone),
    timezone,
    totals: { month: monthTotal, allTime: allTimeTotal, contributors: entries.length },
    entries: entries.slice(0, limit),
    you,
  };
}
