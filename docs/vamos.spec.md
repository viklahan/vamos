VAMOS: SPEC FOR V1

vamos.spec.md. Written 2026-12-19 for the new repository "vamos" (not created yet). It stands alone. It follows
the shape of tools/blogeditor.spec in viklahan/beuk (the Blog Desk). Where this file and later code disagree,
the code wins: say what you found, then correct this file.

The target output is V's "The Catalog sample" (claude.ai artifact 1BGMNJcA6vcZiJh937EXwt, version
1797671193-2715): a contents page, six project spreads and an About page, each spread in its own palette and
type. The working preview of the editor is the artifact "Vamos editor preview" (BeB7AZqimsBubQGtb9Xyg2); its
files are in /mnt/project-files/vamos/preview/.


0. WHAT IT IS, AND WHAT IT MAY TOUCH

- A private, local tool for V that edits and builds a public portfolio site. It runs on V's machine and
  answers on 127.0.0.1 only. It has no login, no database and no server anywhere else.
- The editor is private. Everything it builds is public. So the build is held to the covenant (section 1).
- It lives in its own repository, vamos. It never writes into another repository. It reads them.
- It writes only inside its own repository: content/, img/, inbox/, drafts/ and dist/.
- It never deploys and never merges. Publish ends at an open pull request on the vamos repository. Deploy is
  V's.
- Names: "Vamos" is the tool. "The site" is what it builds. "A spread" is one project's page.
- Dependencies: none without V's yes. Proposed:
  - Node 22 and TypeScript, run through tsx (as the Blog Desk runs);
  - no web framework: node:http for the local server, plain modules for the editor page (the preview shows
    this is enough);
  - playwright-core with a local Chromium, for the résumé PDF only (slice 3). This one needs V's yes.
  - git and gh, for the pullers and the pull request.
