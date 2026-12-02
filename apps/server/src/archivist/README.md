# Archivist

The archive rules and storage of the Archivist service, specified by the [Archivist plan](../../../../docs/proposals/ARCHIVIST-PLAN.md). The website's routes in `web/` call these operations, and the Discord bot reaches the same routes over the JSON API, so every interface applies the same validation, permissions, dates, logging, and deletion rules.

This directory came from `src/archivist/` in GuhBot.Discord, at commits `d4b46a8` and `2e7c752`, when Archivist ran inside the bot. It holds storage, the archive registry, permissions, preferences, media staging, artifacts, entities and their dated history, events, missing-media requests, the research board, character merge, and exports.

## Contents

| Path | Contents |
| --- | --- |
| `context.ts` | The shared context every operation uses, the actor type, and the cache of open archives |
| `access.ts` | Permission checks. Non-members see no archive, members are refused owner-only actions, and only owners and whitelisted contributors are admitted to the website |
| `archives.ts` | Owner operations to create, rename, register, unregister, and configure archives |
| `members.ts` | The owner's per-archive whitelist |
| `preferences.ts` | Personal timezones and the archive remembered for Discord commands |
| `versions.ts` | Expected-version checks and stale-version errors |
| `errors.ts` | `ArchivistError` and the error codes both interfaces report, with their HTTP statuses |
| `fields.ts` | Shared field rules for text limits, colors, Discord IDs, archive name keys, record IDs, and timestamps |
| `dates.ts` | Date values and timezone rules for days, instants, daylight-saving gaps, and archive-day buckets |
| `paths.ts` | Archive folder layout, archive ID validation, and containment of stored paths |
| `edit-log.ts` | The `edits.log` line format, removal of a deleted record's lines, and durable file writes |
| `mutations.ts` | Journaled archive changes that keep the database, edit log, and bot-database follow-ups consistent across crashes |
| `metadata.ts` | Reads embedded metadata with ExifTool and picks the file date from the plan's field map, then from the file's name or the uploader's modified time when it has none |
| `media.ts` | Stages intake files, checks their real format and size, hashes them, makes previews, and moves originals into an archive |
| `records.ts` | Shared helpers for record operations, such as opening an archive for an actor, link checks, and field diffs |
| `date-store.ts` | Stores immutable date rows and removes rows nothing refers to |
| `artifacts.ts` | Creating, reading, editing, and deleting artifacts, with date precedence, source uniqueness, and links |
| `entities.ts` | Creating, editing, and deleting characters, accounts, servers, and channels, with stale-edit checks and reference blockers |
| `history.ts` | Dated history edited through its parent record (aliases, names, avatars, icons, main accounts, ownership, bot owners, memberships, server owners, introductions), and lookups of what applied on a day, such as a character's picture |
| `events.ts` | Events with a single day, a duration, or an occurrence window, exact or estimated, with colors, disputed reasons, links, and deletion blocked by anchored requests |
| `requests.ts` | Missing-media requests with five temporal forms, required characters, event anchors that follow corrections, and Needed and Unrecoverable buckets. A found request is deleted |
| `board.ts` | The research board's gap cards: derived cards kept in step with the data and deleted once filled, and manual date-research and custom flags deleted once done |
| `merge.ts` | Explicit character merge: a preview of conflicts and links, the contributor's choices, alias preservation, and link reassignment |
| `palette.ts` | Colors assigned to new servers, channels, and events |
| `download.ts` | Bounded downloads with size, stall, and overall limits, allowed-host redirects, and retries |
| `drive.ts` | Public Google Drive links: parsing, metadata checks, and binary downloads, directly or through the Drive API when a key is set |
| `lookup.ts` | Picking characters by name from a comma-separated list, character suggestions, and short-ID lookup |
| `announcements.ts` | Per-archive announcement channels, the queue of posts waiting for the bot with a snapshot of each artifact as submitted, claims, and delivery state that prevents repeated posts |
| `queries.ts` | The website's paged lists of artifacts and events, with the shared filters, album sorts, and stable cursors |
| `entity-views.ts` | Structured characters, accounts, servers, and channels with their history, the side columns' lists, and creation times read from Discord IDs |
| `views.ts` | Data for the timeline (lanes, stretches, dots, arrows, the event band, markers), calendar and heatmap day counts, and the character graph |
| `leaderboard.ts` | Contributors ranked by the records they added, all time and in one month of the archive's timezone, named by their archive account or website sign-in |
| `search.ts` | Case-insensitive, Unicode-normalized search for artifacts and entities |
| `exports.ts` | Owner-only consistent snapshots zipped into `archivist-exports/` on the host, kept until the owner deletes them |
| `archive-database.ts` | Opens an archive's `archive.db`, refuses newer schemas, and applies migrations |
| `operational-database.ts` | Prepares the operational database, which holds the registry, whitelists, sessions, preferences, and delivery state |
| `migrations/` | The archive and operational schemas as ordered migrations, and the code that applies them |
| `web/` | The website's server side: its listener, settings, and routes, described in its [README](web/README.md) |

