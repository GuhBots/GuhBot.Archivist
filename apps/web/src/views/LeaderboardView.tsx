import { useEffect, useState } from "react";
import { api, type Leaderboard, type LeaderboardEntry, query } from "../api.js";
import { MONTHS, MONTHS_LONG } from "../format.js";
import { characterPath, navigate } from "../router.js";
import { loadLocal, saveLocal, useArchive } from "../state.js";
import { Avatar, ErrorNote } from "../ui.js";
import { ViewFrame } from "./ViewFrame.js";

/**
 * Who added the most to the archive, as a leaderboard: the top ten, then the
 * viewer's own row when they are further down. Every row shows the count
 * for the chosen month and for all time, and either one ranks the board.
 * Counts come from who created each record that still exists.
 */

type Kind = Leaderboard["kind"];
type Period = Leaderboard["period"];

const TOP = 10;
const STORAGE_KEY = "archivist:leaderboard";

const KINDS: { kind: Kind; label: string; noun: string }[] = [
  { kind: "artifact", label: "Artifacts", noun: "artifacts" },
  { kind: "event", label: "Events", noun: "events" },
  { kind: "character", label: "Characters", noun: "characters" },
  { kind: "account", label: "Accounts", noun: "accounts" },
  { kind: "place", label: "Places", noun: "servers and channels" },
  { kind: "request", label: "Missing media", noun: "missing-media requests" },
  { kind: "all", label: "Everything", noun: "records" },
];

/** `2026-11` as `November 2026`. */
function monthName(month: string): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return `${MONTHS_LONG[number - 1]} ${year}`;
}

/** The board this browser showed last. Values from an older version of the page are ignored. */
function loadSaved(): { kind?: Kind; period?: Period } {
  const saved = loadLocal<{ kind?: unknown; period?: unknown }>(STORAGE_KEY, {});
  return {
    kind: KINDS.some((item) => item.kind === saved.kind) ? (saved.kind as Kind) : undefined,
    period: saved.period === "all" || saved.period === "month" ? saved.period : undefined,
  };
}

/** `2026-11` as `Nov 2026`, for the column header. */
function shortMonthName(month: string): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return `${MONTHS[number - 1]} ${year}`;
}

function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  const date = new Date(Date.UTC(year, number - 1 + by, 1));
  return date.toISOString().slice(0, 7);
}

