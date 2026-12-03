# Archivist Website

The frontend of Archivist's website, built with React, Vite, and Tailwind into `dist/`. The [Archivist service](../server/README.md) serves it, along with the JSON routes in [`src/archivist/web/`](../server/src/archivist/web/README.md). It follows the prototype the owner approved, recorded in the plan's prototype review decisions. It came from `web/` in GuhBot.Discord at commit `2e7c752`.

| Path | Contents |
| --- | --- |
| `index.html` | The page every address loads. The server adds a `<base>` tag for the path the website lives under |
| `public/favicon.svg` | The browser tab icon, the GuhBot logo. Vite copies `public/` into `dist/` unchanged |
| `src/main.tsx`, `src/App.tsx` | Sign-in, choosing an archive, and the archive's shared state |
| `src/Shell.tsx` | The top bar, the place and character columns, the account menu, search, and windows over the page |
| `src/views/` | One file per view: timeline, album, places, graph, heatmap, board, leaderboard, and the character page |
| `src/modals/` | Windows such as an artifact's details, adding an artifact, filters, the calendar, and place editing |
| `src/components/` | Pieces several views share, such as pictures, pickers, and typed dates |
| `src/api.ts` | Calls to the website's own routes. Response types come from the server workspace's code |
| `src/router.ts` | Addresses under the base path, such as `/a/<archive>/album` |
| `src/styles.css` | The approved prototype's styles: flat, dark, and responsive |

## Building

From the repository root, `npm run build` compiles the server and then this frontend. To build only the frontend:

```sh
npm run build --workspace apps/web
```

`npm run check` type checks it with `apps/web/tsconfig.json`.

## Trying It Without Discord

[`tests/archivist/e2e/serve.ts`](../server/tests/archivist/e2e/serve.ts) serves the built website on a made-up archive and prints session cookies, so a browser can sign in without Discord. From the repository root:

```sh
npm run build && npm run build:tests --workspace apps/server
node apps/server/.test-build/tests/archivist/e2e/serve.js 3100 /archivist
```

Set the printed `member` or `owner` value as the `archivist_session` cookie for `127.0.0.1`, then open the printed address. Twelve made-up contributors added its artifacts over the last three months, and the member added only one, so the member's leaderboard shows the top ten with their own row below it. The owner's administration routes are mounted too, so the owner's cookie can remove the member from the whitelist with `DELETE /api/archives/<archive>/members/200000000000000002`. The member's next click then shows "No access yet".

Any request that the service answers with an ended session or lost access makes the whole app show its sign-in or "No access yet" screen, wherever the viewer was. `src/api.ts` sends the `archivist:access-ended` window event, and `src/App.tsx` listens for it.

## Per-Viewer Settings

The timeline's lane order, hidden lanes, main lane, zoom, and marker layers, the album's sort and tile size, and the last archive and timeline position are kept in the browser's storage. They change only that viewer's view and are not archive data.

## Adding Records

Every view's tray starts with a round add button. Its menu adds an artifact, an event, a character, a server, a group chat, or a missing-media request. On a place's page a new artifact starts out from that place or the channel being shown, and on a character's page it starts out with that character.

An artifact chooses where it is from: a server, a channel in one, or a group chat. The timeline puts it in that server's or group chat's lane. Without a place it stays in Unassigned.

The character, event, and place fields in the artifact, event, and request forms accept names that are not in the archive yet. Typing names separated by commas picks each record whose name matches exactly and creates the rest. A new character, server, or group chat needs only its name. A new channel is added to a server already chosen in the field. A new event asks for the day it happened, and its title is also its description until someone changes it. Each new character, server, or event gets a low-priority card in the board's Needed column, labeled "To fill in", which is marked done once it is filled in. A misspelled duplicate is merged on the character's page. `src/components/quick-create.ts` does this. Filters and merges never create records.

Text typed into one of these fields counts only once it is added, with Enter, a comma, or a match from the list. Save refuses to go on while a field still holds such text, and points to that field, so nothing typed is dropped without a word.

An event chooses where it happened in the same single field as an artifact. Characters show as chips with their latest picture, in the forms and in the artifact and event windows.

