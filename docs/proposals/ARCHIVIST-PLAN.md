# Archivist Plan

**Status:** The standalone service direction is approved by the owner. The service runs on its own and the bot is its API client. This is the canonical product and migration plan. The implementation status below separates existing features from planned work.

**Updated:** 2026-11-24. The owner's service-split request supersedes the earlier decision to finish the app inside the bot before moving it. The browser is now the primary contribution interface. The current archive schema and its data remain valid.

## Purpose And Scope

Preserve the history of a Discord community using original media, historical identities, and events in independent, portable archives. Build Archivist as a standalone website and API service in `GuhBot.Archivist`. The service owns the archive databases, original media, and application rules. The web interface is the primary place to contribute and research. `GuhBot.Discord` retains guild-restricted commands and announcement delivery as an authenticated API client. Include the horizontal timeline, album, object browser, character graph, research board, heatmap, and contributor leaderboard.

The separate standalone viewer is outside this build. Its future reader must be able to interpret an exported archive without GuhBot, its operational database, credentials, or the original media host.

This plan moved from `GuhBot.Discord/docs/proposals/` to this repository on 2026-11-24, as part of `S5`. The bot's copy is now a link with Discord integration guidance. Do not maintain a competing copy there. [Repository Instructions](../../AGENTS.md) describe how assistants work in this repository.

### Contract And Agent Rules

* Follow repository instructions, [Contributing](../../CONTRIBUTING.md), [Coding Style](../coding-style.md), and [Documentation](../documentation.md).
* Accepted product rules are requirements. The field, interface, and operational details below make them concrete for final review. Do not silently change them during implementation.
* Complete implementation milestones autonomously once the complete build is authorized. Milestones are internal steps, not permission gates for each ordinary edit.
* Report a genuine incompatibility or external blocker with the affected requirement and a concrete alternative. Do not reopen a settled preference because another implementation is easier.
* Keep archive behavior behind application operations owned by the service. Browser requests and authenticated bot requests use the same validation, authorization, dates, duplicate review, logging, and deletion rules. The bot must not retain a second implementation or open archive databases after cutover.
* Keep unrelated bot behavior and AFK data intact. Use a feature branch and the repository's normal review workflow.
* Mark milestones complete only after their acceptance checks pass. Report checks that could not run and why.

### Requirement Index

| ID | Accepted Requirement |
| --- | --- |
| `R01` | One original file per artifact, required description, optional character and date overrides, and source-based duplicate reuse with reviewed changes, primarily through the web interface |
| `R02` | Characters separate from accounts, independent identities inside each archive, and artifacts linked to multiple characters and events |
| `R03` | Exact occurrence, estimated occurrence, then embedded original file metadata as date precedence |
| `R04` | Owner-created named archives hosted by the service, explicit archive selection, a remembered last selection in Discord, and independent portable folders |
| `R05` | Independently deployed website and API service whose lifecycle does not depend on the Discord bot |
| `R06` | Mandatory Discord sign-in for browser access and service-enforced Discord account whitelists, with explicit service owner access |
| `R07` | Events require title, description, and date information, but may lack evidence |
| `R08` | Complete-folder zip export including media, previews, retained files, and edit logs |
| `R09` | All six hosted research and browsing views |
| `R10` | Discord-inspired flat dark design, a Nerd Font, no gradients, and no shadows |
| `R11` | Automated Archivist checks in CI and representative manual integration checks |
| `R12` | Owner-only whitelist management in the service operational database and access removal on the next request through either client |
| `R13` | Public Google Drive original-file links from contributors' own folders, without folder registration or Google user login |
| `R14` | Permanent record deletion, reference blockers, retained media, no trash, and no deletion log |
| `R15` | Lightweight per-archive edit logs with before and after values, removing a deleted record's own entries |
| `R16` | Every contributor operation on the web, with retained Discord operations implemented as authenticated API wrappers. Detailed history editing and character merge are web-only |
| `R17` | Personal timezone and date-order preferences in the service operational database, shared by browser and bot, without shifting date-only values or rewriting history |
| `R18` | Missing-media requests require temporal information, a character, and a description, with no assignees |
| `R19` | Contributor-configured per-archive upload announcements, queued by the service and delivered by the bot, that remain unchanged after publication |

## Existing Implementation And Target Repositories

The current bot implementation at `1f83f66` has archive storage and migrations, core research operations, Discord commands, sign-in and JSON routes, and a working portion of the React website. It is no longer a placeholder. The owner has confirmed that sign-in and the current website work well.

The website already has its shell, timeline, album, artifact and event forms, calendar, Places, and Heatmap. Graph, Board, and the character page remain incomplete. The existing schema is not being redesigned as part of this split.

The sibling `GuhBot.Archivist` repository on `feat/service` now holds the service. It carries the core, routes, and website from the bot through `2e7c752` (formerly `1f83f66`), the standalone entry point, admission, owner IDs, the bot credential, the announcement queue, the operational-state importer, the container, and its tests. On the bot's `feat/archivist`, the Archivist commands are API clients, and the in-bot core, website, and their tests and dependencies are removed. The real archive data has not been moved yet. [Migration Sequence](#migration-sequence) tracks what remains.

| Repository And Area | Target Responsibility |
| --- | --- |
| `GuhBot.Archivist/apps/server` | Archive rules, database access, media staging and preservation, migrations, exports, Discord sign-in, browser routes, and authenticated bot routes |
| `GuhBot.Archivist/apps/web` | The existing React, Vite, and Tailwind website, moved with its approved behavior and styling |
| `GuhBot.Archivist` service configuration and deployment | The service process, its own persistent data volume, OAuth credentials, service owner IDs, and bot credential |
| `GuhBot.Discord/src/commands/archivist.ts` | Retained contributor interactions and the standalone logs-channel commands, translating Discord inputs and API results |
| `GuhBot.Discord/src/commands/archivist-admin.ts` | Owner administration through the service API, without process control over the website |
| `GuhBot.Discord/src/lib/` Archivist adapters | API transport, interaction identity, Discord presentation, channel validation, and announcement delivery |
| Tests in each repository | Service behavior and authorization in Archivist, command translation and API-failure handling in Discord, and a joint cutover rehearsal |

Contributor commands remain restricted to the enabled Archivist servers, which service owners manage with `/archivist-admin server` and the bot stores in its own database. Owner commands remain restricted to `OWNER_GUILD_ID`. These restrictions control Discord command availability. They never replace the service's whitelist checks or automatically grant website access. Historical servers in an archive need not be guilds the bot currently belongs to. The confirmed access and command decisions are recorded under [Migration Decisions](#migration-decisions).

These paths describe the target allocation. Component READMEs must distinguish imported code, verified behavior, and work that is still planned.

## Storage, Identity, And Permissions

### Filesystem Contract

```text
<DATA_DIR>/
  operational.db
  archives/
    <archive-id>/
      archive.db
      edits.log
      media/
        originals/<media-id>.<extension>
        previews/<media-id>.webp
  archivist-tmp/
  archivist-exports/
```

Use generated stable archive IDs as directory names. Archive display names contain 1 to 100 non-blank characters and are unique ignoring case within the installation. Uniqueness uses a stored key that folds Unicode case and compatibility forms, because SQLite's `NOCASE` folds only ASCII. Registering an archive whose name is already taken is rejected, and the owner supplies a new display name. Renaming never moves a folder. All stored media paths are relative to that archive folder. Reject paths that escape it. No archive depends on another archive's records or media.