export function LeaderboardView() {
  const { archive, me, revision } = useArchive();
  const [kind, setKind] = useState<Kind>(() => loadSaved().kind ?? "artifact");
  const [period, setPeriod] = useState<Period>(() => loadSaved().period ?? "all");
  /** Null means the archive's current month, which the server decides. */
  const [month, setMonth] = useState<string | null>(null);
  const [board, setBoard] = useState<Leaderboard | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const controller = new AbortController();
    api<Leaderboard>(
      `/api/archives/${archive.archiveId}/leaderboard${query({ kind, period, month: month ?? undefined, limit: TOP })}`,
      { signal: controller.signal },
    )
      .then((data) => {
        setBoard(data);
        setError(null);
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure);
      });
    return () => controller.abort();
  }, [archive.archiveId, kind, period, month, revision]);

  const remember = (next: { kind?: Kind; period?: Period }) =>
    saveLocal(STORAGE_KEY, { kind, period, ...next });
  const shown = board?.month ?? month;
  const noun = KINDS.find((item) => item.kind === kind)!.noun;

  return (
    <ViewFrame
      label="Leaderboard"
      head={
        <>
          <h1>Leaderboard</h1>
          <span className="meta">
            Who added the most {noun}, by Discord account.
            {board
              ? ` ${board.totals.month} added in ${monthName(board.month)}, ${board.totals.allTime} all time. Records deleted since are not counted. Months follow the archive's timezone, ${board.timezone}.`
              : null}
          </span>
        </>
      }
      tray={
        <>
          <span className="label">Rank by</span>
          <div className="seg" role="group" aria-label="Rank by">
            {(
              [
                ["all", "All time"],
                ["month", "Month"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                className="btn"
                type="button"
                aria-pressed={period === value}
                onClick={() => {
                  setPeriod(value);
                  remember({ period: value });
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="sep" />
          <span className="label">Month</span>
          <div className="seg" role="group" aria-label="Month">
            <button
              className="btn"
              type="button"
              aria-label="Previous month"
              disabled={!board || !board.firstMonth || board.month <= board.firstMonth}
              onClick={() => board && setMonth(shiftMonth(board.month, -1))}
            >
              ‹
            </button>
            <button
              className="btn"
              type="button"
              title="Back to this month"
              disabled={!board || board.month === board.currentMonth}
              onClick={() => setMonth(null)}
            >
              {shown ? monthName(shown) : "This month"}
            </button>
            <button
              className="btn"
              type="button"
              aria-label="Next month"
              disabled={!board || board.month >= board.currentMonth}
              onClick={() => board && setMonth(shiftMonth(board.month, 1))}
            >
              ›
            </button>
          </div>
          <span className="sep" />
          <label className="label" htmlFor="leaderboard-kind">
            Added
          </label>
          <select
            id="leaderboard-kind"
            className="btn"
            value={kind}
            onChange={(event) => {
              const next = event.target.value as Kind;
              setKind(next);
              remember({ kind: next });
            }}
          >
            {KINDS.map((item) => (
              <option key={item.kind} value={item.kind}>
                {item.label}
              </option>
            ))}
          </select>
        </>
      }
    >
      <ErrorNote error={error} />
      {board ? <Board board={board} noun={noun} viewerId={me.user.id} /> : null}
    </ViewFrame>
  );
}

function Board(props: { board: Leaderboard; noun: string; viewerId: string }) {
  const { board } = props;
  const monthLabel = monthName(board.month);
  const youShown = board.entries.some((entry) => entry.userId === board.you.userId);
  const sortedBy = board.period === "month" ? "month" : "all";
  const empty =
    board.entries.length === 0
      ? board.period === "month"
        ? `Nobody has added any ${props.noun} in ${monthLabel} yet.`
        : `Nobody has added any ${props.noun} yet.`
      : null;
  return (
    <div className="leaderboard-wrap">
      <table className="leaderboard">
        <caption className="visually-hidden">
          {board.period === "month"
            ? `Ranked by ${props.noun} added in ${monthLabel}`
            : `Ranked by ${props.noun} added all time`}
        </caption>
        <thead>
          <tr>
            <th scope="col" className="rank">
              #
            </th>
            <th scope="col">Discord account</th>
            <th scope="col">Character</th>
            <th
              scope="col"
              className="count"
              aria-sort={sortedBy === "month" ? "descending" : undefined}
            >
              <abbr title={monthLabel}>{shortMonthName(board.month)}</abbr>
            </th>
            <th
              scope="col"
              className="count"
              aria-sort={sortedBy === "all" ? "descending" : undefined}
            >
              All time
            </th>
          </tr>
        </thead>
        <tbody>
          {board.entries.map((entry) => (
            <Row key={entry.userId} entry={entry} isYou={entry.userId === props.viewerId} />
          ))}
          {empty ? (
            <tr className="empty-row">
              <td colSpan={5}>{empty}</td>
            </tr>
          ) : null}
        </tbody>
        {youShown ? null : (
          <tfoot>
            <tr className="gap" aria-hidden="true">
              <td colSpan={5}>⋯</td>
            </tr>
            <Row entry={board.you} isYou />
          </tfoot>
        )}
      </table>
      <p className="hint leaderboard-note">
        {board.totals.contributors === 1
          ? "1 contributor ranked."
          : `${board.totals.contributors} contributors ranked.`}{" "}
        {youShown || board.you.rank !== null
          ? null
          : board.period === "month"
            ? `You have not added any ${props.noun} in ${monthLabel}.`
            : `You have not added any ${props.noun} yet.`}
      </p>
    </div>
  );
}

function Row(props: { entry: LeaderboardEntry; isYou: boolean }) {
  const { archive } = useArchive();
  const { entry } = props;
  const name = entry.name ?? "Unknown account";
  const medal = entry.rank !== null && entry.rank <= 3 ? `medal-${entry.rank}` : "";
  return (
    <tr className={props.isYou ? "you" : undefined}>
      <td className="rank">
        <span className={`rank-badge ${medal}`}>{entry.rank ?? "–"}</span>
      </td>
      <td>
        <span className="who">
          {entry.avatarMediaId ? (
            <Avatar
              archiveId={archive.archiveId}
              picture={{ mediaId: entry.avatarMediaId }}
              name={name}
              size="sm"
            />
          ) : entry.avatarUrl ? (
            <span className="av sm">
              <img src={entry.avatarUrl} alt="" loading="lazy" />
            </span>
          ) : (
            <Avatar archiveId={archive.archiveId} picture={null} name={name} size="sm" />
          )}
          <span className="who-text">
            <span className="nm">
              {name}
              {props.isYou ? <span className="you-tag">You</span> : null}
            </span>
            <small title="Discord user ID">{entry.userId}</small>
          </span>
        </span>
      </td>
      <td>
        {entry.character ? (
          <button
            className="linkish"
            type="button"
            onClick={() => navigate(characterPath(archive.archiveId, entry.character!.id))}
          >
            {entry.character.knownName}
          </button>
        ) : (
          <span
            className="hint"
            title={
              entry.accountId
                ? "Their account in this archive is not linked to a character"
                : "No account in this archive has this Discord ID"
            }
          >
            {entry.accountId ? "No character" : "No account"}
          </span>
        )}
      </td>
      <td className="count">{entry.month}</td>
      <td className="count">{entry.allTime}</td>
    </tr>
  );
}
