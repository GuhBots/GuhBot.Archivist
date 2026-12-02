import assert from "node:assert/strict";
import { join } from "node:path";
import { after, test, type TestContext } from "node:test";
import { createArchive } from "../../../src/archivist/archives.js";
import { createArtifact } from "../../../src/archivist/artifacts.js";
import type { Actor, ArchivistContext } from "../../../src/archivist/context.js";
import {
  createAccount,
  createChannel,
  createCharacter,
  createServer,
  deleteEntity,
} from "../../../src/archivist/entities.js";
import { ArchivistError, type ErrorCode } from "../../../src/archivist/errors.js";
import { createEvent } from "../../../src/archivist/events.js";
import { type Leaderboard, leaderboard } from "../../../src/archivist/leaderboard.js";
import { createStagingFolder, stageMedia } from "../../../src/archivist/media.js";
import { addMember } from "../../../src/archivist/members.js";
import { closeMetadataReader } from "../../../src/archivist/metadata.js";
import { createRequest } from "../../../src/archivist/requests.js";
import { createSession } from "../../../src/archivist/web/sessions.js";
import { makeArchivist, MEMBER, NOW, OTHER, OWNER } from "../helpers/context.js";
import { closeFixtureWriter, writeImage } from "../helpers/media.js";

after(async () => {
  await closeMetadataReader();
  await closeFixtureWriter();
});

function fails(code: ErrorCode) {
  return (error: unknown) => error instanceof ArchivistError && error.code === code;
}

/** Runs `action` as if it happened at `iso`, then puts the clock back. */
function at<T>(context: ArchivistContext, iso: string, action: () => T): T {
  const now = context.now;
  context.now = () => new Date(iso);
  try {
    return action();
  } finally {
    context.now = now;
  }
}

/** Rows as `userId: rank/month/allTime`, which reads more easily in a failed assertion. */
function rows(board: Leaderboard): string[] {
  return board.entries.map(
    (entry) => `${entry.userId}: ${entry.rank}/${entry.month}/${entry.allTime}`,
  );
}

/**
 * An archive in the default America/Toronto timezone, where the clock reads
 * 2026-11-23. The member added two characters in October. The other
 * contributor added one at 2026-11-01T03:00Z, still October 31 in Toronto,
 * and two in November. The owner added one in November.
 */
function world(t: TestContext) {
  const { context } = makeArchivist(t);
  const { archiveId } = createArchive(context, OWNER, { name: "Hangout" });
  addMember(context, OWNER, { archiveId, userId: MEMBER.userId });
  addMember(context, OWNER, { archiveId, userId: OTHER.userId });
  const character = (actor: Actor, knownName: string, iso = NOW.toISOString()) =>
    at(context, iso, () => createCharacter(context, actor, { archiveId, knownName }));
  const ids = {
    ana: character(MEMBER, "Ana", "2026-10-10T15:00:00.000Z").id,
    ben: character(MEMBER, "Ben", "2026-10-20T15:00:00.000Z").id,
    cleo: character(OTHER, "Cleo", "2026-11-01T03:00:00.000Z").id,
    dev: character(OTHER, "Dev").id,
    eve: character(OTHER, "Eve").id,
    fin: character(OWNER, "Fin").id,
  };
  return { context, archiveId, ids };
}

test("ranks contributors by what they added, all time or in a month", (t) => {
  const { context, archiveId } = world(t);

  const allTime = leaderboard(context, MEMBER, { archiveId, kind: "character" });
  assert.equal(allTime.period, "all");
  assert.equal(allTime.month, "2026-11");
  assert.equal(allTime.currentMonth, "2026-11");
  assert.equal(allTime.firstMonth, "2026-10");
  assert.equal(allTime.timezone, "America/Toronto");
  assert.deepEqual(rows(allTime), [
    `${OTHER.userId}: 1/2/3`,
    `${MEMBER.userId}: 2/0/2`,
    `${OWNER.userId}: 3/1/1`,
  ]);
  assert.deepEqual(allTime.totals, { month: 3, allTime: 6, contributors: 3 });
  assert.equal(allTime.you.userId, MEMBER.userId);
  assert.equal(allTime.you.rank, 2);

  // Ranked by this month, the member added nothing and is not ranked, but still sees their counts.
  const thisMonth = leaderboard(context, MEMBER, {
    archiveId,
    kind: "character",
    period: "month",
  });
  assert.deepEqual(rows(thisMonth), [`${OTHER.userId}: 1/2/3`, `${OWNER.userId}: 2/1/1`]);
  assert.equal(thisMonth.totals.contributors, 2);
  assert.deepEqual([thisMonth.you.rank, thisMonth.you.month, thisMonth.you.allTime], [null, 0, 2]);
});

test("months follow the archive's timezone", (t) => {
  const { context, archiveId } = world(t);
  // 2026-11-01T03:00Z is October 31 in Toronto, so Cleo counts for October.
  const october = leaderboard(context, OTHER, {
    archiveId,
    kind: "character",
    period: "month",
    month: "2026-10",
  });
  assert.deepEqual(rows(october), [`${MEMBER.userId}: 1/2/2`, `${OTHER.userId}: 2/1/3`]);
  assert.equal(october.totals.month, 3);
});

