/**
 * The website's calls to its own server. Paths are relative to the base
 * path the server put in the page's <base> tag, such as /archivist. Errors
 * arrive as `{code, message, details}` and become `ApiError`s.
 */

export type { ArchiveDetails } from "../../server/src/archivist/archives.js";
export type { ArtifactDetails } from "../../server/src/archivist/artifacts.js";
export type { GapCard } from "../../server/src/archivist/board.js";
export type {
  CharacterSummary,
  CharacterView,
  EntityView,
  PlaceSummary,
} from "../../server/src/archivist/entity-views.js";
export type { EventDetails } from "../../server/src/archivist/events.js";
export type { HistoryEntry, Picture } from "../../server/src/archivist/history.js";
export type { Leaderboard, LeaderboardEntry } from "../../server/src/archivist/leaderboard.js";
export type { MergePreview } from "../../server/src/archivist/merge.js";
export type {
  ArtifactPage,
  ArtifactSummary,
  EventPage,
} from "../../server/src/archivist/queries.js";
export type { RequestDetails } from "../../server/src/archivist/requests.js";
export type {
  DayCounts,
  GraphView,
  TimelineLane,
  TimelineView,
} from "../../server/src/archivist/views.js";

/** The path the website lives under, without a trailing slash, such as `/archivist` or an empty string. */
export const BASE = new URL(document.baseURI).pathname.replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type QueryValue =
  string | number | boolean | null | undefined | readonly (string | number)[];

/** A query string from values; empty values and empty lists are left out, lists repeat the name. */
export function query(values: Record<string, QueryValue>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined || value === null || value === "" || value === false) continue;
    for (const item of Array.isArray(value) ? value : [value]) params.append(name, String(item));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** The window event `api` sends when the service says the session ended or lost access. */
export const ACCESS_ENDED = "archivist:access-ended";

export interface CallOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  json?: unknown;
  form?: FormData;
  signal?: AbortSignal;
}

export async function api<T>(path: string, options: CallOptions = {}): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  let body: BodyInit | undefined;
  if (options.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(options.json);
  } else if (options.form) {
    body = options.form;
  }
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method: options.method ?? "GET",
      headers,
      body,
      credentials: "same-origin",
      signal: options.signal,
    });
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError(
      0,
      "offline",
      "The website could not be reached. Check that it is still running.",
      {},
    );
  }
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as {
    code?: string;
    message?: string;
    details?: Record<string, unknown>;
  } | null;
  if (!response.ok) {
    // A session ends when its user leaves every whitelist. The app then shows why, wherever it was.
    const ended =
      data?.code === "no_session"
        ? "signed-out"
        : data?.details?.reason === "not_admitted"
          ? "not-admitted"
          : null;
    if (ended) window.dispatchEvent(new CustomEvent(ACCESS_ENDED, { detail: ended }));
    throw new ApiError(
      response.status,
      data?.code ?? "unknown",
      data?.message ?? `The website answered ${response.status}.`,
      data?.details ?? {},
    );
  }
  return data as T;
}

/** Where an archive's file streams from. Previews exist only for still images. */
export function mediaUrl(archiveId: string, mediaId: string, preview = false): string {
  return `${BASE}/api/archives/${archiveId}/media/${mediaId}${preview ? "/preview" : ""}`;
}

export const signInUrl = `${BASE}/auth/discord`;