## Design Notes

* **No settings import.** Code here takes paths and database connections as arguments rather than reading the environment, so tests can run against temporary archives. The service's entry point in `src/service/` passes in the configured values.
* **The operational database.** `ArchivistContext.botDb` and comments that mention `guhbot.db` mean the service's operational database, `operational.db` in the data directory. The names date from when these tables lived in the bot's database.
* **Two version records.** An archive records its schema version in both `PRAGMA user_version` and `archive_meta.schema_version`, and each migration updates both in one transaction. The operational database uses `archivist_schema` instead, a convention from when its tables shared the bot's database with other features.
* **Refusing newer schemas.** A database newer than this build is refused before anything is written to it. There is no automatic downgrade.
* **Rollback journal for archives.** Archives use SQLite's rollback journal rather than WAL. A closed archive is then a single database file that can be copied or exported without companion files.
* **Unicode-aware name keys.** SQLite's `NOCASE` folds only ASCII letters. `archivist_archives.name_key` stores a key from `nameKey()`, which also folds accented letters, "ß", and full-width forms, and carries the uniqueness rule.
* **Crash recovery.** Each change writes a journal to `archivist-tmp/journals/` before touching the archive. The journal names the state each changed record has once the database commits, so recovery can tell a committed change from an abandoned one without storing recovery state in the portable folder. A committed change gets its log update finished. An abandoned one is discarded. Recovery runs before every later change and export. A journal that matches neither state stops further changes rather than guessing.
* **Originals stay untouched.** Intake writes a source into `archivist-tmp/staging/`, detects its format from its bytes, and moves the unchanged file into `media/originals/` inside the mutation that records it. Previews are separate WebP files. A preview failure marks the media unreadable and leaves the original in place. Videos have no preview frame because the image has no video decoder.
* **File dates.** Original-capture tags win over creation tags, and only tags embedded in the file count. Within the deciding group, damaged or disagreeing tags leave the date unknown for a contributor to set. An offset is used only from the same field. The MP4, MOV, and M4A movie header's date stays local with an unknown zone, because devices often write local time there. WebM and MKV dates are in UTC. MP3, Ogg, and FLAC files get no file date, because their date tags hold a song's release date. All-zero placeholder dates count as absent.
* **Export snapshots.** An export finishes any pending change, copies the database with `VACUUM INTO`, copies the edit log, and lists the archive's files in one synchronous step, so no change can land in between. Compression happens afterward. Originals and previews never change once written, so the listed files match the snapshot.
* **Exports avoid glob patterns.** `archiver` 8 depends on a `minimatch` version with a moderate advisory about glob pattern expansion. Exports add files from an explicit directory listing rather than glob patterns, so archive contents never reach that code path.

## Migrations

Each migration in `migrations/archive-schema.ts` or `migrations/operational-schema.ts` runs once, in its own transaction, in version order. Never edit a migration that has been released. Add a new one instead, and back up the archive before a migration that removes or rewrites data.

## Tests

[tests/archivist](../../tests/README.md) holds the automated tests for this code.
