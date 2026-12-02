import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { createArchive } from "../../src/archivist/archives.js";
import { createAccount, createCharacter } from "../../src/archivist/entities.js";
import type { Leaderboard } from "../../src/archivist/leaderboard.js";
import { addMember } from "../../src/archivist/members.js";
import { MEMBER, OTHER, OWNER, serviceHarness } from "./harness.js";

/**
 * The leaderboard route, as the website and the bot's /leaderboard call it.
 * The ranking rules themselves are covered in the core leaderboard tests.
 */

async function seed(t: TestContext) {
  const h = await serviceHarness(t);
  const { context } = h;
  const { archiveId } = createArchive(context, OWNER, { name: "Hangout" });
  addMember(context, OWNER, { archiveId, userId: MEMBER.userId });
  const sam = createCharacter(context, MEMBER, { archiveId, knownName: "Sam" });
  createCharacter(context, MEMBER, { archiveId, knownName: "Lee" });
  createCharacter(context, OWNER, { archiveId, knownName: "Kai" });
  createAccount(context, OWNER, {
    archiveId,
    kind: "human",
    label: "samwise",
    characterId: sam.id,
    discordId: MEMBER.userId,
  });
  return { h, archiveId };
}

test("the bot reads the leaderboard for the contributor who ran /leaderboard", async (t) => {
  const { h, archiveId } = await seed(t);
  const response = await h.inject({
    method: "GET",
    url: `/api/archives/${archiveId}/leaderboard?kind=character&period=month&limit=5`,
    headers: h.bot(MEMBER.userId),
  });
  assert.equal(response.statusCode, 200);
  const board = response.json() as Leaderboard;
  assert.equal(board.kind, "character");
  assert.equal(board.period, "month");
  assert.equal(board.month, "2026-11");
  assert.deepEqual(
    board.entries.map((entry) => [entry.rank, entry.userId, entry.name, entry.month]),
    [
      [1, MEMBER.userId, "samwise", 2],
      [2, OWNER.userId, null, 1],
    ],
  );
  assert.equal(board.entries[0]!.character?.knownName, "Sam");
  assert.equal(board.you.userId, MEMBER.userId);
  assert.equal(board.you.rank, 1);
});

test("a browser reads it with a session, and bad input or another archive is refused", async (t) => {
  const { h, archiveId } = await seed(t);
  const get = (url: string, cookie: string) =>
    h.inject({ method: "GET", url, cookies: { archivist_session: cookie } });

  const owner = await get(`/api/archives/${archiveId}/leaderboard`, h.cookie(OWNER));
  assert.equal(owner.statusCode, 200);
  const board = owner.json() as Leaderboard;
  // Artifacts and all-time ranking are the defaults. This archive has no artifacts yet.
  assert.deepEqual([board.kind, board.period, board.entries.length], ["artifact", "all", 0]);
  assert.deepEqual([board.you.rank, board.you.allTime], [null, 0]);

  const bad = await get(`/api/archives/${archiveId}/leaderboard?month=2026-13`, h.cookie(OWNER));
  assert.equal(bad.statusCode, 400);
  assert.equal(bad.json().details.field, "month");

  // OTHER is on no whitelist for this archive, so it does not exist for them.
  const elsewhere = createArchive(h.context, OWNER, { name: "Elsewhere" }).archiveId;
  addMember(h.context, OWNER, { archiveId: elsewhere, userId: OTHER.userId });
  const stranger = await get(`/api/archives/${archiveId}/leaderboard`, h.cookie(OTHER));
  assert.equal(stranger.statusCode, 404);
});