- Command: npm run vamos. It takes the first free port from PORT up (3000 unless set) on HOST (0.0.0.0 unless
  set) and prints the address. (V changed this from 127.0.0.1:8120 on 19 Dec 2026, commit a1f1ae1.) Because it
  can listen beyond this machine, the desk takes changes only from this machine, only from its own page (a
  header the page sends, and no other site's origin), unless VAMOS_EDIT_FROM_ANYWHERE=1 is set. Reading is open
  to whoever can reach the port.


1. THE COVENANT

V's words: "a claim is either observed, or it isn't made." Every number and every factual line on the
public site obeys it.

1.1 Tiers. Every fact carries one.
- OBSERVED: read from a named source, with where it was read and the date. A value V types himself is
  OBSERVED with source "your word" and the date he typed it.
- DERIVED: worked out from other facts, which are named. It is only as good as they are: a DERIVED fact
  built on a LEAD is held back.
- LEAD: a source is named but not read, or read without a path, or a chat proposal V has not confirmed.
- REQUEST: nothing yet; it waits on V.

1.2 What holds back publish (the build refuses):
- any fact on a public page that is LEAD or REQUEST;
- an OBSERVED fact with no source or no read date;
- a DERIVED fact that rests on a fact that is not OBSERVED or DERIVED;
- a number in prose (digits or number words, two and up) that is not tied to a fact or marked as V's word.
  Left out of this check: a version right after a name ("Node 22", "OAuth 2.1") and a number joined to a
  word ("two-step"). The words "one" and "a" are not counted;
- a picture or logo with no alt text;
- an About or contact field still waiting on V;
- a chat proposal that has not been confirmed (it never reaches the site at all).

1.3 What publish shows but lets through:
- "Rests on your word": every number V typed or marked as his word, listed, so he sees them all at once.
- "Worth a look": a repository read with no commit recorded; a read older than 30 days; ink on ground below
  4.5 to 1 contrast.

1.4 On the public page:
- No tier marks and no editor chrome.
- Under each chart or file mix, the note the sample already uses: "Source: repository history, read
  18 Dec 2026." It is written from the facts, never typed.
- Nothing from chat, mail or another session appears unless V confirmed it in the inbox (2.6).
- Nothing about V's employer that is not public. A project marked work: true cannot be added to the
  contents order until V ticks "cleared to show" on it. (Today all six projects are V's own.)


2. THE STORED DATA

2.1 The repository
  content/site.json            the site: title, owner, edition, contents order, contents and About pages
  content/projects/<id>.json   one per project: header, theme, sources, facts, blocks
  img/<id>/...                 logos and pictures, as uploaded, plus resized copies (2.5)
  inbox/<date>-<slug>.json     chat proposals waiting on V (2.6)
  drafts/                      autosave; ignored by git
  dist/                        the built site and résumé; ignored by git, built fresh each time
Samples of site.json and two project files, in this format, filled from the Catalog sample, are in
/mnt/project-files/vamos/sample-data/.

2.2 site.json
  { "vamos": 1, "title", "owner", "edition",
    "order": ["onvify", "donut", "beuk", "quietshelf", "gooner", "meadowbee"],
    "contents": { "h1", "lede", "ledeSrc": [source], "meta": [..] },
    "about": { "h2", "paras": [..], "parasSrc": [source], "career": [[when, where, what]],
               "elsewhere": [[label, address, tier, note]] } }
- The order is the contents order. Catalog numbers (No. 01 …) come from it and are never stored.

2.3 projects/<id>.json
  { "vamos": 1, "id", "name", "kicker", "dek", "toc", "status", "tags": [..], "logo", "logoAlt",
    "work": false,
    "theme": { "bg", "ink", "mut", "acc", "line", "card", "disp", "body", "mono" },
    "sources": [ { "k": "repo", "ref": "github.com/viklahan/beuk", "branch": "main" }, … ],
    "facts": { "<key>": fact, … },
    "blocks": [ block, … ] }
- A fact:
    { "l": "Commits", "v": 2669, "tier": "OBSERVED",
      "src": { "k": "repo", "ref": "viklahan/beuk main@be80d06", "how": "git log --format=%as" },
      "read": "2026-12-19", "pull": "git.commits", "note": "" }
  - k is one of: repo, help (a help file or README), mcp, chat (confirmed by V), v (V's word), derived,
    sample (carried from the Catalog sample, source not recorded).
  - pull names the puller that refreshes it. A fact with no pull is never changed by a re-read.
  - A series (commits per day) is a fact too: "2026-10-24:83 2026-10-25:145 …".
  - When V types over a pulled value, the fact becomes source "your word", read today, with a note giving
    the old value and its source. The old value is kept in that note, never silently lost.
- Fonts: any family the site can serve. V1 offers the ten the sample loads: Archivo, Bitter, Cormorant
  Garamond, Epilogue, Fredoka, IBM Plex Mono, JetBrains Mono, Karla, Lato, Literata. Fonts are self-hosted in
  dist/ at build so the public site asks no font host (as Beuk's blog does).
- A theme may carry the sample's small per-project touches (Onvify's heavy pull line, beuk's italic pull,
  GoonerGraphics' narrow uppercase). In v1 they live in one stylesheet per theme in content/themes/<id>.css,
  copied from the sample.

2.4 Blocks. Each is { "id", "t", …fields }. See section 3.

2.5 Pictures
- Uploads are stored as sent in img/<id>/, and the build writes a 1600 px and an 800 px WebP of each (as
  the Bodega picture was done). Alt text is required (1.2).
- Logos keep their own format; SVG stays SVG.

2.6 The inbox (chat as a source)
- Vamos cannot read chat. A Claude session that V asks to look through chats writes proposals into inbox/:
    { "id", "project", "what", "text", "from": "<chat title>, <date>", "excerpt": "<V's words, verbatim>" }
- The excerpt must be V's own words, copied, never a summary. A proposal is a LEAD.
- In Vamos, V confirms or dismisses each one. Confirmed, it becomes source "chat", tier OBSERVED, read on
  the day he confirmed, with "from" kept. Dismissed, it is deleted.


3. THE BLOCK MAP

The sample's parts, as blocks. Fact fields name keys in the project's facts.
 1. header       name, kicker, logo, dek, status, tags. One per spread, always first.
 2. intro        h, pull, paras, optional verdict pair, states, note (+ noteFacts), stack rows. The
                 sample's two-column "What it does" + "Stack".
 3. pull         one line set large, optional credit.
 4. text         paragraphs.
 5. arch         architecture lanes: [label, note, planned, [[part, what, key]]], and a note.
 6. flow         steps joined by arrows, one key step.
 7. stackfull    "Stack, in full": groups of chips. (Not in the preview; same pattern as arch.)
 8. mcp          example ask, intro, tool list, toolsFact.
 9. mix          file mix, from one fact.
10. stats        charts (heatmap, cumulative line, monthly bars, profile bars) and a facts grid.
11. picture      one upload, alt, caption.
12. gallery      a sideways row of uploads (GoonerGraphics' seven designs).
13. matrix       a picture with row and column labels (GoonerGraphics' render matrix).
    screens      real screenshots as plates, one part lifted out (see "Screens", before 14).
14. timeline     dated rows (the About career).
15. links        buttons at the foot.
Contents and About are pages, not projects. Their fields are in site.json.


4. THE EDITOR

Working preview: "Vamos editor preview". It runs on two real spreads (Onvify, beuk), with the contents page,
the About page and the other four as stubs.
- Top bar: where you are, Undo, Sources shown / Reader view, Publish…
- Left, Pages: Contents, the projects in contents order, About. Drag a project, or use its arrows, to
  reorder; catalog numbers follow at once. A red count shows how many things on that page hold back publish.
- Middle, the spread as the site will show it, in the project's own theme. The whole editor takes that
  theme while you are on the project (V's ask: "when we get to the project, its the same experience").
  - Click a block to select it: move up, move down, duplicate, delete.
  - "+ Add block" between blocks opens the palette.
  - Sources shown: a dot after each fact, coloured by tier, with its source on hover. A block that holds back
    publish has a red edge. Reader view hides all of it.
  - Pictures can be dropped straight onto a picture or gallery block.
  - The sample's narrow-screen rules apply at the middle column's width (container queries), so the spread
    reflows as it will on a phone.
- Right, the inspector, three tabs:
  - Block: the block's fields; "Numbers in the text", one row per number, tie it to a fact or mark it as
    your word; the facts the block shows, each with value, tier, source, where, read date and its issues.
  - Theme: six colours, three faces, and the contrast of ink on ground.
  - Sources: the project's sources, "Re-read sources now", the change table after a re-read, every fact.
- Undo: every change, Ctrl or Cmd+Z, for as long as the desk is open (typing in one field counts as one
  change). Every change is saved to content/ at once (typing waits for a pause), after the server's own check
  of the whole content; a save that would leave content/ with problems is refused with the reasons. Each file a
  save replaces is kept in drafts/history/ (the last 200), so nothing is lost past the desk's own undo.
  (Changed from "autosave to drafts/": git already shows what changed in content/, and publish commits it.)
- Keyboard: every control is a button or a field; Escape closes the publish list. (Built: the spread is the
  real site in a frame, so blocks are chosen by clicking; Enter on a block is not there yet.)
- As built in slice 2, the middle is the server's own render of the site in a frame, so the site's
  narrow-screen rules apply at the middle column's width without container queries.


5. THE PULLERS

They run on V's machine, with his own git and gh. Each fills only facts whose "pull" names it, and writes
the commit it read into the fact's ref. A puller never turns a LEAD into OBSERVED unless it read that exact
value.

5.1 git (per repository source)
- Fetch: git clone --filter=blob:none (history without file contents) into a cache folder, then
  git fetch on later runs.
- git.perDay: git log --format=%as on the branch, counted per day. Author dates in the author's own zone.
  VERIFIED 2026-12-19: this reproduces the sample's beuk series day for day through 16 Dec 2026. Committer
  dates (%cs) do not (they differ on 31 Oct, 1, 2 and 5 Nov, among others).
- Commits and the busiest day are DERIVED facts with a rule (src.calc: sum, max), worked out again whenever
  the series changes, rather than pullers of their own. The rules: sum, max, count, days (first day of a series
  to its read date, both counted) and mix:A+B (kinds in a file mix). A derived fact that disagrees with its
  rule holds back publish.
- git.fileMix: git ls-tree -r at the commit, counted by extension (as built; the cache is a bare clone), keeping
  the kinds the fact already shows (V's pick) or the eight largest, vendor/, node_modules/, dist/ and build/ left out,
  images and fonts left out. VERIFIED 2026-12-19 on beuk main@be80d06: TypeScript 899, Markdown 435,
  JSON 356, TSX 210, HTML 179, MJS 75, CSS 46, SQL 35. The sample (read 18 Dec) had Markdown 436 and MJS 77,
  so the counts move with the repo, as they should.
- git.stack: package.json dependencies, requirements.txt or pyproject.toml, Dockerfile FROM lines and
  docker-compose service images. Offered as stack chips, each with its file as source. V picks which show.
- git.count: the number of files matching src.glob (e.g. migrations/*.sql, **/*.test.{ts,tsx}). The glob
  goes into the fact's "how". This is how a count of test files is read.
- Test counts passing: only from a test run log or a CI run (its id is the source). Without one, the fact
  stays a LEAD.
- A repository source may pin a commit (src.at): every git puller then reads that commit, not the branch.

5.2 help (README and help files)
- Reads README.md and docs/ or help/ in the repository at the same commit.
- Offers passages for prose blocks. A paragraph drafted from one keeps the file and commit in the block's
  sources. Numbers in it still need their own fact or V's word (1.2).

5.3 mcp
- For a project with an MCP server, the tool list is read with tools/list. The tool count and names become
  facts with source "MCP server, tool list".
- Read 2026-12-19: the Beuk server lists 11 tools, the same 11 names the sample shows.
- As built: mcp.tools fills the count from tools/list over streamable HTTP (JSON or event-stream answers,
  paged). The server address is the source's ref; it must be https (or http on this machine). A token, when
  the server wants one, comes from VAMOS_MCP_TOKEN. The names are offered beside the MCP block.

5.4 chat
- Through the inbox only (2.6).


6. BUILD AND PUBLISH

6.1 The check (section 1) runs first, on the content. Any hold stops the build and lists every hold, with
"Go" to the block.

6.2 The build writes dist/:
- index.html: the contents page, every spread and About, with hash routes like the sample (#onvify …) and
  the sample's previous/next bar and arrow keys.
- the theme stylesheets, self-hosted fonts, pictures.
- resume.pdf: from site.json's About and career, and each project's name, dek and top facts, printed by
  Chromium. Same facts, same covenant. (Slice 3.)
- The check runs again over the built HTML: every number left in it must trace to a fact (a data-fact
  attribute the build adds and then strips).

6.3 Publish: on a new branch site/<date> of the vamos repository, commit content/ and img/ (never drafts/
or dist/), push, open a pull request listing what changed and the check's result. It ends there. Where the
site is served from is still open (9).


7. SLICES (each its own pull request)

1. Read-only: load content/, render the contents page and spreads exactly as the sample does (the sample is
   the golden file: the two spreads in the preview must match it), the check and its list.
2. Editing: inspector, palette, themes, uploads, reorder, undo, autosave, the git and mcp pullers, the
   inbox. Done, see 12. The resized WebP copies of uploads (2.5) are made by the build, in slice 3.
3. Build and publish: dist/, self-hosted fonts, résumé PDF, the pull request. Done, see 13.


8. NOT IN V1

- Editing on a phone. The editor is for a desktop browser; the built site works on phones.
- Pulling from private repositories that gh on V's machine cannot read.
- Any hosted or shared version of the editor.
- Analytics, comments or forms on the public site.


9. OPEN, FOR V

- Where the public site lives (a domain or subdomain, and what serves it). The build does not depend on it.
- The vamos repository: V creates it. Slice 1 starts once it exists and V says go.
- playwright-core for the résumé PDF (0): no longer needed. Slice 3 prints with Edge or Chrome already on the
  machine (13).
- The four spreads not in the preview (DONUT, Quiet Shelf, GoonerGraphics, MeadowBee) come over from the
  sample in slice 1, with their facts as LEADs until their repositories are read.


10. WHAT THE SAMPLE CAN'T BACK YET (from the preview's check, 2026-12-19)

These are the sample's own numbers. They may well be right; the covenant only says the site can't print
them until a source is recorded.
- Onvify: every fact (82 cases, 11 gates, 552 rows, 204 runnable, 1,403 cases cross-referenced, 25 specs,
  97 unit tests, 6 MCP tools, the per-profile counts, commits per month). The sample names "the probe's
  profile tables" for some, with no path. The Onvify repository was not reachable from here.
- beuk: settled. Server tests passing (2,204) came off the page on 22 Dec, with no run to read it from. Import
  formats is 8, from the README. Test files, route modules, tools and migrations have facts with their reads.
- About: LinkedIn and a public contact address wait on V.


11. THE LANDING PAGE (V, 2026-12-19)

V: the site Vamos builds is his profile, 18+ years of work and his story; it opens on a landing page that is the
About page, stylish and rich enough that recruiters want to go through it.
- Order: About (the landing page, the address with no #), then Contents, then the spreads. The top bar's home
  link goes to About, and its last link reads "Work" and goes to Contents.
- Parts, top to bottom: name and role, the headline, an opening paragraph, a career scrubber (one bar per
  employer, a red line at the build date); the numbers; a field story told as an incident report; "The other
  half" (V's own paragraphs, and a tile per project in that project's colours); the career in full; skills as
  chips; elsewhere, and the covenant line.
- Data: site.json about.facts and about.stats. Each number is a fact; V's stated numbers are OBSERVED on his
  word and listed under "Rests on your word". "Products built and run" is worked out from the contents order
  ("@order") and holds if it ever disagrees with it.
- about.drafted lists the parts Claude wrote from V's notes. Each holds publish until V reads it and takes it
  off the list.
- The contents page and the six spreads are still held to the Catalog sample word for word. About no longer is;
  its test checks that every About line the sample had is still there, apart from the old three-line career.


THE PROJECT CUBE (22 Dec 2026)

- public/cube.js and public/cube.css, on Contents above the list. One side for each project, in its own theme. It is
  built in the browser from the contents list (.toc), so it shows only what the list says and brings no claim of its
  own. The list stays the plain way to every project, and stands alone with no script or no 3D.
- Two buttons say what a drag does. Turn: a drag anywhere turns the whole cube, and a finger moving up or down scrolls
  the page. Twist: a drag on a tile twists its row or column, and a drag beside the cube turns it; there a finger on the
  cube itself does not scroll. A mouse starts on Twist, a finger on Turn. The logo buttons always turn it.
- A tap on the front, or Enter, opens that project. On a mixed cube a tap opens the project its tile belongs to, and a
  logo button brings up the side where that project's middle tile is.
- Keys on Turn: arrows turn. On Twist: arrows move a marker, and past an edge turn the cube; Shift and an arrow twists.
- Every twist is remembered, by hand or by "Mix it up", so "Put it back" always solves it. A cube solved by hand counts,
  whichever way round it lies.
- Six sides: with more projects it shows the first six, with fewer the spare sides open About.
- Reduced motion: no arrival, no mixing, and turns are instant. Nothing is drawn while it is at rest.
- CSS 3D, no library.
- Not yet seen in a real browser when written: tests/cube.test.ts covers the turning and the puzzle.


12. SLICE 2, AS BUILT (19 Dec 2026)

- The desk writes. Routes, all refused unless the request comes from this machine and the desk page (0):
  PUT /api/project/<id>, PUT /api/site, POST /api/project (a new project, outside the contents order until
  added), POST /api/picture?project=&name= (the picture as sent, into img/<project>/, never over another file;
  SVG with script refused; pictures are served with a sandboxing policy), POST /api/pull/<id> (re-read),
  POST /api/inbox/<id>/confirm and /dismiss.
- Typing over a value (spec 2.3) is enforced by the server, not only the page: a value that changes while its
  tier and source stay the same becomes "your word", read today, with the old value and source in the note,
  and loses its puller, so a re-read never writes over it.
- New fields: src.calc (derived rule), src.glob (file count), src.at (pinned commit), a block's origin (where
  its words came from: a help file at a commit, a confirmed chat line), about.vow (the covenant line at the foot
  of the landing page; built-in line when empty), and a picture block (one picture, alt text, caption).
- The inbox (2.6): a proposal may say where it goes once confirmed: "fact" (with fact: key, l, v), "para" (the
  default: a text block before the links, or an About paragraph) or "vow". Confirmed, it carries the chat as its
  source; dismissed, the file is deleted.
- tests/fixtures/catalog/ keeps the content as imported from the sample: the render tests hold that to the
  sample word for word, while content/ itself moves as the pullers read fresh numbers.
- First reads, 19 Dec 2026 (in content/):
  - beuk, main@be80d06: 2,669 commits (sample 2,664), Markdown 435 and MJS 75 (sample 436, 77); 593 test files
    (**/*.test.{ts,tsx,mjs,js}); 35 SQL migrations (migrations/*.sql); 40 route modules (src/routes/*.ts);
    11 MCP tools, read through Claude's Beuk connector. Still held: server tests passing (needs a run) and
    import formats: the spread says seven, and the README at be80d06 lists eight (Word, OpenDocument, web page,
    Markdown, plain text, RTF, PDF, EPUB). That one is V's to settle.
  - MeadowBee, viklahan/meadowbee main@d888107: the sample’s series matches through 17 Dec; 35 commits now.
  - Quiet Shelf, viklahan/quietshelf main@a9f868e: the sample's series matches through 21 Aug; 133 commits.
    The sample's file mix matches the tree at 2de1f59 (7 Dec 2026) exactly, but main was rebuilt on 18 Dec and
    no longer has those files, so the file mix is left as a LEAD, not refreshed, until V chooses.
  - GoonerGraphics: viklahan/goonergraphics added as a source (none of its facts is a repository count).
  - DONUT (private) and Onvify (no repository found) are not read yet.


13. SLICE 3, AS BUILT (19 Dec 2026)

- npm run site builds dist/; npm run site:draft builds drafts/site/ whatever holds (a banner on every page,
  noindex, never published); npm run publish builds and opens the pull request (6.3); --dry-run prints it instead.
  The desk's Publish… builds either and serves them at /built/site/ and /built/draft/.
- The check now also reads a spread header's kicker, dek, contents line, status and tags for numbers (Quiet Shelf's
  "Five free tools" was not read before).
- Build order: check (refuse on any hold) → stylesheets → faces → pictures → résumé → site rendered with marks →
  trace → marks stripped → written. Everything goes to .cache/stage-* first and replaces dist/ only when whole.
- The trace (6.2): every element with a fact mark must name a fact that passes, and every place a fact's value is
  shown (facts grids, charts, profile bars, file mixes, landing numbers) must carry a mark. Numbers in prose are
  held by the prose check (1.2), not by the trace.
- Faces (2.3): fetched once from Google Fonts with a current Chrome's user agent, Latin and Latin Extended blocks
  only, kept in .cache/fonts/; each family's OFL.txt from github.com/google/fonts is kept with them and written to
  dist/fonts/LICENSES.txt. All thirteen families Vamos offers are OFL (checked 19 Dec 2026).
- Résumé: resume.ts, Letter paper. A project's "resume" field (fact keys) picks its numbers; otherwise the first
  three of its facts grid that are OBSERVED or DERIVED, numeric and not held. Each project card names its sources,
  a worked-out fact speaking for the fact it rests on.
- PDF: browser.ts finds Edge or Chrome (VAMOS_BROWSER first; on Windows Edge first) and runs it headless with a
  temporary profile: --print-to-pdf, no header or footer. No dependency added. With no browser, or if printing
  fails, the site links resume.html and the build says why. Not yet run against a real browser: the cloud machine
  that built slice 3 could not download one, so the tests use a stand-in script.
- Head: description, Open Graph and schema.org Person (name, role, employer, place, links). site.json "url"
  (https) adds the canonical address and puts the site on the résumé; still open (9).
- Publish commits content/, img/ and inbox/ (inbox/ added: confirming or dismissing a proposal changes it). The
  branch is site/<date>, or site/<date>-2 and on if taken locally or on origin. It refuses when nothing in those
  folders changed.
- Not done: the 1600 and 800 px WebP copies of pictures (2.5). They need an image tool, and the only one on hand
  without a new dependency is the browser, which could not be tested here. Pictures are copied as stored.


SCREENS (22 Dec 2026)

- A "screens" block shows real screenshots of the app as catalogue plates. The whole screen is printed as a blueprint
  in the project's own ink and paper (theme.acc and theme.card), one part is cut out of it, and that part stands
  beside it in full colour and larger, with a beam joining the two. Pointing at a plate, or reaching its link by
  keyboard, brings the real colours back; opening it shows the whole screen.
- Nothing is drawn. The blueprint is CSS blending over the same picture file, and the lifted part is a crop of it, so
  a plate costs one picture. The covenant holds for pictures too: the block takes captures only, each says where and
  when it was taken (from, on) and, when it shows made-up data, whose (sample). The check holds back a screen with no
  picture, title, alt text, place or date, and reads the words for numbers like any other block. It cannot tell a
  capture from a mock-up. That stays V's word.
- When only the day a picture went into a repository is known, added says so and the caption reads "From …, added …".
- lift is a box in percent of the picture; src/plates.ts works out everything else from it (sizes, side, beam, where
  the caption goes). Without a lift the whole screen shows in colour. print: "straight" leaves light light, for a dark
  app or a screen full of pictures. print: "light" is dark ink on pale paper; beuk uses it (V, 22 Dec 2026). Plates are numbered through the spread.
- In the desk: drop screenshots on the block, drag the box on the picture (or type it), fill in the words. A picture
  over 2,000 px, or heavier than its WebP, is stored as WebP at 2,000 px. Safari can't write WebP, so there the file is
  stored as it was chosen. Replacing a picture keeps the words and the box and clears the date.
- Motion: the lift rises out of the plate the first time it is seen. Not with reduced motion, not in the desk, and
  without JavaScript every plate stands finished and its link opens the picture.
- beuk's four are from beuk.studio, signed out, showing its own sample story, 22 Dec 2026, on a 1440 x 900 window.
- MeadowBee's four come from its own repository (public/tour), taken on 18 Dec 2026: the build stamp in the pictures and
  the commit are ten minutes apart. The speller, Clover, is made up. Quiet Shelf's three are from quietshelf.studio,
  22 Dec 2026, with a short story written for the pictures; the ones in its repository show an older build.
  GoonerGraphics' one was already on its page, from its README. DONUT and Onvify have no captures yet.


14. LAUNCH BLOCKERS, AS FIXED (21 Dec 2026)

- The 3D intro's opening line (the swarm) is made from About facts: about.intro lists their keys, and each is said
  as its value and its own label ("15,000 devices across remote deployments."). They are ticked under "The numbers"
  in the desk. The check and the trace cover them, and the trace refuses any other number in that line.
- Blog posts obey the covenant (claims.ts). A number in a post passes when its own sentence, table row or spec row
  cites a listed source ([^1]), or when V marks it as his word (post.ties: block id, then the number). A quote or
  excerpt block needs one or the other too, under the key "quote". The title, summary and lead caption (block
  "head") can't carry a citation, so a number there passes when the article backs the same number. A source needs a
  title, and an address or a publisher. Pictures need alt text unless marked decorative. The score on a verdict card
  is V's opinion and is not read as a claim.
- Publishing a draft refuses on any failed required rule or open claim. A published post may be saved with one open,
  as a spread may, but it then holds back every build, publish and deploy (page "blog/<folder>" in the check).
  Drafts hold nothing back. "My word" is dropped when the number or quotation it was given to leaves the block.
- The number check no longer takes a word that only opens a sentence for a name, so "In 40 cases" is a claim.
- deploy.yml: npm ci (package-lock.json now lists three), typecheck and tests, then the covenant check. Held on a
  push: a warning, nothing built. Held on a run started by hand, or a check that did not finish: the run fails. The
  secrets are looked for in a step of their own, because a step's if: can't read them.
- LinkedIn and the contact email on About: given by V in chat, 21 Dec 2026.
- Reads, 21 Dec 2026 (in content/): 62 held back before, 48 after (these two included).
  - MeadowBee, main@eef3be4: 59 commits, 7 days old, 45 UI components (src/components/*.tsx), 23 test files
    (**/*.test.{ts,tsx}). Both globs give the sample's 28 and 7 at 37b5fd6 (17 Dec), so they count the same thing.
    6 public MCP tools, read through Claude's Meadowbee connector.
  - Quiet Shelf, main@6771f2d: 151 commits, 5 services (app/services/*/router.py), 282 test functions (the same
    count gives the sample's 207 at 2de1f59), no accounts (README). Its Python build is back on main since 20 Dec.
  - Settled with V on 22 Dec: Quiet Shelf's file mix and beuk's import formats are read at their repositories,
    GoonerGraphics describes the Studio on its main, and DONUT describes the Jetson build, pinned at 661bc60
    (2 Nov 2026), because main holds a different build since 20 Dec. Still V's: access to Onvify.