File fields are dashed boxes: choose a file or drop one on the box, and the chosen file shows on the line below. The media picker lists every accepted extension as well as the image, video, and audio types, because some systems type an Ogg file, such as a Discord voice message, as `application/ogg`. `src/components/FileDrop.tsx` holds the list. The server still checks each file's real format.

Windows scroll only their body, and only vertically, so the footer with Save stays in view. Long words and file names wrap instead of widening the window. On a character's page, changed facts show their Save in a row that stays at the bottom of the window.

A file with no date inside it takes one from its name, such as `IMG_20190715_183012.jpg`, and otherwise from when the uploader's computer last changed it, which the add-artifact form sends. The artifact window names where its file date came from. A time typed without a zone is read in the contributor's timezone, or the archive's, and the field shows how it reads. There is no confirmation step.

## Characters and Accounts

A character's page lists their accounts in one section, each with its picture, name, and whether it is the main account. A long list scrolls inside its box. Selecting one opens the account's window, `src/modals/AccountModal.tsx`, with its picture, Discord ID, names, avatars, memberships, details, and Delete. When the service has `DISCORD_BOT_TOKEN`, an account with a Discord ID can fetch its current avatar, and adding an account with a Discord ID fetches it at once.

Every dated history entry, such as an alias, main account, introduction, account name, avatar, membership, or server name or icon, has Edit beside Remove while editing, to change its name or fill in an unknown date. `src/components/History.tsx` holds these rows.

A character's picture is their main account's avatar for the date shown, then their fallback picture, then the latest avatar of their main account or any linked account. That stand-in carries a ~ mark, as a fallback picture carries an F. The characters column names each character's main account under their name. Real names show only on the character's page.

Characters, accounts, servers, channels, and group chats are deleted from their page or window. Delete stays disabled, naming what still links to the record, until those links are removed, so nothing linked is deleted by accident. `src/modals/DeleteModal.tsx` confirms it.

## Timeline

Drag or scroll to move, and hold Ctrl while scrolling to zoom. Each dot counts a lane's artifacts in a day, week, or month, depending on the zoom, and sits on their average day, as an arrow sits on its event's day, so the two read in the right order at every zoom. Dots that would overlap are moved apart. The ruler names days at day zoom and months otherwise, with months or years on a second row. The period at the left edge is always named, so a scrolled view shows which month or year it is in. The tray's Legend button explains the dot shades, dashed outlines, arrows, event strips, and branches. Today centers the timeline on today's date in the archive's timezone.

The star beside a lane's eye makes it the main lane in this browser, and selecting the filled star again leaves none. The Lanes control in the tray offers the same choice, for narrow screens where the star and eye are hidden. Until a viewer chooses, the archive's main server is the main lane. The main lane is drawn as one thin line from the first activity on any lane to the last, which the timeline response gives as its `span`, with the lane's own stretches over it. Every other lane except Unassigned branches off it with a dotted curve where each of its stretches starts, and rejoins it where the stretch ends, whether it sits above or below the main lane.

## Album

The head shows how many artifacts match and, with no filters, the size of all their original files. Each tile's caption and the artifact window show the file's size. Stepping keeps the artifact window open and swaps its contents. Translucent panels at the screen's left and right edges step back and forward, and so do the left and right arrow keys. The panels are fixed to the screen, so they stay in the same place while the window changes size from one artifact to the next, and they cover only the middle of the screen's height, so clicking the backdrop above or below them still closes the window. A panel with nothing further that way stays in place, dimmed, so a quick extra click does not close the window. Stepping pauses while an edit is open, and the arrow keys seek instead of stepping while a video or audio player has focus. Every window that steps through artifacts works this way, from the album, timeline dots, places, the graph, events, and character pages. `Modal` in `src/ui.tsx` draws the panels for any window given `steps`. The window keeps what it has loaded and loads the next and previous artifacts ahead, so most steps show at once, and shows placeholders of the same size otherwise.

## Places

A server's page shows its artifacts oldest first, with channel filters and a channel-lane view. Group chats show the same historical list. Channel lanes group artifacts by day, week, or month to keep dots apart. They draw up to the first 2,000 matching artifacts and state when that limit is reached. The paged list retains access to every matching artifact.