test("contributors with the same count share a rank, and the next rank is skipped", (t) => {
  const { context, archiveId, ids } = world(t);
  const event = (actor: Actor, title: string) =>
    createEvent(context, actor, {
      archiveId,
      title,
      description: "Something happened.",
      dateKind: "single",
      certainty: "exact",
      start: "2020-01-01",
      links: { characters: [ids.ana] },
    });
  event(OWNER, "Launch");
  event(OWNER, "Party");
  event(MEMBER, "Trip");
  event(OTHER, "Stream");
  const board = leaderboard(context, OTHER, { archiveId, kind: "event" });
  assert.deepEqual(rows(board), [
    `${OWNER.userId}: 1/2/2`,
    `${MEMBER.userId}: 2/1/1`,
    `${OTHER.userId}: 2/1/1`,
  ]);
  // A tie at the top skips the following rank.
  event(MEMBER, "Movie");
  event(OTHER, "Game");
  event(OTHER, "Concert");
  assert.deepEqual(rows(leaderboard(context, OTHER, { archiveId, kind: "event" })), [
    `${OTHER.userId}: 1/3/3`,
    `${OWNER.userId}: 2/2/2`,
    `${MEMBER.userId}: 2/2/2`,
  ]);
});

test("each kind counts its own records, and all counts every kind", async (t) => {
  const { context, archiveId, ids } = world(t);
  const server = createServer(context, MEMBER, { archiveId, label: "The Hangout" });
  createChannel(context, OTHER, {
    archiveId,
    kind: "guild_channel",
    label: "general",
    serverId: server.id,
  });
  createChannel(context, OTHER, { archiveId, kind: "group_chat", label: "Road Trip" });
  createAccount(context, OWNER, { archiveId, kind: "human", label: "fin", characterId: ids.fin });
  createRequest(context, MEMBER, {
    archiveId,
    description: "Photos from the first meetup",
    characters: [ids.ana],
    constraint: { kind: "approximate_day", day: "2019-08-03" },
  });
  const file = join(createStagingFolder(context), "original");
  await writeImage(file, "png");
  createArtifact(context, OTHER, {
    archiveId,
    description: "Meetup",
    media: await stageMedia(context, { file, originalFilename: "a.png" }),
    source: { provider: "discord_attachment", key: "900000000000000001" },
    exactDate: "2020-01-01",
    links: {},
  });

  const count = (kind: string) =>
    Object.fromEntries(
      leaderboard(context, MEMBER, { archiveId, kind }).entries.map((entry) => [
        entry.userId,
        entry.allTime,
      ]),
    );
  assert.deepEqual(count("artifact"), { [OTHER.userId]: 1 });
  assert.deepEqual(count("place"), { [OTHER.userId]: 2, [MEMBER.userId]: 1 });
  assert.deepEqual(count("account"), { [OWNER.userId]: 1 });
  assert.deepEqual(count("request"), { [MEMBER.userId]: 1 });
  assert.deepEqual(count("all"), {
    [OTHER.userId]: 3 + 2 + 1,
    [MEMBER.userId]: 2 + 1 + 1,
    [OWNER.userId]: 1 + 1,
  });
});

test("only records that still exist, added by Discord users, are counted", (t) => {
  const { context, archiveId, ids } = world(t);
  deleteEntity(context, OTHER, { archiveId, kind: "character", id: ids.eve, expectedVersion: 1 });
  // Rows Archivist writes itself name it as their creator rather than a Discord user.
  context.stores
    .get(archiveId)!
    .db.prepare("UPDATE characters SET created_by = 'archivist' WHERE id = ?")
    .run(ids.fin);
  const board = leaderboard(context, MEMBER, { archiveId, kind: "character" });
  assert.deepEqual(rows(board), [`${OTHER.userId}: 1/1/2`, `${MEMBER.userId}: 1/0/2`]);
  assert.equal(board.totals.allTime, 4);
});

test("names a contributor by their archive account, else by their website sign-in", (t) => {
  const { context, archiveId, ids } = world(t);
  const account = createAccount(context, OWNER, {
    archiveId,
    kind: "human",
    label: "cleo_irl",
    characterId: ids.cleo,
    discordId: OTHER.userId,
  });
  createSession(context, {
    userId: MEMBER.userId,
    isOwner: false,
    displayName: "Member Name",
    avatarUrl: "https://cdn.discordapp.com/avatars/200000000000000002/abc.png",
  });
  const board = leaderboard(context, OWNER, { archiveId, kind: "character" });
  const byUser = Object.fromEntries(board.entries.map((entry) => [entry.userId, entry]));
  assert.equal(byUser[OTHER.userId]!.name, "cleo_irl");
  assert.equal(byUser[OTHER.userId]!.accountId, account.id);
  assert.deepEqual(byUser[OTHER.userId]!.character, { id: ids.cleo, knownName: "Cleo" });
  assert.equal(byUser[MEMBER.userId]!.name, "Member Name");
  assert.equal(
    byUser[MEMBER.userId]!.avatarUrl,
    "https://cdn.discordapp.com/avatars/200000000000000002/abc.png",
  );
  assert.equal(byUser[MEMBER.userId]!.character, null);
  // Nothing names the owner here, so interfaces fall back to their Discord ID.
  assert.equal(byUser[OWNER.userId]!.name, null);
});

test("limits the rows, refuses bad input, and hides the archive from non-members", (t) => {
  const { context, archiveId } = world(t);
  const top = leaderboard(context, OWNER, { archiveId, kind: "character", limit: 1 });
  assert.equal(top.entries.length, 1);
  assert.equal(top.totals.contributors, 3);
  assert.equal(top.you.rank, 3);

  for (const input of [
    { kind: "photos" },
    { period: "week" },
    { month: "2026-13" },
    { month: "November" },
    { limit: 0 },
    { limit: 51 },
  ]) {
    assert.throws(
      () => leaderboard(context, MEMBER, { archiveId, ...input }),
      fails("invalid_input"),
    );
  }
  const stranger: Actor = { userId: "400000000000000004", isOwner: false };
  assert.throws(
    () => leaderboard(context, stranger, { archiveId, kind: "character" }),
    fails("archive_not_found"),
  );
});