The portable folder contains historical data and its schema version, original and derived media, and the edit log. Operational registry, whitelists, sessions, personal timezone preferences, remembered archive selections, service credentials, pending interactions, delivery tracking, and temporary jobs stay outside it. After cutover, `operational.db` belongs exclusively to the Archivist service. The bot keeps its unrelated state, including AFK data, in its own `guhbot.db` and never mounts the service data volume. Existing archive folders retain their IDs, relative media paths, and schema version. [Migration Sequence](#migration-sequence) covers copying the existing operational rows.

Owner registration of an existing archive checks its ID, schema version, file paths, and media references. It does not import an old whitelist. Unregistration removes its operational access and lookup configuration but preserves the folder. Do not add a recursive whole-folder erase command. Independent archive copies may diverge. Cross-copy synchronization and archive merging are excluded.

### Permission Matrix

An archive member means a Discord user currently whitelisted for that archive. Service owners have explicit administrative access. A valid bot credential identifies a trusted integration, not an archive member. Actor operations still require the Discord user who invoked the command and the service's current authorization checks. Service owners are Discord user IDs configured in `ARCHIVIST_OWNER_IDS`, independent of the bot application owner or team. Browser admission requires a service owner or membership of at least one archive. Do not add a separate website-wide allowlist.

| Operation | Owner | Archive Member | Other User |
| --- | --- | --- | --- |
| View, submit, edit, link, merge characters, and delete permitted archive records | Yes | Yes | No |
| Add and manage research requests, review gaps, and flag disputed claims | Yes | Yes | No |
| Read edit log and download allowed media | Yes | Yes | No |
| Export an archive to a zip on the host | Yes | No | No |
| Set or remove that archive's announcement channel | Yes | Yes | No |
| Set personal timezone | Yes | Yes, for self | No |
| Create, rename, register, unregister, and change archive display settings | Yes | No | No |
| Add, remove, or list whitelist members | Yes | No | No |
| Deploy, start, or stop the service using host administration | Host operator | No | No |

Store unique membership pairs `(archive_id, discord_user_id)`. Check current owner or membership authorization on every archive request, including media download requests. Discord sign-in alone grants no archive access. Removal takes effect on the next request, including an existing session. An already-running download may finish. Membership in another archive is irrelevant. Derive owner status on the service. Never accept a bot-supplied `isOwner` flag. Owner configuration changes take effect when the service reloads or restarts and are applied to existing sessions as well as new ones. Require at least one configured service owner for a hosted deployment so a fresh installation can create archives and whitelist accounts. Listing an ID as an owner still requires that user to sign in with Discord in the browser.

Use seven-day absolute server-side sessions in service operational storage and provide logout. Browser identity comes only from Discord sign-in. Creating or whitelisting an account does not add a password or bypass that sign-in. Admission requires a service owner or a current per-archive whitelist entry before an application session is issued. An unlisted Discord account receives an access-denied screen without an application session, archive names, or media. Losing all access must deny the next application request and clear or invalidate the session, while an already-running media transfer may finish. Discord sign-in requests only the identity access needed for authentication through the `identify` scope. Use an unpredictable session cookie, same-origin mutation checks, a protected sign-in state value, and session invalidation on logout. Revoke Discord's access token as soon as the identity is read, so Archivist keeps no Discord credentials for anyone. Store only a hash of each session token. Production cookies require HTTPS. Localhost testing supports the configured local callback without pretending it is a public deployment.

The public sign-in shell, its static assets, and the OAuth handshake may load before admission. Application data and media remain protected. A contributor's application identity is their Discord user ID. It is distinct from the historical character and Discord-account records inside archives. Whitelisting an ID never creates a historical character automatically.

## Media Intake And Duplicate Review

### Accepted Sources And Formats

Accept one direct Discord attachment, one web upload, or one publicly readable Drive binary file link per submission. Accept images (`.jpg`, `.jpeg`, `.png`, `.webp`, and `.gif`), videos (`.mp4`, `.mov`, `.webm`, `.mkv`, and `.avi`), and audio (`.mp3`, `.m4a`, `.wav`, `.ogg`, and `.flac`), up to 104,857,600 bytes per original. Only still images get a generated preview. Videos and audio are shown by kind and file name, and a browser that cannot play a format offers the original for download. Discord's own upload limits also apply. Validate actual file format rather than trusting the name. Do not transcode originals or infer characters or dates from image text automatically.

Preserve received original bytes unchanged, including embedded metadata. Generate previews separately. Preview failure uses a placeholder and does not invalidate the original. Failed original preservation creates no completed artifact or metadata-only draft. Return an actionable retry error. Temporary partial files are not archive records and are cleaned after failure or expiry.

Exclude arbitrary website downloads, Google Photos share-page import, Picker, Discord message-link import, batch folder import, automatic folder synchronization, and automatic replacement of archived original media. A new submission must contain a non-blank description. Characters and occurrence-date overrides may be added later. Relationships supplied at intake must reference existing records in the selected archive. Intake does not create characters or other entities.

### Public Drive Contract

Contributors may use unrelated public Drive folders. No shared folder, source allowlist, folder registration, service-account invitation, or contributor Google sign-in is required. Submit the individual file link, not a folder link. Support file-view links, `open?id=...`, and `uc?id=...`, extracting the file ID and any supplied `resourcekey`.

Without an API key, download from Google's public download address, `https://drive.usercontent.google.com/download`, with the file ID, `export=download`, `confirm=t` to skip the large-file virus-scan notice, and any `resourcekey`. A first request for one byte reads the file name, type, and total size from the response headers, so unsupported and oversized files are refused before downloading. An HTML response or a redirect to a sign-in page means the file is not publicly downloadable or Google is limiting it. The owner chose this on 2026-11-23 so Drive links need no Google setup. It is not a documented Google API and may change or be throttled.

When `GOOGLE_DRIVE_API_KEY` is set, use the Drive API metadata endpoint and binary `files.get` download with `alt=media` instead, not previews or thumbnails. Google's [download guide](https://developers.google.com/workspace/drive/api/guides/manage-downloads) documents the binary content operation. Google documents [public-folder API-key access](https://developers.google.com/workspace/drive/api/guides/search-files) and [resource-key headers](https://developers.google.com/workspace/drive/api/guides/resource-keys). A deployment may provide the API project and key. The key stays server-side and outside archive exports.

Attempt public access only. Preserve the resource key and supply it where required. Reject private, non-downloadable, missing, trashed, oversized, unsupported, native Google document, shortcut, and folder targets. Never parse web pages for links or initiate private-file authorization. Reject inaccessible links with attachment and upload alternatives.

Save original source link, provider, and stable file ID. Do not trust arbitrary redirects or contributor-supplied download hosts. Read accepted embedded capture and creation tags from the downloaded file. Drive `createdTime`, upload time, modified time, and download response dates never supply the default artifact date. The [Drive metadata reference](https://developers.google.com/workspace/drive/api/reference/rest/v3/files) distinguishes file dates and image metadata. It cannot recreate metadata removed before upload.

A live rehearsal with known files, with and without an API key, remains an external verification prerequisite, not an unanswered product choice. Test image and video originals from two unrelated public folders, including resource-key links, without the Discord bot running. Verify downloaded bytes and embedded metadata against the supplied originals.

### Source Identity And Review

Duplicate identity is the provider and source item inside the selected archive. Use the Drive file ID, the Discord attachment ID, or a new generated upload ID for each local web upload. Link variants for the same Drive file are one source. Resource keys and tracking parameters do not create new identity. Do not match artifacts by bytes or visual similarity. Store a content hash only for integrity checks.

When a source already exists, return its stable artifact ID and show changed scalar metadata side by side. The contributor selects replacements and relationship additions. Omitted inputs leave values unchanged. Do not silently remove links. Do not replace original media. Cancel, expiry, denied access, or stale review makes no change. An identical submission creates no edit-log entry or new announcement. Resubmission after permanent record deletion creates a new artifact ID, even when older media files remain on disk.

Bind review state to user, archive, and current record version. Expire it after 15 minutes. On apply, recheck access and version. If another edit intervened, show the latest differences and require a fresh choice. Enforce source uniqueness under concurrent submissions so only one active artifact wins.

## Dates And Timezones

### Artifact Dates

Store these values separately and retain provenance. Selection order is fixed.

| Order | Value | Rule |
| --- | --- | --- |
| 1 | Exact occurrence | Exact calendar day or known-offset timestamp. No written basis is needed |
| 2 | Estimated occurrence | One approximate calendar day with a required explanation, visibly labeled estimated |
| 3 | File date | Accepted embedded metadata from the original bytes. A file with none takes a date from its name, then, for website uploads, the time the uploader's computer last changed it. Never Drive, upload, or import time |
| 4 | None | Undated section, search results, and missing-information board |

An exact date needs no moderator approval and no written basis. Clearing an override restores the next available value. Do not destroy lower-precedence values. A file-date-only artifact is complete enough unless someone explicitly flags its date for research. It must still be labeled file metadata rather than verified occurrence.

Use original-capture tags first and embedded creation tags second. Within a priority, conflicting or malformed dates require manual review rather than guessing. Metadata extraction must not fall back to filesystem tags. Record raw tag names and values. The reader reports known offset, calendar-only, or unknown source timezone distinctly. PNG creation time is free text, so dates written in words, such as GNOME's `Mon 15 Jul 2019 06:30:12 PM EDT`, are read too. A zone abbreviation such as EDT names no single offset, so such a time keeps its wall clock with an unknown zone.

The owner decided on 2026-11-25 that every uploaded file should get a date. When a file has no embedded date at all, its name is read for one, as cameras, phones, and screenshot tools write them, such as `IMG_20190715_183012.jpg` or `Screenshot from 2019-07-15 18-30-12.png`. A time in a name keeps an unknown zone. Failing that, a website upload uses the modified time the browser reports for the file. Copying or downloading a file can change that time, so it is the last choice. Each source is labeled where the date is shown, and all stay below exact and estimated dates. Damaged or disagreeing embedded dates still wait for a contributor.

### Event Dates

Require title, description, and at least an estimated start or estimated range. An exact day or timestamp is also valid and needs no written basis. The description is sufficient context for an event estimate. Do not require a separate explanation. Evidence is optional at creation.

One event has a single date, a duration, or an occurrence window. Ranges include both calendar bounds and must end on or after their start. Duration means the event lasted across the range. Occurrence window means it happened somewhere inside the bounds. Store and display these meanings separately. No nested uncertainty intervals on duration endpoints in this release. For a single-date event, its effective end equals its start.

Linking an artifact never silently supplies or changes an event date. An event with no artifacts displays `No supporting artifacts` and gains a gap card. Linking evidence clears that gap and deletes the card. Removing the last supporting link opens a new card. Evidence presence does not prove every claim. Contributors may separately mark a claim disputed with a reason.

### Personal And Archive Timezones

The owner sets the archive timezone, initially `America/Toronto`. Contributors set their own named timezone in service operational storage. A manual date and time without an explicit zone uses the contributor preference, falling back to the archive zone, and shows its interpretation before save. An explicit zone or offset wins. Normalize instants for storage while preserving original input and interpretation zone.

Contributors may type dates in common forms: year-month-day numbers, a month name in any position (`Jul 15 2019`, `15 July 2019`, `july, 2019, 15`), or eight digits, with an optional 24-hour or 12-hour time and an optional zone after the time. A date needs its day and a four-digit year. A four-digit year first always means year-month-day. All-number dates with the year last follow the contributor's date order in service operational storage, year-month-day by default. With that default, such a date is accepted only when one reading is a real date or both readings agree, and is otherwise refused with a request to write the month as a word. Every interface shows dates with the month's abbreviated name, such as `Jul 15, 2019`, so no reader misreads the order. Stored values keep the original text.

Date-only exact values, approximate days, and date-only ranges never shift between zones. Imported unknown timezones remain unknown. A preference change never rewrites historical values. Details may show local timestamp equivalents, while timeline days, day filters, server activity, and heatmap buckets use the archive timezone. Reject invalid timezone names and ask for an explicit offset or corrected time for ambiguous or nonexistent daylight-saving times.

## Historical Identities And Relationships

A character is a real person with a required known name. Aliases, real name, birth date, fallback picture, and in-person acquaintance state are optional. Acquaintance state is unknown, yes, or no. Derive age from birth date. Do not store a separate changing age or create a fictional-character type.

A character may have multiple Discord accounts. A human account has at most one current character and may be unlinked. An unlinked account creates a missing-character gap. Track historical account ownership. Bots are accounts marked as bots with separate, potentially multiple character owners and server memberships. A character may have a main account, the account they used most during a period. Record main-account changes as dated observations of the character. The main account must be an account the character owns or owned.

Record dated observations of account names, discriminators, avatars, character aliases, character main accounts, server names, icons, and owners. Unknown observation dates remain unknown. For historical display, use the latest dated observation at or before the selected historical position. If none exists, use a clearly marked fallback, never imply that today's profile is historically verified. A character's historical picture is the avatar of their main account at that position, then their fallback picture. Otherwise the latest known avatar of their main account, then of any account linked to them, stands in, marked as not known for that position. Initials come last. The owner chose on 2026-11-25 that a linked account's avatar beats initials, so an account picture shows without naming a main account. A server's icon follows the same rule, with its latest known icon standing in.

Introductions are directed character links with optional dates and multiple introducers. Server membership belongs to accounts, with multiple join and leave intervals. Character membership aggregates its accounts. Do not use one global character join date.

Support guild channels, threads, direct messages, and group chats. Guild channels and threads have a server. Direct messages and group chats do not. Historical servers, channels, and accounts may lack external Discord IDs. Keep depicted locations separate from the submission guild, channel, and message.

Artifacts may reference multiple characters, accounts, servers, channels, and events. Events may reference multiple characters, servers, and channels. All relationships are local to their archive. Character merge is explicit, chooses a survivor, preserves aliases, reassigns links after conflict review, and never auto-merges matching names. Known Discord account IDs are unique inside an archive.

Store a yes/no flag that a character in an artifact is not identified yet. It starts unset. Contributors set it when they know a character in the artifact is unidentified, and clear it once that character is found. Zero linked characters does not by itself mean anyone is unidentified, and linking a character does not prove every character was identified.

## Research Board And Missing Media

This is a research backlog, not workload management. Do not add assignees or work-allocation features. Priorities are critical for unreadable preserved media, high for unidentified characters and missing account links, medium for undated artifacts and events without evidence, and low for explicitly requested profile or location research. Do not generate a task for every blank optional field. An artifact receives a missing-characters card only while its unidentified-characters flag is set.

### Missing-Media Requests

A request may exist before any file is found. Require a non-blank description, at least one involved character, and one supported temporal constraint. A separate title is not required. Derive a short display label from the description. Optional event links and research notes add context.

| Form | Required Input | Meaning |
| --- | --- | --- |
| Approximate day | Calendar day | Around that day |
| Estimated range | Ordered start and end days | Inclusive uncertainty interval |
| Before a date | Boundary day | Strictly earlier than that day |
| Before an event | Same-archive event ID | Strictly earlier than its start |
| After an event | Same-archive event ID | Strictly later than its end, or start for a single-date event |

For an event occurrence window, use earliest and latest possible days as its start and end. Store a stable event reference, not a copied day. Follow later event-date corrections. Block event deletion until every anchored request receives a different supported constraint. This overrides ordinary event-link cleanup. A before-event or after-event request does not need an invented extra numeric estimate.

The initial form takes one temporal constraint. Preserve open bounds and show relative wording. Do not invent a day to place the request on the artifact timeline or heatmap. Request dates and the eventual found artifact's dates are separate assertions. Any involved character and referenced event must belong to the selected archive.

### Bucket Transitions

Bucket moves and the research board are on the website only. Discord is for quick additions and has no board, flag, or bucket commands. The board has two buckets, Needed and Unrecoverable, because it keeps only what is still missing. New requests start Needed. Contributors may edit every field of a request in either bucket, move one to Unrecoverable with a required reason, and reopen it to Needed, which preserves its description and constraint. When the media is found, a contributor marks the request found, which deletes it and its own edit-log lines, including from Unrecoverable. Nothing records that it was found or which artifact held it. Unrecoverable means the information remains missing, not verified or complete.

Derived gap cards follow the underlying data. A card is deleted, with its own edit-log lines, when its gap is filled, and a new card opens if the same gap returns. Maintain one card per record, gap kind, and requested field rather than duplicating cards. Contributors may change any card's priority and notes, and move it to Unrecoverable with a required reason. A derived card cannot be cleared by hand, so it cannot pretend media or event evidence exists. A manual date-research flag or custom card requires a reason and is deleted when a contributor marks it done. The owner chose on 2026-11-25 not to keep finished requests or cards, replacing the earlier Resolved bucket.

## Changes, Deletion, And Edit Logs

Every editable parent record has an incrementing version. Reject stale saves and present current differences instead of silently overwriting another contributor. Apply the same rule to duplicate review and relationship edits. Edits to owned aliases and observations use the parent record's version and log identity.

### Deletion Contract

Owners and current archive members may permanently delete permitted records immediately. No trash, retention delay, record restoration, or deletion log. Block character, account, server, and channel deletion while external links remain. Owned aliases and observations are part of the parent and are removed with it after blockers are cleared. Do not automatically delete referencing artifacts or events.

Artifact deletion removes its relationships and derived gap cards, recalculates event-evidence gaps, and preserves original media and previews. Event deletion removes ordinary links and its gap cards, preserving other records, but is blocked while a request uses it as a temporal anchor. Do not add automatic orphan-file cleanup or an orphan-media gallery. Authorized members may still retrieve retained files under archive access controls, and complete exports include them.

Published Discord artifact announcements remain unchanged after edits or deletion. They are external upload-history snapshots. No deletion announcement is sent. Existing exports and independently held copies are unchanged.

### Log Contract And Recovery

Use one structured text entry per successful edit in `edits.log`, with timestamp, editor Discord ID, edited record type and ID, and changed fields with old and new values. Keep no unchanged full-record snapshots and no revision browser or rollback system. Owner and archive members may read and download the log. No rotation in the first release.

When a record is permanently deleted, remove its own earlier edit entries and emit no deletion entry. Other records' log entries remain, even if their old values mention the deleted record. Do not claim global historical-name erasure. Record IDs must not be reused.

Serialize archive mutations. Coordinate database changes and file writes through temporary files and transient internal recovery state. A deletion is not successful until required log removal succeeds. On interruption, finish or undo the pending operation before allowing further writes or exports. Transient recovery state is not a retained deletion audit and is excluded from exports. Never export a half-applied edit or deletion.

## Artifact Replies And Upload History

Reply privately to a Discord submitter with the saved artifact ID, selected date basis, and embed preview. If an archive has a configured destination, also post there for every newly created artifact, including web submissions. Include archive name, artifact ID, description, identified characters, selected date and basis, contributor, and an image preview or appropriate file/video representation. Unidentified characters and unknown dates remain clearly labeled.

Contributors configure one destination per archive using exactly `/set-artifact-logs-channel` and `/remove-artifact-logs-channel`. The setting applies to everyone's new artifacts for that archive. Changing or removing it affects future posts only. The web app offers equivalent contributor controls. Keep destination and delivery state in the service operational database. The bot validates Discord channel visibility and send permissions. The service owns the resulting setting and queue, as described under [Discord Announcements Across Services](#discord-announcements-across-services).

Do not post a new announcement for failed intake, duplicate reuse, or an ordinary edit. Never update or remove earlier announcements after edits or deletion. Successful archival does not depend on announcement delivery. Report notification failure separately as saved-but-not-announced and avoid creating a duplicate artifact when retrying notification. The destination must be a sendable guild text channel where the bot can send embeds and required previews. The contributor must be able to view the chosen channel.

## Hosted Views

### Layout And Navigation

The owner's [layout sketch](assets/archivist-layout-sketch.png) shows the intended desktop arrangement. The final app uses the dark design tokens below rather than the sketch's white background.

At desktop width, the app has three columns. The left column lists servers and group chats as round icons. The center holds the current view. The right column lists every character in the archive with their picture, known name, and main account. Real names appear only on the character page. The set of listed characters does not change while browsing the timeline. Pictures and icons follow the timeline position, which is the date at the center of the visible timeline. A character uses their historical picture rule. A server or group chat uses its icon observation in effect at that date. Outside the timeline, pictures use the latest known observation.

Selecting a server or group chat opens its object view. Selecting a character opens their character page. The page shows their known name, aliases, a list of their accounts, main-account history, age, and acquaintance state, followed by their artifacts and events. Each account opens in its own window with its name and avatar history, memberships, fields, and Delete. It offers actions to filter the timeline to that character, open the graph around them, and edit permitted fields.

A top bar holds the archive switcher, view switcher, search, calendar, and account controls. Below the current view, a tray holds that view's actions, such as zoom, filters, layer toggles, and adding an artifact or event. Each view declares its own tray buttons, so the tray can differ between views and gain buttons later. The owner confirms the exact tray contents and the top bar in the prototype review described under [Delivery And Acceptance](#delivery-and-acceptance).

### Shared Search And Filters

Search character and account names and aliases, artifact descriptions, and event titles and descriptions using case-insensitive Unicode-normalized substring matching. No media-text extraction. Filters cover character, account, server, channel, event, media type, date basis, the unidentified-characters flag, and date range. Require every selected category to match and allow any selected value within a category. Keep filters shared across views within an archive. Clearing or switching archives clears incompatible IDs.

Default ordering is oldest first with stable ID tie-breaking. Put undated artifacts in an explicit searchable section rather than inventing dates. Date filters include duration and occurrence-window records whose bounds overlap the selected interval. Restrict graph counts and heatmap counts to the filtered records. Page lists and fetch only the visible timeline window.

### Horizontal Timeline And Calendar

The timeline stacks server and group-chat lanes above an event band and a month/year calendar ruler, with day, month, and year zoom. Dashes mean uncertainty throughout the timeline. Include a calendar modal in the top bar, with day selection moving to that period. Selecting a record opens details with permitted editing.

The owner selects a main server whose lane is always shown, closest to the event band. Every server and group chat has its own solid lane color, assigned automatically from a palette that reads well on the dark theme and editable afterward. The palette leaves out greens, which artifact dots use, and yellow, which server-change arrows use. A record in a guild channel or thread belongs to its server's lane. Direct messages and records with no known server or group chat use an Unassigned lane. Secondary lanes group filtered activity whose gaps are at most 90 calendar days, disappearing across larger gaps and reappearing with the same identity. The threshold is an archive setting. Each viewer may choose a main lane for their own view, as [Prototype Review Decisions](#prototype-review-decisions) describes under Lanes, and the archive's main server is the main lane until they do. The main lane is drawn unbroken from the first activity on any lane to the last. Every other lane except Unassigned branches off it with a dotted curve where each of its stretches starts and rejoins it where the stretch ends. Branches show when a lane was active and do not assert ancestry. Show a record linked to several lanes on each of them with one underlying record ID. Whether a single server's object view shows its channels as lanes is decided in the prototype review.

Artifacts appear as one dot per lane and day. At coarser zoom, a dot covers a week or month. A darker green means more artifacts in that period. A dot with a dashed outline contains at least one artifact whose selected date is estimated or comes from file metadata. Selecting a dot opens a gallery of that period's artifacts in historical order. The gallery shows a large preview, description, characters, and date with its basis, with previous and next controls, a thumbnail strip, and a link to full details. Retain every item in detail and list access.

Ranged events appear in the event band as labeled strips in their event color. Overlapping events are placed in parallel rows so none hides another. A duration is a solid strip, and an occurrence window is a dashed strip. Event colors are assigned automatically from the palette and are editable. Events do not recolor lanes.

Single-day events appear as red downward arrows with their names on their lanes. Several single-day events on one lane and day share an arrow with an expandable count. Server name and icon changes appear automatically as arrows in a separate color showing the new name and icon, because they mark the server's eras. A dated name that differs from the one in effect just before is a change; before any dated name, a place goes by its label. A first known icon is not a change. Each lane's label shows the name and icon in effect at the visible position. Account name changes, avatar changes, and character main-account changes form an optional marker layer, off by default. Tray toggles control each marker layer. Estimated events and markers are visibly labeled as estimates.

### Object Browser

Selecting a server or group chat in the left column opens its object view. A server shows its channel navigation beside the left column. The center lists the selected place's artifacts in historical order, not submission order. Dedicated quotes are excluded.

### Character Graph

Characters are nodes. Toggle separate layers for artifact co-occurrence, event co-occurrence, directed introduction, and overlapping server memberships. Count each shared artifact or event once per pair. Membership weight is the number of servers with known overlapping membership. Exclude unknown intervals from overlap counts: a membership with no join date is left out, and one with no leave date continues. Collapse accounts into their character node. Do not invent a composite relationship-strength score. Show the supporting records for a selected connection.

### Heatmap

Count one unit per dated artifact and one per event start or earliest possible occurrence day. Show artifact and event counts separately and identify estimates. Count an event once regardless of duration or lane duplication. Exclude undated artifacts and show their count separately. Clicking a day navigates the timeline using the same filters. Use archive-timezone day buckets for everyone.

### Album

The album shows every visible artifact as square tiles and nothing else, like a photo library. Tiles are grouped under month headings when sorted by date, with undated artifacts in their own section at the end. Contributors sort oldest first, newest first, or most recently added, and choose a small, medium, or large tile size. Shared filters apply. Tiles mark video, audio, unreadable files, and estimated or file-metadata dates. Selecting a tile opens the artifact's full details, with previous and next controls and arrow keys that step through the album in its current order. On 2026-12-02 the owner asked for the previous and next controls to stay in one place while the window resizes. They are translucent panels fixed at the screen's left and right edges, covering the middle of its height, in every window that steps through artifacts or pictures. The backdrop above and below them still closes the window.

### Leaderboard

The leaderboard ranks contributors by how many records they added, so the community can see who is building the archive. It counts the creator recorded on each artifact, event, character, account, server, channel, and missing-media request, so it adds no schema or stored state. It ranks Discord users only. Rows Archivist writes itself are left out. Only records that still exist count, because deletion removes a record and its log lines. Merging a character keeps only the surviving record's creator. Board gap cards are not counted.

Contributors choose what to count: artifacts, events, characters, accounts, places (servers and channels together), missing-media requests, or every kind together. Every row shows the count for one month and for all time, and either column ranks the board. Months follow the archive's timezone, as heatmap days do, and the viewer steps back to the month of the earliest counted record. Contributors with the same count share a rank, and the next rank is skipped. Within a tie, the other column's count and then the name set the order. A contributor appears only when they added something in the ranked period.

The website shows the top ten in a table with alternating row colors, gold, silver, and bronze for the first three ranks, and the viewer's row highlighted. When the viewer ranks lower, their row follows the top ten after a gap, and when they added nothing it shows their counts without a rank. Each row names the Discord account and the character it belongs to. The name comes from the archive account with that Discord ID, then from the contributor's latest website sign-in, and the Discord ID is always shown. Discord's `/leaderboard` posts the top five and the invoking contributor's rank in an embed. The owner requested the leaderboard on 2026-12-02.

### Prototype Review Decisions

The owner reviewed the clickable prototype on 2026-11-23 and approved it after three rounds. These decisions refine the sections above.

* **Top bar.** The product name is GuhBot Archivist. The calendar accepts a typed year, month, or day, such as `2020`, `Jul 2020`, or `Jul 15 2020`. A year opens year zoom on that year, a month opens month zoom, and a day opens day zoom on that day. Impossible dates are refused. The account menu at the top right holds the contributor's timezone and all-number date order, the same preferences Discord sets, and sign-out.
* **Notifications.** Short confirmations, such as a hidden lane, appear at the top middle of the screen.
* **Timeline movement.** Dragging pans the timeline. A mouse wheel or a sideways trackpad swipe moves through time. Ctrl with the wheel, or a trackpad pinch, steps between the zoom levels.
* **Lanes.** Each viewer can reorder lanes by dragging a grip beside the lane name, or with the arrow keys on a focused grip, and hide a lane. Hidden lanes are listed in a Lanes control with a reset. A star beside the lane name, or a choice in the Lanes control, makes any lane but Unassigned the main lane, which the other lanes branch off, and selecting the star again leaves no main lane. The order, hidden lanes, and main lane are local to the viewer's browser. They are not archive data and do not change anyone else's view. The archive's main server is the main lane until the viewer chooses, and its lane starts closest to the event band.
* **Markers.** Arrows have a fixed shape that a short lane cannot distort, and labels sit beside their arrow, shortened before the next arrow so text never covers one. The tray legend explains red event arrows and server-change arrows. The character-change layer shows pictures only: a new avatar shows the new picture, and a name or main-account change shows the character's picture at that time. The details are in the tooltip and on the character page.
* **Places.** A server's page switches in the tray between a list and channel lanes. Channel lanes use the timeline's shaded dots, one per period, with the period chosen so dots stay apart. Edit Place opens a dialog for the kind, Discord ID, lane color, dated names and icons, and channels. Names and icons show their actual images where known.
* **Graph.** A deterministic force layout places the nodes. Every pair of characters pushes apart, and each visible connection pulls its pair together in proportion to what the visible layers count for that pair, so groups form by connection. The same data always gives the same picture, with no live simulation. The pull only places nodes; no strength score is shown. Circles grow with their connections, lines are thin, and pointing at a character highlights their connections. The wheel or a pinch zooms around the pointer, dragging pans, and the tray offers zoom out, zoom in, and fit. Selecting a line opens an album of every artifact the two characters share, or the supporting records when they share none.
* **Character page.** Fact labels such as Real name, Birth date, and Met in person are bold, and an unknown value reads "unknown". Account history shows the actual avatar images. Selecting the character's picture opens an album of every picture they have had, oldest first, with each picture's account and start date, then the fallback picture. Animated GIF avatars play as uploaded. They are served as the original file rather than a still preview.
* **Heatmap.** The viewer can zoom the heatmap so its cells are large enough to read and select.
* **Discord IDs.** A Discord ID encodes when its account, server, channel, or message was created. Detail views show that creation date wherever an ID is known, derived without a network request. A contributor may fetch an account's current name and avatar, or a server's current name and icon where the bot can see it, from Discord. A fetch records what Discord returns as an observation dated the day of the fetch. It never backdates a current picture into the past.

## Standalone Service, Bot API, And Operations

Archivist runs as its own process and container with its own data volume. Starting the service starts the website and API. The host operator controls its lifecycle through normal service deployment. A bot restart neither starts nor stops the website. The website remains usable when the bot is offline. Service downtime makes Archivist commands unavailable with a useful private error and leaves unrelated bot modules running.

Test on localhost first. Remote deployments use a configured public address and an external HTTPS reverse proxy. A separately configured bot API address may use the same origin or private service networking. Do not build certificate, tunnel, or router automation. Service shutdown finishes or aborts operations consistently, closes the listener, and closes its databases. Remove `/archivist-admin web start` and `stop` at cutover. A retained status command may report API reachability but cannot control the service process.

### Service Boundary

The website and API own the application rules, databases, original media, staging, duplicate reviews, edit logs, whitelists, preferences, exports, and announcement records. The Discord bot calls that API. It keeps interaction handling and Discord delivery, with no local archive database, copied whitelist, or fallback writer.

The core in `src/archivist/` was deliberately kept independent of the Discord bot. Preserve that boundary when relocating it into `apps/server`. Environment reads belong to the service entry point and configuration module. The service uses Discord's OAuth endpoints directly for sign-in and does not need the bot's gateway connection or bot token to authenticate browser users. [Discord's OAuth documentation](https://docs.discord.com/developers/topics/oauth2) describes the authorization-code flow.

The browser uses the service's same-origin JSON routes and session cookies. The bot calls the same underlying operations using a service credential and the invoking Discord user. Do not expose internal database handles, file paths, or media-storage access to the bot. Types or a generated API client may describe the transport contract, but must not reintroduce database or application-rule dependencies into Discord.

### Bot Authentication And Acting Users

The following is the proposed initial transport contract. Its implementation must be checked against the work already underway in `GuhBot.Archivist`.

* Generate a separate service credential with at least 32 cryptographically random bytes. An operator can generate one locally with `openssl rand -hex 32`. This is not the Discord bot token, OAuth client secret, or browser session secret. Never print a real credential in chat, request logs, error messages, or committed files.
* Configure the credential as `ARCHIVIST_SERVICE_TOKEN` in the service environment and the bot environment. This first version supports one trusted bot integration. The service compares fixed-size digests in constant time. A future key-management interface is not required for this migration.
* Send it only in `Authorization: Bearer <credential>`, never in an address, browser bundle, cookie, or artifact. Use HTTPS outside localhost. A private network is not a substitute for credential authentication. Disable redirects on authenticated bot calls so credentials cannot be forwarded to another destination. Header transport and protection of bearer credentials follow the [bearer-token specification](https://www.rfc-editor.org/rfc/rfc6750).
* Every operation performed for a contributor also sends `X-Archivist-User` with the Discord user ID taken from the verified Discord interaction. The service accepts this assertion only after authenticating the bot credential. It resolves current owner and whitelist access itself. Actor IDs in a browser header or JSON body cannot impersonate another user.
* Treat the bot credential as permission to act for users. It is a trusted integration secret with significant authority. It does not make every command an owner operation. Administrative routes require an acting user who the service recognizes as an owner.
* Actorless integration routes are narrow and explicit, such as claiming and reporting announcements. They require the service credential and cannot perform arbitrary archive mutations or set owner status.
* Missing or invalid credentials fail closed. An invalid bearer token must not fall back to a browser session. Requests mixing credentials must use an explicit, tested rule. The proposed rule rejects bearer credentials combined with a browser session cookie.
* Browser mutations retain same-origin checks. Only an authenticated bot request uses the machine-client path without an Origin header. An actor header alone never bypasses browser protections. Service authentication does not issue a browser session.
* Keep the raw credential in deployment secret configuration rather than archive or operational records. Redact authentication headers. Rotate it by generating a new value, updating both deployments, and restarting or reloading the service. The old value stops working when the service adopts the replacement. Disabling bot authentication must leave browser access working. Rotation does not require resetting browser sessions.

This separates integration authentication from per-user authorization. Apply access checks at every endpoint, as the [REST security guidance](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html) recommends. Do not add user API keys, anonymous archive access, or a second password login as part of this split.

### Bot Request And Media Contract

Retained Discord commands translate interaction inputs into API requests and translate structured responses back into private replies, embeds, autocomplete choices, and confirmation forms. The service remains authoritative for date interpretation, archive selection, versions, references, source identity, and duplicate-review tokens.

For Discord attachments, the bot forwards the original bytes through an authenticated upload with the original attachment ID and source metadata. Source assertions reserved for Discord intake require the service credential. A browser cannot claim to be a Discord attachment. The service still checks real format and size, preserves bytes, and commits the artifact. Drive links are resolved and downloaded by the service with its own optional Drive API key. The bot does not fetch, extract metadata, or create media paths as a second implementation.

Use explicit request deadlines, bounded error replies, and the existing error shape. Safe reads may be retried within limits. Never blindly retry a mutation after a timeout, because the service may have committed it. Artifact source identity and duplicate review provide a reconciliation path for intake. Other ambiguous writes must be re-read for review unless a tested idempotency contract has been added. A failure does not trigger local database fallback. A bot outage may expire interaction forms, while saved artifacts and browser sessions remain intact.

The service owns duplicate-review state. The bot keeps only the interaction controls and service-issued token, bound to the same acting user, archive, and expected version. Data entry and review expiry rules remain unchanged.

### Discord Announcements Across Services

A newly created artifact queues an upload announcement in service-owned operational state if a logs channel is configured. The bot polls a bounded authenticated queue, claims work with a lease, posts to Discord, and reports the result using the claim identity. No public bot callback listener or permanent browser connection is required.

Queue creation must recover consistently with artifact creation. If the bot is offline, the artifact remains saved and the queue survives service restarts. Existing published messages remain unchanged after edits or deletion. Duplicate intake and ordinary edits do not queue another announcement. Never send a queued post for an artifact deleted before delivery. Preserve the submission values for delayed upload-history messages rather than replacing them with later edits.

Unclaimed queued work can wait for reconnection. A claimed delivery whose outcome is unknown becomes indeterminate and must not be blindly resent, including after lease expiry, lost acknowledgment, or migration. Distinguish queued, sent, failed, and indeterminate outcomes in responses. A successful archival response must not wait indefinitely for the bot or imply that a queued announcement was delivered.

Logs-channel commands remain in Discord. The bot checks that the contributor can view the destination and that it can send the required messages, then submits the validated setting as that contributor. The service checks archive authorization and stores the setting. Web configuration may be retained only when it can obtain the same fresh Discord checks through the integration. It must return an actionable unavailable result when validation cannot be completed, while normal archive operations continue. A browser-supplied channel ID or a historical cached result is insufficient proof of Discord permission.

### Exports And Portable Archives

Only a service owner exports. The retained Discord administration command may request a job through the API. Create a consistent snapshot under the archive write lock, release it before compression, and zip the complete portable folder. Include its database, log, originals, previews, and retained unreferenced media. Exclude operational state, transient recovery files, credentials, sessions, and other archives.

Write each zip into `archivist-exports/` on the service host, outside the portable archive folder. Rename its temporary file only when complete. The API returns job state and owner-visible export information. The bot must not suggest that the file exists on its own host or upload the archive to Discord. The owner copies it from the service host and deletes it when done. A restart during compression fails the job and removes its partial file. Restoring/registering an exported archive remains owner-only and grants no old whitelist access.

### Migration Sequence

These are implementation stages, not claims that work has already passed.

| Stage | Work | Required Evidence |
| --- | --- | --- |
| `S0` Reconcile And Decide | Inventory both branches and in-progress changes. Apply the confirmed owner identity, website admission, and command naming decisions. Keep this document canonical until its deliberate transfer | Record source commits and confirmed decisions without overwriting concurrent work |
| `S1` Port Current Features | Reconcile the earlier server import with bot changes through `1f83f66`. Move the existing frontend and its assets into the service workspace. Preserve the archive schema | Existing core and web tests and browser flows pass in the service repository. No Graph, Board, or character-page completion is claimed by moving files |
| `S2` Establish The Service | Finish entry point, persistent operational storage, owner bootstrap, Discord sign-in, admission checks, and service credential authentication | Website starts independently. Sign-in, session revocation, actor impersonation refusal, key rejection, and owner/member tests pass without a running bot |
| `S3` Connect The Bot | Replace archive imports and database calls with an API adapter. Preserve guild registration, commands, private replies, versions, and source identity. Add logs-channel validation and the polling worker | Bot contract tests and joint fixture checks prove commands, uploads, duplicate reviews, announcements, and outage behavior over HTTP |
| `S4` Rehearse Data Transfer | Work on consistent copies of archive folders and the bot operational database. Import only Archivist operational rows. Validate conflicts and recover interrupted work | IDs, record and link counts, file hashes, edit logs, settings, whitelists, preferences, and integrity checks match. AFK and unrelated bot rows remain unchanged |
| `S5` Cut Over Once | Quiesce Archivist writes and exports, finish recovery, take a final backup and copy, validate it, then enable only the service writer and API-backed bot. With no real data yet, nothing is copied | Both clients see the same records. No bot archive mounts, in-process listener, or fallback writer remains. Transfer canonical docs and update deployment instructions |
| `S6` Complete And Validate | Finish the remaining website features and the original release checks in the service repository | `M4` and `M5` acceptance evidence passes against the split deployment, including restore tests |

The source operational database is opened read-only during import. Copy archive registry rows, per-archive whitelists, timezone and date-order preferences, remembered selections, logs-channel destinations, announcement history, and export history. Do not copy AFK rows, Discord bot secrets, sign-in states, or browser sessions. Require a fresh Discord sign-in on the service. Regenerate service and session secrets rather than transferring them through archive files. Existing finished exports remain on their original host unless deliberately copied, and imported status must report missing files honestly.

Keep archive databases at their existing schema versions and preserve every archive and record ID. New queue or integration state uses additive operational migrations. Do not reset or rebuild historical data to obtain a clean deployment. Conflicting registry names, missing folders, unsupported versions, invalid paths, and mismatched data stop the affected cutover for review. Re-running import must not overwrite different destination rows silently.

Never allow both deployments to accept archive writes during the transfer. Before new service writes, a failed rehearsal can return to the untouched bot deployment. After service writes begin, rollback requires quiescing writes and reconciling the current service data. Restarting an old bot database copy would lose changes. Keep both repository revisions and the validated backup until joint verification is complete.

### Migration Decisions

The owner confirmed these choices on 2026-11-24. They supersede the earlier in-bot hosting direction.

| Decision | Confirmed Behavior |
| --- | --- |
| Website admission | Keep per-archive whitelists. Only service owners or members of at least one archive may enter the application. Removing the final membership denies the next request |
| Service owner source | Configure explicit Discord user IDs in `ARCHIVIST_OWNER_IDS`, independent of the bot application owner or team |
| Contributor commands | Use `/archive` and `/a`, retaining the existing contributor operations as API wrappers. Replace `/archivist` registration at cutover and keep the archive option last |
| Data ownership | `GuhBot.Archivist` is the single archive writer and stores the existing portable schema. The bot holds no archive data or fallback copy |
| Contribution interface | The web interface is primary. Existing Discord contribution operations remain available through the API |
| Integration credential | Use a separately generated bot service credential in server-side environment configuration, with an authenticated acting Discord user for contributor requests |
| Real data | None exists yet. The cutover moves no data, so `S5` is running only the service and the API-backed bot, and transferring this plan |
| Browser checks | Run locally against the seeded sample archive, not in CI, to keep runner cost down. CI runs the server suites and repository checks |
| Capacity | Archives are expected to stay under 200 characters. No capacity benchmark or performance measurement is required |
| Website feedback | Every view's tray has one round add button with a menu instead of separate add buttons. Artifacts choose where they are from, a server, channel, or group chat, so the timeline puts them in that lane. The timeline's legend is behind a Legend button, and its ruler keeps day, month, and year labels on separate rows |
| Website feedback, third round | The owner decided these on 2026-11-25. Characters, accounts, servers, and group chats have Delete buttons that stay disabled, naming what still links to the record, until those links are removed. A character's accounts form one list, and each opens in its own window with its picture, names, dates, fields, and Delete. Every dated history entry's name and dates can be edited later, such as filling in an unknown date. With `DISCORD_BOT_TOKEN` set, an account's current avatar is fetched from its Discord ID, dated the day it was fetched. A time typed without a zone is read in the contributor's timezone, falling back to the archive's, without a confirmation step. The characters column shows each character's main account instead of their real name. The timeline has a Today button. The graph keeps characters at least 48 pixels apart. The album keeps one window open while stepping, and shows file sizes and, unfiltered, the archive's total size |
| Website feedback, fourth round | The owner decided these on 2026-11-25. The board drops its Resolved bucket and keeps no record of what was found or done, as [Bucket Transitions](#bucket-transitions) describes. Selecting a missing-media request opens it for editing, with its description, dates, characters, events, priority, notes, and Delete. Selecting a gap card opens its priority and notes, with a button that opens its record to fill in what is missing. Cards keep their bucket's width and wrap long titles. A character's account list scrolls inside its box. An artifact window scrolls only vertically and wraps long words. Each timeline dot sits on its artifacts' average day instead of the middle of its week or month, so it reads in the right order against event arrows at every zoom, and only dots that would overlap are moved apart |
| Website feedback, fifth round | The owner decided these on 2026-12-03. Each viewer picks the timeline's main lane with a star beside the lane name, kept in their browser like lane order so it changes no one else's view and needs no schema change. The archive's main server stays the default. The main lane runs unbroken from the first activity to the last, and the other lanes, except Unassigned, branch off it and rejoin it with dotted curves, as [Horizontal Timeline And Calendar](#horizontal-timeline-and-calendar) describes. The website's tab icon is the GuhBot logo. Choosing an artifact to flag for date research lists only each match's description and date, without pictures |
| Website feedback, second round | File fields are dashed drop boxes that show the chosen file on its own line, and the website's file picker lists `.ogg`, `.oga`, and `.opus` by name so Discord voice messages can be chosen. Character chips show each character's latest picture. The event form has one place field, like the artifact form. Every window keeps its Save in a footer that stays in view, and Save refuses typed text that was never added to a field instead of dropping it |
| Command servers | The servers with contributor commands live in the bot's `guhbot.db`, not in a setting. Service owners add, remove, and list them with `/archivist-admin server`, and each change updates that server's commands without a restart. `ARCHIVIST_GUILD_IDS` only seeds the list once. Per-archive member whitelists stay in the service, because the website checks them at sign-in without the bot |

No product decision remains open from the three questions asked in this planning pass. Implementation must still reconcile and test the target repository's unfinished work against this contract. The standalone local viewer remains outside this request. Work observed in the sibling repository does not by itself add it to the accepted scope.

## Exact Data Contract

### Shared Field Rules

Use generated stable `crypto.randomUUID()` identifiers for internal records and text for external Discord and Drive IDs. Every archive has independent identity space. Foreign keys inside its database never point into the operational database or another archive.

A writable parent record has `id`, positive `version`, creation timestamp, creator Discord ID, and update timestamp. Dates of creation and update are zero-offset timestamps. Historical date values are separate. Empty optional text is normalized to null. Required names are 1 to 100 characters, event titles 1 to 200, descriptions 1 to 20,000, and reasons and research notes 1 to 10,000 when supplied. Reject blank required values after trimming. Server, channel, and event colors are lowercase `#rrggbb` values. The application assigns each from a palette at creation, and contributors may change it. Do not silently truncate stored descriptions to Discord embed limits. Truncate only the visible embed text and offer full details.

The schema below fixes column names, storage types, nullability, defaults, uniqueness, foreign keys, and deletion actions. Application validators additionally enforce real calendar dates, timezone rules, cross-field semantics, minimum relationship counts, and permitted target kinds. These validations are shared by both interfaces. A reader validates schema version and treats invalid relationships as archive errors rather than guessing.

`date_values` is an immutable assertion with one value kind. `day` is a calendar date. `instant` is milliseconds since the Unix epoch plus its original text and interpretation timezone. `unknown_local` preserves a source local date and time without inventing an instant. `archive_day` is a derived day cache for queries, not a replacement assertion. Recompute it and dependent date indexes when archive display timezone changes. Such cache maintenance does not invent an edit to historical source data. Remove unreferenced date rows after a successful mutation. Media rows and files remain as already specified.

Artifact `selected_date_id` equals the first non-null exact, estimated, or file date. Exact assertions may use `day` or `instant`. Artifact estimates use `day`. File metadata may use any date kind. Event estimates and all uncertainty windows use calendar days. Check start and end ordering in shared validation, including instant order when both bounds are instants.

History rows and relationship rows are owned or linked data edited through their parent operation. Log them using the affected surviving parent record identity. Character merges reassign both current and historical references, including request characters, bot owners, and main accounts, before deleting the losing character and removing its own earlier log entries. Conflicting current account ownership requires a reviewed choice.

For request creation, validate at least one `request_characters` row (`request_people` before schema version 3) in the transaction before commit. An event used as `anchor_event_id` cannot be deleted, even if the request is Unrecoverable, until that assertion is replaced. The schema still allows the `resolved` status and the `request_artifacts` table from version 1, but no current operation writes either. Opening an archive deletes any request or gap card an earlier version left `resolved`, along with its edit-log lines, in one journaled mutation.

### Embedded Metadata Field Map

Read raw metadata tags using ExifTool without changing originals or inferring timezones from geolocation. Ignore `FileCreateDate`, `FileModifyDate`, `FileAccessDate`, tool execution time, and filesystem directory dates, which describe the server's copy. Do not accept `.png` modification-time tags as creation dates. The last-resort date for a website upload comes from the uploader's browser instead, as [Artifact Dates](#artifact-dates) describes.

| Formats | Original-Capture Priority | Creation Fallback |
| --- | --- | --- |
| `.jpg`, `.jpeg`, `.png`, and `.webp` | Embedded `DateTimeOriginal`, including matching subsecond and original-offset tags, or embedded `DateCreated` | Embedded `CreateDate` with its own matching offset, then a valid embedded creation-time field |
| `.gif` | A recognized embedded original-capture tag if actually present | A recognized embedded creation tag if present, otherwise unknown |
| `.mp4`, `.mov`, and `.m4a` | Embedded `DateTimeOriginal` or offset-bearing media `CreationDate` | Embedded container `CreateDate`, preserving unknown timezone when the source field does not establish one |
| `.webm` and `.mkv` | Matroska `DateUTC`, which is in UTC by definition | None |
| `.avi` and `.wav` | RIFF `DateTimeOriginal` | RIFF `DateCreated` (the `ICRD` chunk) |
| `.mp3`, `.ogg`, and `.flac` | None, because their date tags hold a recording's release date or year | None |

Retain group-qualified raw tag names and values in `metadata_json`. Do not combine an offset from one metadata field with another field's date. If a library normalizes dates, retain raw values so its interpretation can be checked. A known source-standard offset may be used only with that field's documented basis. Malformed dates, same-priority conflicts, and absent dates remain unknown pending explicit correction. Manual historical dates continue to override the metadata default.

### Archive Schema Draft

This is the initial archive schema. It is implemented as migration version 1 in [archive-schema.ts](../../apps/server/src/archivist/migrations/archive-schema.ts) in the service, which must match this block. Additional migrations must update the embedded version and `PRAGMA user_version` together, preserve existing data, and back up before destructive changes. Refuse writes to a newer unsupported schema. Version checks use `>= 1` so later migrations need not rebuild the metadata table. Code refuses versions newer than it supports. There is no automatic downgrade.

```sql
PRAGMA foreign_keys = ON;

PRAGMA user_version = 1;

CREATE TABLE date_values (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('day', 'instant', 'unknown_local')),
  original_text TEXT NOT NULL,
  calendar_day TEXT,
  instant_ms INTEGER,
  local_datetime TEXT,
  timezone TEXT,
  archive_day TEXT NOT NULL,
  CHECK ((kind = 'day' AND calendar_day IS NOT NULL AND instant_ms IS NULL AND local_datetime IS NULL AND timezone IS NULL) OR (kind = 'instant' AND instant_ms IS NOT NULL AND calendar_day IS NULL AND local_datetime IS NULL AND timezone IS NOT NULL) OR (kind = 'unknown_local' AND calendar_day IS NOT NULL AND local_datetime IS NOT NULL AND instant_ms IS NULL AND timezone IS NULL))
);

CREATE TABLE media (
  id TEXT PRIMARY KEY,
  original_path TEXT NOT NULL UNIQUE,
  preview_path TEXT UNIQUE,
  original_filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_length INTEGER NOT NULL CHECK (byte_length BETWEEN 1 AND 104857600),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  metadata_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata_json)),
  created_at TEXT NOT NULL
);

CREATE TABLE characters (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  known_name TEXT NOT NULL CHECK (length(trim(known_name)) BETWEEN 1 AND 100),
  real_name TEXT,
  birth_day TEXT,
  met_in_person TEXT NOT NULL DEFAULT 'unknown' CHECK (met_in_person IN ('unknown', 'yes', 'no')),
  fallback_media_id TEXT REFERENCES media(id) ON DELETE RESTRICT
);

CREATE TABLE character_aliases (
  id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
  observed_date_id TEXT REFERENCES date_values(id),
  UNIQUE (character_id, name, observed_date_id)
);

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  discord_id TEXT UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('human', 'bot')),
  label TEXT NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 100),
  character_id TEXT REFERENCES characters(id) ON DELETE RESTRICT,
  CHECK (kind = 'human' OR character_id IS NULL)
);

CREATE TABLE account_ownerships (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE RESTRICT,
  start_date_id TEXT REFERENCES date_values(id),
  end_date_id TEXT REFERENCES date_values(id)
);

CREATE TABLE character_main_accounts (
  id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  observed_date_id TEXT REFERENCES date_values(id)
);

CREATE TABLE account_names (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  discriminator TEXT,
  observed_date_id TEXT REFERENCES date_values(id)
);

CREATE TABLE account_avatars (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  media_id TEXT NOT NULL REFERENCES media(id),
  observed_date_id TEXT REFERENCES date_values(id)
);

CREATE TABLE bot_owners (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE RESTRICT,
  PRIMARY KEY (account_id, character_id)
);

CREATE TABLE servers (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  discord_id TEXT UNIQUE,
  label TEXT NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 100),
  color TEXT NOT NULL CHECK (color GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]')
);

CREATE TABLE server_names (
  id TEXT PRIMARY KEY,
  server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  observed_date_id TEXT REFERENCES date_values(id)
);

CREATE TABLE server_icons (
  id TEXT PRIMARY KEY,
  server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  media_id TEXT NOT NULL REFERENCES media(id),
  observed_date_id TEXT REFERENCES date_values(id)
);

CREATE TABLE server_owners (
  id TEXT PRIMARY KEY,
  server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE RESTRICT,
  observed_date_id TEXT REFERENCES date_values(id)
);

CREATE TABLE channels (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  discord_id TEXT UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('guild_channel', 'thread', 'direct_message', 'group_chat')),
  server_id TEXT REFERENCES servers(id) ON DELETE RESTRICT,
  parent_channel_id TEXT REFERENCES channels(id) ON DELETE RESTRICT,
  label TEXT NOT NULL,
  icon_media_id TEXT REFERENCES media(id),
  color TEXT NOT NULL CHECK (color GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'),
  CHECK ((kind IN ('guild_channel', 'thread') AND server_id IS NOT NULL) OR (kind IN ('direct_message', 'group_chat') AND server_id IS NULL)),
  CHECK ((kind = 'thread' AND parent_channel_id IS NOT NULL) OR (kind <> 'thread' AND parent_channel_id IS NULL))
);

CREATE TABLE channel_names (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  observed_date_id TEXT REFERENCES date_values(id)
);

CREATE TABLE memberships (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE RESTRICT,
  joined_date_id TEXT REFERENCES date_values(id),
  left_date_id TEXT REFERENCES date_values(id)
);

CREATE TABLE introductions (
  id TEXT PRIMARY KEY,
  introducer_id TEXT NOT NULL REFERENCES characters(id) ON DELETE RESTRICT,
  introduced_id TEXT NOT NULL REFERENCES characters(id) ON DELETE RESTRICT,
  date_id TEXT REFERENCES date_values(id),
  CHECK (introducer_id <> introduced_id)
);

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  description TEXT NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 20000),
  date_kind TEXT NOT NULL CHECK (date_kind IN ('single', 'duration', 'occurrence_window')),
  certainty TEXT NOT NULL CHECK (certainty IN ('exact', 'estimated')),
  start_date_id TEXT NOT NULL REFERENCES date_values(id),
  end_date_id TEXT REFERENCES date_values(id),
  exact_basis TEXT,
  disputed_reason TEXT,
  color TEXT NOT NULL CHECK (color GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'),
  CHECK ((date_kind = 'single' AND end_date_id IS NULL) OR (date_kind <> 'single' AND end_date_id IS NOT NULL)),
  CHECK (certainty <> 'exact' OR length(trim(coalesce(exact_basis, ''))) > 0)
);

CREATE TABLE artifacts (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  media_id TEXT NOT NULL UNIQUE REFERENCES media(id),
  description TEXT NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 20000),
  source_provider TEXT NOT NULL CHECK (source_provider IN ('drive', 'discord_attachment', 'web_upload')),
  source_key TEXT NOT NULL,
  source_url TEXT,
  source_resource_key TEXT,
  submission_guild_id TEXT,
  submission_channel_id TEXT,
  submission_message_id TEXT,
  exact_date_id TEXT REFERENCES date_values(id),
  exact_basis TEXT,
  estimated_date_id TEXT REFERENCES date_values(id),
  estimate_reason TEXT,
  file_date_id TEXT REFERENCES date_values(id),
  selected_date_id TEXT REFERENCES date_values(id),
  identification_state TEXT NOT NULL DEFAULT 'unreviewed' CHECK (identification_state IN ('unreviewed', 'incomplete', 'complete')),
  UNIQUE (source_provider, source_key),
  CHECK (selected_date_id IS coalesce(exact_date_id, estimated_date_id, file_date_id)),
  CHECK (exact_date_id IS NULL OR length(trim(coalesce(exact_basis, ''))) > 0),
  CHECK (estimated_date_id IS NULL OR length(trim(coalesce(estimate_reason, ''))) > 0)
);

CREATE TABLE artifact_people (
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE RESTRICT,
  PRIMARY KEY (artifact_id, character_id)
);

CREATE TABLE artifact_accounts (
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  PRIMARY KEY (artifact_id, account_id)
);

CREATE TABLE artifact_servers (
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE RESTRICT,
  PRIMARY KEY (artifact_id, server_id)
);

CREATE TABLE artifact_channels (
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
  PRIMARY KEY (artifact_id, channel_id)
);

CREATE TABLE artifact_events (
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  PRIMARY KEY (artifact_id, event_id)
);

CREATE TABLE event_people (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE RESTRICT,
  PRIMARY KEY (event_id, character_id)
);

CREATE TABLE event_servers (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  server_id TEXT NOT NULL REFERENCES servers(id) ON DELETE RESTRICT,
  PRIMARY KEY (event_id, server_id)
);

CREATE TABLE event_channels (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE RESTRICT,
  PRIMARY KEY (event_id, channel_id)
);

CREATE TABLE research_requests (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  description TEXT NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 20000),
  constraint_kind TEXT NOT NULL CHECK (constraint_kind IN ('approximate_day', 'date_range', 'before_date', 'before_event', 'after_event')),
  start_day TEXT,
  end_day TEXT,
  anchor_event_id TEXT REFERENCES events(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'needed' CHECK (status IN ('needed', 'resolved', 'unrecoverable')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('critical', 'high', 'medium', 'low')),
  research_notes TEXT,
  unrecoverable_reason TEXT,
  CHECK ((constraint_kind IN ('approximate_day', 'before_date') AND start_day IS NOT NULL AND end_day IS NULL AND anchor_event_id IS NULL) OR (constraint_kind = 'date_range' AND start_day IS NOT NULL AND end_day IS NOT NULL AND end_day >= start_day AND anchor_event_id IS NULL) OR (constraint_kind IN ('before_event', 'after_event') AND start_day IS NULL AND end_day IS NULL AND anchor_event_id IS NOT NULL)),
  CHECK (status <> 'unrecoverable' OR length(trim(coalesce(unrecoverable_reason, ''))) > 0)
);

CREATE TABLE request_people (
  request_id TEXT NOT NULL REFERENCES research_requests(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE RESTRICT,
  PRIMARY KEY (request_id, character_id)
);

CREATE TABLE request_events (
  request_id TEXT NOT NULL REFERENCES research_requests(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  PRIMARY KEY (request_id, event_id)
);

CREATE TABLE request_artifacts (
  request_id TEXT NOT NULL REFERENCES research_requests(id) ON DELETE CASCADE,
  artifact_id TEXT NOT NULL REFERENCES artifacts(id) ON DELETE CASCADE,
  PRIMARY KEY (request_id, artifact_id)
);

CREATE TABLE gap_cards (
  id TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('unreadable_media', 'missing_people', 'account_character', 'undated', 'missing_evidence', 'date_research', 'custom')),
  artifact_id TEXT REFERENCES artifacts(id) ON DELETE CASCADE,
  account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,
  event_id TEXT REFERENCES events(id) ON DELETE CASCADE,
  character_id TEXT REFERENCES characters(id) ON DELETE CASCADE,
  server_id TEXT REFERENCES servers(id) ON DELETE CASCADE,
  field_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'needed' CHECK (status IN ('needed', 'resolved', 'unrecoverable')),
  priority TEXT NOT NULL CHECK (priority IN ('critical', 'high', 'medium', 'low')),
  reason TEXT,
  CHECK ((artifact_id IS NOT NULL) + (account_id IS NOT NULL) + (event_id IS NOT NULL) + (character_id IS NOT NULL) + (server_id IS NOT NULL) = 1),
  CHECK (status <> 'unrecoverable' OR length(trim(coalesce(reason, ''))) > 0),
  UNIQUE (kind, artifact_id, field_name),
  UNIQUE (kind, account_id, field_name),
  UNIQUE (kind, event_id, field_name),
  UNIQUE (kind, character_id, field_name),
  UNIQUE (kind, server_id, field_name)
);

CREATE TABLE archive_meta (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  archive_id TEXT NOT NULL UNIQUE,
  schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
  name TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'America/Toronto',
  main_server_id TEXT REFERENCES servers(id) ON DELETE RESTRICT,
  lane_gap_days INTEGER NOT NULL DEFAULT 90 CHECK (lane_gap_days >= 1),
  colors_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(colors_json)),
  created_at TEXT NOT NULL
);

CREATE INDEX date_archive_day ON date_values(archive_day, id);

CREATE INDEX artifact_selected_date ON artifacts(selected_date_id, id);

CREATE INDEX event_start_date ON events(start_date_id, id);

CREATE INDEX event_end_date ON events(end_date_id);

CREATE INDEX request_anchor ON research_requests(anchor_event_id);

CREATE INDEX request_status_priority ON research_requests(status, priority, id);

CREATE INDEX gap_status_priority ON gap_cards(status, priority, id);

CREATE INDEX artifact_people_reverse ON artifact_people(character_id, artifact_id);

CREATE INDEX artifact_event_reverse ON artifact_events(event_id, artifact_id);

CREATE INDEX artifact_server_reverse ON artifact_servers(server_id, artifact_id);

CREATE INDEX artifact_channel_reverse ON artifact_channels(channel_id, artifact_id);

CREATE INDEX artifact_account_reverse ON artifact_accounts(account_id, artifact_id);

CREATE INDEX event_people_reverse ON event_people(character_id, event_id);

CREATE INDEX event_server_reverse ON event_servers(server_id, event_id);

CREATE INDEX event_channel_reverse ON event_channels(channel_id, event_id);

CREATE INDEX main_account_character ON character_main_accounts(character_id);

CREATE INDEX membership_server ON memberships(server_id, account_id);

CREATE INDEX request_people_reverse ON request_people(character_id, request_id);

CREATE INDEX request_artifact_reverse ON request_artifacts(artifact_id, request_id);
```

Migration version 2 applies the owner's 2026-11-23 rehearsal decisions. Exact dates no longer need a basis, and identification becomes a yes/no flag. SQLite cannot drop a `CHECK` constraint, so it rebuilds `artifacts` and `events` with their data, following SQLite's documented table rebuild with foreign keys off and a full `foreign_key_check` before commit. `exact_basis` stays as a nullable column and keeps earlier values. `identification_state` becomes `unidentified_people`, set to 1 where it was `incomplete`. The other columns, constraints, and indexes are unchanged.

```sql
PRAGMA user_version = 2;

-- artifacts: drop CHECK (exact_date_id IS NULL OR length(trim(coalesce(exact_basis, ''))) > 0)
-- artifacts: replace identification_state with
unidentified_people INTEGER NOT NULL DEFAULT 0 CHECK (unidentified_people IN (0, 1))

-- events: drop CHECK (certainty <> 'exact' OR length(trim(coalesce(exact_basis, ''))) > 0)
```

Migration version 3 applies the owner's 2026-11-23 terminology decision to say "character" rather than "people". The three link tables and their reverse indexes, the artifact flag column, and one board card kind are renamed. `gap_cards` is rebuilt the same way as in version 2, because its kind list is a `CHECK` constraint. Every row is kept. Edit-log lines written before version 3 keep the old field names `people` and `unidentifiedPeople`, since the log is never rewritten.

```sql
PRAGMA user_version = 3;

ALTER TABLE artifact_people RENAME TO artifact_characters;
ALTER TABLE event_people RENAME TO event_characters;
ALTER TABLE request_people RENAME TO request_characters;
-- each *_people_reverse index is recreated as *_characters_reverse
ALTER TABLE artifacts RENAME COLUMN unidentified_people TO unidentified_characters;

-- gap_cards: kind 'missing_people' becomes 'missing_characters'
```

### Operational Schema Draft

The following is the existing operational schema originally added to `GuhBot.Discord`'s `guhbot.db`. Keep its table identities during the move into service-owned `operational.db`. The importer copies only Archivist rows and leaves the source database and its AFK data unchanged. New service-specific state, including announcement claims, uses additive operational migrations. The existing `archivist_schema` version record continues independently of each archive database's version. Pending service review and staged upload tokens expire after 15 minutes and may live in memory. A service restart invalidates those pending actions, not saved archive data or persisted browser sessions. Bot interaction controls may also expire when the bot restarts.

```sql
PRAGMA foreign_keys = ON;

CREATE TABLE archivist_schema (
  singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
  version INTEGER NOT NULL CHECK (version >= 1)
);

CREATE TABLE archivist_archives (
  archive_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  relative_path TEXT NOT NULL UNIQUE,
  registered_at TEXT NOT NULL,
  registered_by TEXT NOT NULL
);

CREATE TABLE archivist_whitelist (
  archive_id TEXT NOT NULL REFERENCES archivist_archives(archive_id) ON DELETE CASCADE,
  discord_user_id TEXT NOT NULL,
  granted_at TEXT NOT NULL,
  granted_by TEXT NOT NULL,
  PRIMARY KEY (archive_id, discord_user_id)
);

CREATE TABLE archivist_timezones (
  discord_user_id TEXT PRIMARY KEY,
  timezone TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE archivist_last_archives (
  discord_user_id TEXT PRIMARY KEY,
  archive_id TEXT NOT NULL REFERENCES archivist_archives(archive_id) ON DELETE CASCADE,
  updated_at TEXT NOT NULL
);

CREATE TABLE archivist_sessions (
  token_hash TEXT PRIMARY KEY,
  discord_user_id TEXT NOT NULL,
  created_ms INTEGER NOT NULL,
  expires_ms INTEGER NOT NULL,
  owner_checked_ms INTEGER,
  is_owner INTEGER NOT NULL DEFAULT 0 CHECK (is_owner IN (0, 1)),
  CHECK (expires_ms > created_ms)
);

CREATE TABLE archivist_auth_states (
  token_hash TEXT PRIMARY KEY,
  expires_ms INTEGER NOT NULL
);

CREATE TABLE archivist_announcement_channels (
  archive_id TEXT PRIMARY KEY REFERENCES archivist_archives(archive_id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  configured_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE archivist_announcements (
  archive_id TEXT NOT NULL REFERENCES archivist_archives(archive_id) ON DELETE CASCADE,
  artifact_id TEXT NOT NULL,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  message_id TEXT,
  state TEXT NOT NULL CHECK (state IN ('pending', 'sent', 'failed', 'indeterminate')),
  attempted_at TEXT,
  error_code TEXT,
  PRIMARY KEY (archive_id, artifact_id)
);

CREATE TABLE archivist_export_jobs (
  id TEXT PRIMARY KEY,
  archive_id TEXT NOT NULL REFERENCES archivist_archives(archive_id) ON DELETE CASCADE,
  requested_by TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('queued', 'running', 'ready', 'failed', 'expired')),
  created_ms INTEGER NOT NULL,
  expires_ms INTEGER,
  relative_path TEXT,
  error_code TEXT
);

CREATE INDEX archivist_membership_user ON archivist_whitelist(discord_user_id, archive_id);
CREATE INDEX archivist_session_expiry ON archivist_sessions(expires_ms);
CREATE INDEX archivist_export_expiry ON archivist_export_jobs(expires_ms);
```

Operational migration version 2 adds each contributor's date order.

```sql
CREATE TABLE archivist_date_orders (
  discord_user_id TEXT PRIMARY KEY,
  date_order TEXT NOT NULL CHECK (date_order IN ('ymd', 'mdy', 'dmy')),
  updated_at TEXT NOT NULL
);
```

Operational migration version 3 adds the signed-in contributor's Discord name and avatar address to each session, for the website's account menu. They come from Discord at sign-in and are not archive data.

```sql
ALTER TABLE archivist_sessions ADD COLUMN display_name TEXT;
ALTER TABLE archivist_sessions ADD COLUMN avatar_url TEXT;
```

Operational migration version 4 belongs to the standalone service, in its `operational.db`. It adds the queue of announcements waiting for the bot, each with the channel set and a snapshot of the artifact when it was saved, and the claim identity the bot reports results under. Artifact creation queues its post through the archive mutation's journal, so recovery after a crash finishes it.

```sql
CREATE TABLE archivist_announcement_queue (
  archive_id TEXT NOT NULL REFERENCES archivist_archives(archive_id) ON DELETE CASCADE,
  artifact_id TEXT NOT NULL,
  guild_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  queued_at TEXT NOT NULL,
  PRIMARY KEY (archive_id, artifact_id)
);

CREATE INDEX archivist_announcement_queue_order
  ON archivist_announcement_queue(queued_at, archive_id, artifact_id);

ALTER TABLE archivist_announcements ADD COLUMN claim_id TEXT;
```

## Command And Interface Contract

### Discord Commands

Every contributor operation selects an archive and checks current access. In Discord, the archive option may be omitted. The command then uses the archive the contributor last selected explicitly in a contributor command that passed its access check. If none is remembered or access to it has been removed, the command requires a selection. Every reply names the archive used. Web routes always name the archive in the path. Use paginated choices where Discord cannot display every record. Defer private replies before network or disk work. Bind confirmation forms and duplicate reviews to the original user, archive, and record version, expiring after 15 minutes. Reject actions from another user or an expired form. One intake creates or reviews one artifact. Bulk forms are excluded.

Owner commands retain `/archivist-admin` in `OWNER_GUILD_ID`, but Archivist administration uses the service owner IDs rather than the bot application owner/team guard. Unrelated bot owner commands keep their existing guard. Check service ownership for each administrative API request. Contributor groups become `/archive` and `/a` in enabled Archivist guilds. Replace the former `/archivist` registration at cutover. The optional archive option stays last. The two artifact-log commands retain their exact standalone names. Every retained operation becomes an API wrapper, with no local database path.

| Command Or Group | Inputs And Result |
| --- | --- |
| `/archivist-admin archive create` | Required name. Create its database and folder and return stable ID and name. Main server may be selected afterward |
| `/archivist-admin archive rename` | Archive, new name, and optionally the version last seen. Rename without moving files. Owner commands default to the current version because only the owner runs them |
| `/archivist-admin archive register` | An existing archive ID under the managed archive root. Validate and register it. Do not accept arbitrary filesystem paths |
| `/archivist-admin archive unregister` | Archive. Explicit confirmation removes operational registration and access settings, preserving files |
| `/archivist-admin archive settings` | Archive and current version. Edit main server, timezone, positive lane-gap days, and display colors |
| `/archivist-admin whitelist add` | Archive and Discord user. Add idempotently |
| `/archivist-admin whitelist remove` | Archive and Discord user. Remove idempotently, effective on next request |
| `/archivist-admin whitelist list` | Archive. List every entry with pagination and an empty state |
| `/archivist-admin export create`, `list` | Archive for create. Take a consistent snapshot, write the zip on the host, and report its path, size, or failure. List recent exports with their state and whether the zip is still on disk |
| `/archivist-admin server add`, `remove`, `list` | A server, chosen from the bot's servers or by ID, for add and remove. Check service ownership through the API, then change the bot's server list idempotently and resync that server's commands at once. A server the bot is not in gets its commands when the bot joins. List shows each server and who added it. Removal leaves archives, whitelists, logs channels, and website access unchanged |
| `/archivist-admin status` | Reports whether the bot reaches the service and whether the caller is a service owner. It controls nothing. `web start` and `stop` are retired |
| `/archive archive list` | List only accessible archives, or all for the owner |
| `/archive artifact add` | Archive, description, and exactly one attachment or Drive file link. Optional dates and links to existing records. Return saved record or duplicate review |
| `/archive artifact show`, `edit`, `delete` | Archive and artifact ID. Edit requires current version. Delete follows confirmation and cleanup rules |
| `/archive entity create`, `show`, `edit`, `delete` | Archive, entity kind, and ID where relevant. Kind is character, account, server, or channel. A bot is an account kind. Edit changes a record's own fields, such as names, Discord ID, linked character, place, and lane color. Delete reports what still links to the record before showing the confirmation. Dated history and character merge are edited on the website |
| `/archive event create`, `show`, `edit`, `delete` | Archive, event fields or ID, and current version for mutation. Enforce date and anchor blockers. Check delete blockers before showing the confirmation |
| `/archive request create`, `show`, `edit` | Archive and missing-media request fields or ID. Creation requires description, characters, and temporal constraint |
| `/archive preferences show`, `timezone`, `date-order`, `reset` | Self-service named timezone and all-number date order. Reset clears both, falling back to the selected archive timezone and year-month-day |
| `/set-artifact-logs-channel` | Required archive and optional channel, defaulting to current channel. Configure one destination for all new artifacts in that archive |
| `/remove-artifact-logs-channel` | Required archive. Remove future delivery setting, preserving old messages |
| `/leaderboard` | Optional kind (artifacts by default), period (all time, this month, or last month), and archive. A public embed with the top five and the invoking contributor's rank and counts |

The owner approved this intake flow on 2026-11-23.

* **Characters.** One `characters` field takes names separated by commas, with autocomplete suggesting the next name. Names match a character's known name or alias. A name that matches several characters, or none, is refused with a message naming it. Autocomplete then offers the characters with their short IDs, such as `Alex (3f9a1c2e)`. Contributors add more characters, and the events the artifact shows, from the reply.
* **Dates.** Separate `exact_date`, and `estimated_day` with `estimate_reason`, fields. An exact date needs no basis. An estimate needs its reason. With neither, the file's own date is used.
* **Reply.** A private reply names the archive and the artifact's short ID, then shows the description, characters, the selected date with its basis, and a preview. It has Edit, Add characters/events, Someone unidentified, and Delete buttons. Someone unidentified sets the unidentified-characters flag and then reads Everyone identified, which clears it. Delete asks for confirmation.
* **Short IDs.** Replies show the first eight characters of a record ID. Every command accepts any unique prefix of at least eight characters, and asks for more when a prefix matches several records.
* **Duplicate review.** Nothing is saved until the contributor ticks the differences to apply, then confirms. It lists replaced fields with their current and new values, and links to add. Unticked items are left alone, links are only added, and the original file is never replaced.

Show full details and edit forms with controls appropriate to Discord limits. Use a preview and continuation controls for long descriptions rather than dropping required data. All contributor operations have web controls with equivalent validation and outcomes. Dated history (aliases, account names and avatars, main accounts, ownership, bot owners, server names, icons, and owners, channel names, memberships, and introductions) and character merge are edited only on the website, where the whole record is visible. Owner administration does not require a web administration panel.

### Web Routes

Serve frontend and backend from the service origin. Prefix archive routes with `/api/archives/:archiveId`. Validate access before loading records or touching media. Browser requests derive the actor from their session. Authenticated bot requests may assert only the invoking Discord user through the service transport contract above. Do not accept browser-controlled actor identity, internal paths, calculated date basis, creator, version increments, or log contents. Service authentication never bypasses archive authorization.

| Route | Contract |
| --- | --- |
| `GET /auth/discord`, `GET /auth/discord/callback` | Sign-in start and registered callback with state validation |
| `POST /auth/logout` | Invalidate session and clear cookie |
| `GET /api/me`, `PUT /api/me/timezone`, `PUT /api/me/date-order`, `DELETE /api/me/preferences` | Current identity and self-service timezone and date order. Delete resets both, as the Discord reset does |
| `GET /api/archives` | Accessible archive summaries only |
| `GET /api/archives/:archiveId` | Archive metadata and display settings |
| `GET /artifacts`, `GET /artifacts/:id` | Paged filtered list, sorted oldest first, newest first, or most recently added, or full details |
| `POST /artifacts/intake` | Multipart upload or a public Drive file link and description, with optional metadata. Fields come before the file and are checked before it is kept. A time typed without a zone is read in the contributor's timezone, falling back to the archive's. A browser may send `fileModified`, the file's modified time in milliseconds, for a file with no other date. Return the new artifact and its announcement result, or a review token and differences |
| `POST /artifacts/reviews/:token/apply` | Selected scalar replacements and relationship additions. The review keeps the version that was shown, belongs to its contributor and archive, expires after 15 minutes, and works once |
| `PATCH /artifacts/:id`, `DELETE /artifacts/:id` | Validated edit or permanent deletion with expected version |
| `GET`, `POST`, `PATCH`, `DELETE /events[/:id]` | Event list, creation, details, editing, or deletion according to method and ID |
| `GET`, `POST`, `PATCH`, `DELETE /entities/:kind[/:id]` | Same for character, account, server, and channel records. The character list is paged in name order with each picture on a given day. Other kinds, and characters with a typed name, return the first matches for pickers. Details include dated history and, where a Discord ID is known, its creation time |
| `GET /places` | Servers and group chats for the left column, with the name and icon in effect on a given day, main server first |
| `GET /search` | The top bar's search: the first few matching characters, accounts, places, artifacts, and events |
| `POST /entities/:kind/:id/history`, `PATCH` and `DELETE /entities/:kind/:id/history/:entryId` | Add, edit, or remove a dated history entry with the parent's expected version. Editing and removal name the history kind. Editing changes an entry's name and dates, and an empty date makes it unknown |
| `POST /entities/account/:id/discord-avatar` | With the account's expected version, record its current Discord avatar, read by its Discord ID, dated today. Nothing is added when it matches the latest avatar or Discord's default avatar is in use. Refused while `DISCORD_BOT_TOKEN` is unset |
| `POST /entities/:kind/:id/picture` | Upload an image with purpose `avatar`, `server_icon`, `fallback`, or `icon`, matching the entity kind, and the parent's expected version. Avatars and server icons accept an optional observation date. Fields must precede the file. Originals remain unchanged |
| `POST /entities/character/merge/preview`, `POST /entities/character/merge` | Conflicts and links a merge would change, then the reviewed same-archive merge with both expected versions and a choice for each conflict |
| `GET /date-preview` | How a typed date will be read with the contributor's timezone and date order, and whether a zone was assumed, so a form can show it before saving |
| `GET`, `POST`, `PATCH /requests[/:id]` | Missing-media request list, creation, details, and editing |
| `POST /requests/:id/status` | Needed, or Unrecoverable with reason, and expected version |
| `DELETE /requests/:id` | Expected version. Deletes a request, such as once it is found |
| `GET /backlog`, `POST /backlog/flags`, `PATCH /backlog/:id` | Derived and manual gap review: priority, notes, and moves between Needed and Unrecoverable |
| `DELETE /backlog/:id` | Expected version. Deletes a finished manual card. Derived cards are refused |
| `GET /leaderboard` | Contributors ranked by records added. Takes `kind` (`artifact` by default, `event`, `character`, `account`, `place`, `request`, or `all`), `period` (`all` by default, or `month`), `month` as `YYYY-MM` (the archive's current month by default), and `limit` from 1 to 50 (default 10). Returns the top rows, totals, the first and current months, and the caller's own row. Shared filters do not apply |
| `GET /timeline`, `/calendar`, `/graph`, `/heatmap` | Bounded view data using shared filters and date rules. The timeline takes a window of at most 60 years and a day, week, or month bucket, and returns lanes with activity stretches, shaded dots, arrows, the event band, change markers, and the first and last day of activity on any lane. The calendar takes a month and the heatmap a year, returning separate artifact and event counts per day. The requested window replaces the shared date range for these three |
| `GET /media/:mediaId`, `GET /media/:mediaId/preview` | Authorized original or preview streaming, including retained media, with byte ranges and private, revalidated caching. Never a direct filesystem path |
| `GET /edit-log` | Authorized log download |
| `GET`, `PUT`, `DELETE /artifact-logs-channel` | Service-owned setting. Changes require the acting contributor and fresh Discord channel access and bot-permission checks. Browser configuration is unavailable with `503` if those checks cannot be completed |

The bracket notation in the table abbreviates separate collection and item routes, not a literal route string. Historical record and archive-setting mutations return the current record and version. Requests take `expectedVersion` on their changes and deletion. Operational membership, preference, and announcement-setting commands apply atomically without historical record versions. Source-specific fields and ordinary editable columns come from the schema and date contract. Relationship updates explicitly list additions and removals. A duplicate-review operation accepts additions only.

### Service API Extensions

The service also needs the following contracts to replace direct calls made by the existing bot. They are implemented and tested in the service, and its [Bot API](../design/bot-api.md) document freezes their exact request and response shapes, including the multipart Discord upload fields, the lookups, and the claim and report bodies. Paths are relative to the configured service base path. Routes marked Owner require a browser owner session or a valid service credential naming a service owner. Service-only routes cannot be used with a browser session.

| Route Or Capability | Authorization And Result |
| --- | --- |
| `POST /api/archives`, `POST /api/archives/register` | Owner. Create an archive or register a validated folder under the service archive root |
| `PUT /api/archives/:archiveId/name`, `PATCH /api/archives/:archiveId/settings`, `DELETE /api/archives/:archiveId` | Owner. Rename, configure, or unregister with existing version and preservation rules. Unregister never erases the folder |
| `GET /api/archives/:archiveId/members`, `PUT`, `DELETE /api/archives/:archiveId/members/:userId` | Owner. List, grant, or revoke the service whitelist. The path user is the membership subject, never the requesting actor |
| `POST /api/archives/:archiveId/exports`, `GET /api/exports`, `GET /api/exports/:jobId` | Owner. Start or inspect host-side exports without returning archive bytes |
| `POST /api/me/archive-selection` | Acting user. Validate and remember an explicit archive, or resolve the still-authorized remembered one |
| Archive-scoped lookup, autocomplete, summary, and delete-blocker routes | Acting user with archive access. Resolve existing names and unique short IDs on the service. List blockers before the bot displays destructive confirmation. Recheck blockers when deleting |
| Authenticated Discord artifact intake | Service credential and acting user. Forward bytes and verified Discord source metadata to the shared intake operation. Preserve source identity across API failures and duplicate review |
| `POST /api/service/announcements/claim` | Service-only. Claim a bounded batch of queued posts with lease identities. A service restart must not duplicate claims |
| `GET /api/service/announcements/:archiveId/:artifactId/preview` | Service-only. Retrieve only the media needed for an authenticated claimed delivery, without exposing a public media address |
| `POST /api/service/announcements/:archiveId/:artifactId/result` | Service-only. Report sent, failed, or indeterminate with the current claim identity. Refuse stale or fabricated claims and make repeated identical reports harmless |

Freeze and document the exact upload and lookup request shapes before replacing their bot callers. Contract tests must run against the actual service routes, including base paths, media streams, errors, limits, expected versions, and duplicate tokens. Merely agreeing on TypeScript types does not prove the transport works.

Lists accept `limit` from 1 to 100, default 50, and an opaque cursor with stable ordering. Shared filters use repeated IDs by category, optional text query, media types, date bases, the unidentified-characters flag, and inclusive `fromDay` and `toDay`. Artifact lists also take `lane` (a server, a group chat, or `unassigned`) for a timeline dot's gallery, and `withCharacter`, where every listed character must appear, for a graph line's album. Board lists default to priority then creation time and stable ID. Relative request constraints filter as open-ended intervals, not artificial occurrence days. A timeline request requires a viewport and zoom. Return clusters and counts rather than every offscreen record.

Errors use `{code, message, details}`. Use `400` for invalid input, `401` for no session, `404` for missing or inaccessible archives, `403` for denied operations within a visible archive, `409` for stale versions or reference blockers, `413` for oversized media, `415` for unsupported formats, `429` for retryable upstream rate limits, and `503` for an unavailable dependency. Include current version and field differences on version conflicts. Do not expose credentials or internal paths in errors.

Stage downloads before acquiring the archive mutation lock. Limit each source request to 30 seconds without progress and five minutes overall. Retry transient network and upstream availability errors at most twice, after one and three seconds, respecting a longer upstream retry instruction within the overall limit. Do not retry permanent access, format, or size errors. Recheck access and duplicates before final commit.

## Configuration Contract

The table below allocates settings after the split. Existing settings currently live with the bot. Some service settings exist only in uncommitted migration work. Update each repository's `.env.example`, `compose.yaml`, and guides when its implementation lands. Environment reads stay in the relevant configuration module. Do not describe planned key generation or administration commands as already available.

| Setting | Owner | Target Purpose |
| --- | --- | --- |
| `DATA_DIR` | Each service, separately | Archivist stores `operational.db`, archive folders, staging, and exports. Discord stores its unrelated bot state. Never share one writable volume |
| `OWNER_GUILD_ID` | Discord | The server with owner commands, including `/archivist-admin` |
| `ARCHIVIST_GUILD_IDS` | Discord | Optional servers copied once into the bot's server list when it is created. `/archivist-admin server` manages the list afterward |
| `DISCORD_TOKEN` | Discord | Gateway and message delivery. Never needed for browser sign-in or sent to Archivist |
| `ARCHIVIST_HOST`, `ARCHIVIST_PORT` | Archivist | Listener bind address and port, default `127.0.0.1` and `3000`. Containers explicitly bind `0.0.0.0` behind the configured exposure |
| `ARCHIVIST_BASE_URL` | Archivist | Browser address, including an optional path prefix and exact Discord callback base. Default `http://localhost:3000` for development |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | Archivist | Discord browser sign-in application credentials, independent of the bot token |
| `ARCHIVIST_SESSION_SECRET` | Archivist | At least 32 random bytes for browser sessions, separate from the service token |
| `ARCHIVIST_OWNER_IDS` | Archivist | Required explicit service owner Discord IDs, independent of the bot application owner or team |
| `ARCHIVIST_API_URL` | Discord | Absolute service API base address, including its path prefix. May equal the public website base address. Required to enable the API-backed Archivist module |
| `ARCHIVIST_SERVICE_TOKEN` | Both, server-side only | Shared bot integration credential generated from at least 32 random bytes. Omission disables bot API access on the service without disabling browser access |
| `GOOGLE_DRIVE_API_KEY` | Archivist | Optional public Drive API access. With no key, use the existing public download path |
| `DISCORD_BOT_TOKEN` | Archivist | Optional token of a Discord application's bot, used only to read accounts' avatars by Discord ID. It should not be the Discord bot's `DISCORD_TOKEN`, which stays with the bot. Without it, avatars are uploaded by hand |

Use `/auth/discord/callback` under the configured base address, including its path, as the registered callback. Initial local setup tests this address; remote deployment registers its actual HTTPS callback. Do not silently use the execution host's timezone, guessed public hostname, or editor port-forward address.

Archive timezone, main server, lane gap, and display colors stay in its database. Whitelists, self-service timezone preferences, remembered archive selections, announcement destinations, sessions, and job state move to service-owned `operational.db`. No setting stores a common Drive folder or requests a Google account connection.

## Dependency And Design Selections

The following direct pins were selected during planning and are installed in the bot repository's current lockfile. The existing bot-side build and core, Discord, and web test suites have passed at the recorded checkpoints. Migration must preserve the applicable pins and verify the separate service runtime and lockfile. Moving source files does not establish container or integration compatibility in the target repository.

| Addition | Exact Version | Reason |
| --- | --- | --- |
| `react`, `react-dom` | `19.3.1` each | Shared interactive view and dialog state |
| `vite` | `8.3.8` | Frontend development and production asset build |
| `@vitejs/plugin-react` | `6.3.0` | React development integration |
| `tailwindcss`, `@tailwindcss/vite` | `4.3.5` each | Accepted styling and build integration |
| `fastify` | `5.12.8` | Optional typed web server and route validation |
| `@fastify/cookie` | `11.1.5` | Session cookie handling |
| `@fastify/static` | `10.1.12` | Built frontend asset serving |
| `@fastify/multipart` | `10.1.9` | Streaming bounded uploads |
| `archiver` | `8.0.0` | Streaming complete-folder zip exports |
| `exiftool-vendored` | `39.4.0` | Broad raw image and video metadata support |
| `@playwright/test` | `1.65.1` | Browser contribution-flow verification |
| `@types/react`, `@types/react-dom` | `19.3.0` each | Frontend type checking |
| `@types/archiver` | `8.0.0` | Export writer type checking |

Preserve the applicable existing dependency versions. Keep discordx and Discord.js with the bot. SQLite, Sharp, metadata extraction, Fastify, and the website build belong to Archivist after cutover. Remove obsolete bot dependencies only after their final callers move. Do not update unrelated dependencies incidentally. Use built-in Node tests for backend and adapter coverage. Fastify plugins declare support for Fastify `5.x`; Vite and React peer requirements were checked from package metadata. Resolve optional compiler extras only if actually used, not to add an unrequested React compiler configuration.

Direct additions use the `MIT` license except Playwright's `Apache-2.0`. Review and preserve upstream notices for bundled tools and fonts. Initial planning read package metadata only. Later implementation installed packages and ran the documented builds and tests. Those historical results do not verify the split deployment. Relevant primary references are [Vite](https://vite.dev/guide/), [Tailwind integration](https://tailwindcss.com/docs/installation/using-vite), [Fastify](https://fastify.dev/docs/latest/), [Node tests](https://nodejs.org/api/test.html), and [the npm registry](https://registry.npmjs.org/). Keep runtime metadata tools and their prerequisites in the built image. No request-time tool download or install.

Use JetBrainsMono Nerd Font Regular from [Nerd Fonts v3.5.1](https://github.com/ryanoasis/nerd-fonts/releases/tag/v3.5.1), bundled as its original font file with notices and a monospace fallback. Use accessible text labels alongside glyph-only controls.

| Color Role | Value |
| --- | --- |
| Outer background | `#1e1f22` |
| Sidebars and secondary surfaces | `#2b2d31` |
| Main content | `#313338` |
| Primary text | `#f2f3f5` |
| Muted text | `#b5bac1` |
| Accent and selected controls | `#5865f2` |

These are selected project tokens, not a claim to mirror Discord's current theme exactly. Use flat borders, no gradients or shadows, visible focus, non-color state indicators, reduced motion, and accessible dialogs. The owner changes archive display colors; this is not a general theme editor. No light theme in this release.

Use an 8-pixel spacing scale, 16-pixel base text, 14-pixel secondary labels, and controls at least 40 pixels high. At 1280 by 800, show server navigation, channel navigation where relevant, main research content, and a character sidebar. At 390 by 844, collapse sidebars into labeled drawers and keep viewing, search, artifact submission, and record editing usable. Test at both sizes and keyboard-only. Detail views use historical account avatars where known, then a labeled character fallback picture, then initials. Do not fabricate a historical profile when only a current image exists.

## Delivery And Acceptance

Complete the entire hosted-app scope through these internal milestones.

| Milestone | Deliverable | Acceptance Evidence |
| --- | --- | --- |
| `M0` Contract And Tooling | Final reviewed contract, exact migrations, validation and interface definitions, dependency lock, and fixture harness | Schema and operational migration checks pass. Runtime and package compatibility are verified. No unresolved product placeholders |
| `M1` Storage And Operations | Independent archive folders, service registry and whitelist, date values, metadata preservation, editable logs, version conflicts, and recoverable mutations | Restart persistence, reference blockers, source uniqueness, date precedence, and interrupted-deletion/log-rewrite checks pass without changing AFK data |
| `M2` Discord Contribution | Retained contributor and owner commands as service API clients, public Drive intake, attachments, duplicate review, channel announcements, and exports | Test-server rehearsal verifies accepted inputs, different public folders, original bytes and metadata, failed sources, stale reviews, and unchanged announcement history |
| `M3` Historical Research | Full identities, observations, memberships, character merge, events, missing-media requests, and board transitions | Explicit fixtures cover nullable identities, history lookup, both event range meanings, all request constraints, anchor corrections and deletion blocking, and no assignees |
| `M4` Hosted App | Independently hosted service, Discord login, every contributor operation in the primary web interface, all six views, and responsive design | Local browser flows prove next-request revocation, keyboard access, mobile forms, historical labels, and continued use while the bot is offline. Retained Discord operations use the API |
| `M5` Release Validation | Complete export and clean restore, migration compatibility, CI, and operating documentation | Zip opens without bot state or source access, required checks run in CI, and configured live-source and local-hosting rehearsals pass |
| `M6` Future Viewer | Excluded from this build | A separate future project may use the published archive contract |

The owner already reviewed the `M2` Discord intake command, character selection, reply, and duplicate-review steps. Preserve those accepted behaviors when replacing local calls with API calls. The owner approved the clickable prototype before the `M4` views were built. Its decisions are recorded above. Migration preserves that design rather than restarting the prototype review. The prototype is not reused as application code. Stages `S0` through `S6` add service-split acceptance without resetting the original milestone history. `M0` through `M3` have implementation evidence in the original repository. `M4` and `M5` are completed by `S6`.

### Required Automated Scenarios

* Preserve original image and video bytes, metadata, one-original cardinality, derived previews, and explicit unknown dates. Preview failure does not discard a good original.
* Reject invalid dates, missing descriptions, links to records that do not exist in the selected archive, oversized or unsupported files, private sources, and partial original downloads without creating completed artifacts.
* Verify remembered archive selection. An omitted archive uses the contributor's last explicit selection, missing or revoked access requires a selection, unregistration clears it, and every reply names the archive.
* Verify that the unidentified-characters flag creates a missing-characters card and an artifact without the flag does not.
* Verify source identity rather than content matching, reuse on duplicate links, chosen metadata changes only, cancellation, expiry, concurrency, and reintake after deletion.
* Verify exact, estimated, file-date, and undated precedence, preservation of lower-priority assertions, unknown source timezones, personal defaults, explicit offsets, date-only stability, daylight-saving ambiguity, and fixed shared day buckets.
* Verify both event range meanings and evidence-free creation, gap creation and clearing, disputed reasons, and one artifact supporting multiple events.
* Verify all missing-media temporal forms, required characters and description, open bounds, dynamic before-start and after-end event anchors, correction propagation, deletion blockers, and accepted board transitions.
* Verify linked-identity deletion blockers, surviving evidence, media retention, log-entry removal for deleted records, unchanged other logs, and unchanged upload-history messages.
* Verify temporary-file and journal recovery after failures at each database, media, log, and operational-state boundary. No half-applied mutation may be exported.
* Verify owner versus member privileges, archive isolation, denied direct API and media access, invalid sessions, same-origin mutation checks, and revocation during an open session.
* Verify independent service startup, graceful shutdown, restart, port conflict, and bot restart without website interruption. Confirm that website access and contributions work with the bot stopped, and that unrelated bot commands work with Archivist unavailable.
* Verify missing, invalid, rotated, and disabled service credentials, actor headers without credentials, cookie/bearer ambiguity, non-owner administrative requests, whitelist revocation through bot and browser, and no client-controlled owner status.
* Verify consistent transfer of archive files and Archivist operational rows, unsupported-schema and conflict refusal, session reset, source read-only behavior, no AFK changes, and the absence of concurrent old and new writers.
* Verify bounded announcement claims, offline queues, queued versus delivered responses, report authentication, lease expiry, ambiguous delivery without resend, and delayed upload snapshots. Browser uploads must remain successful while the bot is offline.
* Verify announcement settings for every contributor in the selected archive, web-originated uploads, notification failure after saved evidence, and no blind resend after an indeterminate external delivery result.
* Verify one complete zip with log, originals, previews, and retained media; absence of credentials and operational state; clean-location restore; and unsupported schema refusal.
* Verify lane assignment for servers, group chats, threads, and unassigned records, parallel event-band rows for overlapping ranges, day-bucket artifact counts, automatic server name and icon markers, and historical character pictures from main accounts.
* Verify empty archives, crowded days, long gaps, reappearing server lanes, multi-server events counted once, search and filter semantics, unknown memberships, and accessible visual states.

Service tests and their CI jobs live with Archivist as `test:core`, `test:web`, and `test:service`. The bot's adapter tests stay with Discord as `test:archivist:discord`. Browser flows run locally against the seeded sample archive that Archivist's `tests/archivist/e2e/serve.ts` serves, and are not part of CI, by owner decision. Mock Discord and Google in CI. A real test server and representative public Drive files supplement those tests. Do not require production credentials in pull-request checks.

Retain and run `npm run check`, `npm run build`, and `python3 tools/scripts/run_checks.py`. Extend the build to compile backend and frontend and package the frontend, fonts, metadata tools, and migrations in the container image. Update only actual commands and tooling in repository guides when implemented. Run project checks in the dev container when available and report environment limitations.

### Expected Size

Archives are expected to stay under 200 characters, by owner decision on 2026-11-24. No capacity fixture, benchmark, or performance measurement is required. Still avoid eagerly loading every media file into a page. Use pagination, indexed windows, and bounded queries where a list can grow with the archive.

## Decision Record And Handoff Status

The owner's accepted batches A through F are reconciled here. Later clarifications supersede earlier suggestions.

| Topic | Final Decision |
| --- | --- |
| Portable storage | One folder per archive with SQLite, media, and edit log; complete zip exports |
| Source evolution | Google Photos and a common shared folder were considered, then replaced by contributors' public Drive file links. No Google user login or source registration |
| Contribution | Web primary. Retained Discord commands wrap the authenticated service API. Owner-only administration and contributor announcement settings remain |
| Research backlog | No assignees; missing-media requests require temporal information, a character, and description; Needed and Unrecoverable buckets, with found requests and finished cards deleted |
| Relative requests | Before event start, after event end, follow corrected dates, and block anchored-event deletion |
| Deletion | Permanent archive record deletion, retained media, removed own edit entries, no deletion log, and unchanged external upload-history messages |
| Scope | Full hosted app and all six views (the album was added in the prototype review), with separate standalone viewer later |
| Archive selection | Discord commands may omit the archive and reuse the contributor's last explicit selection, stored by the service. Replies always name the archive |
| Intake links | Superseded on 2026-11-24 by the owner's website feedback. On the website, a typed name that matches no record creates one: a character, server, or group chat from its name, a channel in a chosen server, or an event from its title and a day, since every event needs one. Each new character, server, or event gets a low-priority "to fill in" card on the board. Misspellings are fixed by merging or deleting. Filters and merges never create records |
| Identification cards | A yes/no unidentified-characters flag, set from a button on the artifact reply rather than an intake field. Missing-characters cards come only from the flag |
| Intake volume | One artifact per submission, with thousands expected over time. Keep each Discord intake to as few steps as possible |
| Confirmed as specified | Any archive member may permanently delete permitted records. Artifact estimates remain single calendar days |
| Web layout | Three columns from the owner's sketch, with servers and group chats on the left, the current view in the center, all characters on the right, and a per-view tray of actions |
| Timeline lanes | Servers and group chats get solid, editable lane colors. Dashes mean uncertainty. Events do not recolor lanes |
| Timeline marks | One green dot per day, shaded by count, opening a gallery. Ranged events form labeled parallel strips in a band. Red arrows mark single-day events. Server name and icon changes get their own arrow color |
| Main accounts | Characters have a dated main-account history, and their pictures follow it along the timeline |
| Discord intake | Comma-separated characters with autocomplete, separate exact and estimate date fields, a private reply with Edit, Add characters/events, Someone unidentified, and Delete, short IDs, and tick-to-apply duplicate review |
| Typed dates | Common written forms are accepted. Each contributor chooses year-month-day, month-day-year, or day-month-year for all-number dates, defaulting to year-month-day. Dates display with month names for everyone |
| Exports | Owner-only through the service, including the retained Discord API wrapper. Zips remain on the service host until the owner deletes them. No Discord or web archive download |
| Editing split | Discord is for uploads and quick edits. Dated history editing and character merge are website-only, because editing is easier with the whole record in view |
| Terminology | Say "character" for the archive's records of real people, never "person" or "people", in the interface, the code, and the schema. Archive schema version 3 renames the stored names. Discord users are contributors |
| Service boundary | The owner now requests the split. `GuhBot.Archivist` owns the website, API, databases, media, and rules. `GuhBot.Discord` becomes a guild-restricted API client. This supersedes the earlier deferral. See [Service Boundary](#service-boundary) |
| Browser access | Discord sign-in is mandatory. Preserve per-archive whitelists and require at least one membership or configured service ownership for application admission |
| Service ownership | Explicit `ARCHIVIST_OWNER_IDS`, independent of the bot application owner or team. Bootstrap through host configuration |
| Bot authentication | Separate generated service credential in environment configuration plus the invoking Discord user. Service rechecks access on each operation |
| Hosting path | The website may live under a path, such as `guhbot.gavintranquilino.com/archivist`. Plain HTTP only on localhost |
| Prototype review | Approved on 2026-11-23 after three rounds. The decisions are under [Prototype Review Decisions](#prototype-review-decisions), including the new album view, viewer-local lane order and hiding, the deterministic graph layout, the picture album with GIF avatars, account-menu preferences, and creation dates derived from Discord IDs |
| Research on the website | The research board, manual research flags, and moving missing-media requests between buckets are website-only. Derived gap cards clear themselves when the data is added. A request is deleted when someone marks it found, since the archive cannot tell by itself that an upload is the missing media. Deletes that would be refused are refused before the confirmation button appears |
| Prototype timing | The clickable prototype is built during `M3`, so layout feedback arrives before the `M4` views are built |
| Command shape | Use `/archive` and `/a` after cutover. Retain the contributor operations, restrict them to enabled guilds, and keep the archive option last |
| Drive without a key | Public Drive links download from Google's public download address without setup. An optional `GOOGLE_DRIVE_API_KEY` switches to the official Drive API |
| Formats | Images, videos, and audio are accepted: JPEG, PNG, WebP, GIF, MP4, MOV, WebM, MKV, AVI, MP3, M4A, WAV, Ogg, and FLAC |
| Exact-date basis | Exact dates need no written basis, for artifacts and events. Only estimates need a reason. Archive schema version 2 removes the basis requirement and keeps earlier values |
| Leaderboard | Requested on 2026-12-02. A website view and `/leaderboard` rank contributors by records added, all time and per month, from each record's stored creator. No schema change. See [Leaderboard](#leaderboard) |

The earlier `Q01` through `Q19` topic discussion is resolved into the contract sections rather than retained as a competing open-question table. Accepted request and announcement clarifications are incorporated. The rows from archive selection through the end of the table record owner clarifications from 2026-11-23, including the test-server rehearsal feedback. If a final review changes a rule, update its contract, schema, interfaces, and acceptance fixture together.

### Outstanding Verification Prerequisites

* Rehearse key configuration and rotation with synthetic credentials, Discord sign-in on the service callback, current whitelist revocation, and the API-backed bot. The owner ran both services together on 2026-11-24.
* Supply representative public image, video, and audio files for the remaining Drive rehearsal, and optionally a Drive API key.
* Verify the service container, clean restore, and joint bot deployment. Run the relevant Compose rehearsal with the explicitly configured test bot when those implementation changes are ready.

**Current state (2026-11-24):** `S1` to `S5` are done. The service runs on its own with admission, owner IDs, the bot credential, the announcement queue, and its container, and the bot's Archivist commands call it, with `/archive` and `/a` in place of `/archivist`. The in-bot website and archive code are removed. The owner ran the two services as separate containers and confirmed that they work together. There was no real data to move, so the cutover copied nothing, and this plan moved here. In `S6`, all six views are built, including the graph, board, and character page, and the import and the running service have automated tests. Browser flows run locally, not in CI, and no capacity measurement is required, by owner decision. On 2026-11-24 a local browser run of the `M4` checks passed against the sample archive, with no bot running:

* All six views load, and a member adds records.
* A timeline lane is labeled with the server name in effect at the visible date.
* The add menu, a form, Escape, and album arrows work from the keyboard, and focus returns afterwards.
* Every visible control has an accessible name.
* Every add form fits a 390-pixel-wide screen with Save in view.
* Removing a member from the whitelist shows them "No access yet" on their next click.

That run found and fixed three faults: a lost session left the page open with an empty view, focus was lost after a window opened from the add menu closed, and album arrows did nothing while the next artifact loaded. Still open: the live Drive rehearsal with representative public files.