Edit Place changes the base name, Discord ID, lane color, dated names, and server icons or the group chat's current icon, and edits each dated name's and icon's date. It also adds, renames, and deletes a server's channels, and deletes the server or group chat once nothing links to it. Each save checks the current version. A stale save reloads the record for review.

## Heatmap

The heatmap shows a selected year's artifacts and event starts in separate monthly calendars. A duration or occurrence window counts once, on its start or earliest possible day. Dashed outlines identify estimates and file dates. Undated artifacts are counted separately. The tray changes the year, cell size, and shared filters. Selecting a day opens the timeline with those filters.

## Graph

Characters are nodes, with a picture when one is known. The tray toggles four layers: shared artifacts, shared events, introductions, and servers where both were members at the same time. A membership with no join date is left out, and one with no leave date continues. The tray also hides pairs with fewer than one, three, or five shared artifacts. The layout is the approved deterministic one in `src/views/graph-layout.ts`: every pair pushes apart and each visible connection pulls its pair together, so the same data always draws the same picture. The pull only places nodes, and no strength score is shown. A pair stops pulling at 48 pixels apart, and pairs still closer after the picture is fitted to the box are pushed apart, so connected characters never pile up. Large archives take fewer layout steps so the page stays responsive.

Pointing at a character lights up their connections. Selecting one focuses it and links to their page. Selecting a line opens an album of the artifacts the two share under the current filters, or lists the events, introductions, and memberships that connect them when they share none. The wheel or a pinch zooms around the pointer, dragging pans, and the tray zooms out, in, and to fit. `/a/<archive>/graph?focus=<character>` opens it focused on a character.

## Board

The research board lists missing-media requests and gap cards in Needed and Unrecoverable, highest priority first. It keeps only what is still missing, so nothing records what was found or done. Selecting a request opens `src/modals/RequestModal.tsx`, which edits its description, dates, characters, events, priority, and notes in either bucket, and deletes it. Found it deletes a request, also from Unrecoverable, after a confirmation. A request moves to Unrecoverable with a reason and can be reopened. Gap cards that follow the data are deleted by themselves when the information is added. Selecting a gap card opens its priority and notes, and a button that opens the artifact, event, account, character, or place to fill in what is missing. Date-research flags and "to fill in" cards are marked done by hand, which deletes them. Cards keep their column's width, and long titles wrap. The tray adds a request, flags an artifact's date for research, and shows all cards, only requests, or only gaps. Choosing the artifact to flag lists each match's description and date only, without loading pictures. Nobody is assigned anything.

## Leaderboard

The leaderboard ranks contributors by how many records they added, from the creator stored on each record. The table shows the top ten with alternating row colors, gold, silver, and bronze badges for the first three ranks, and the viewer's own row highlighted. A viewer outside the top ten sees their row below it after a gap, with their rank, or with a dash when they added nothing in the ranked period. Each row shows the Discord account (the archive account with that Discord ID, else the name from the contributor's latest website sign-in), its Discord ID, the character the account belongs to, and the counts for the chosen month and for all time.

The tray ranks by all time or by the month, steps between months back to the first one with a counted record, and chooses what to count: artifacts, events, characters, accounts, places, missing media, or everything. This browser remembers the ranking and kind. Months follow the archive's timezone. Deleted records no longer count. Below 1400 pixels the top bar shows the Leaderboard tab as its trophy icon only, so the bar stays on one line.

## Character Page

A character's page shows their facts, picture, aliases, main accounts, each account's dated names, avatars, and memberships, who introduced them and whom they introduced, and their artifacts and events. The picture is the latest one known and says where it comes from. Selecting it opens every picture they have had, oldest first, with the same edge panels and arrow keys to step through. Originals are shown, so GIF avatars play.

Edit History adds and removes dated entries, saves the facts, uploads avatars and the fallback picture, links an existing account or adds a new one, and merges a duplicate character after reviewing every difference. Each change checks the version just loaded. An introduction this character made is changed on the page of the character who was introduced. The tray shows the character on the timeline or the graph.
