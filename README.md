# Vamos

V's private editor for **The Catalog**, a public portfolio site laid out like a publisher's catalog: a contents
page, one spread per project in that project's own type and colours, and an About page.

The editor is private. Everything it builds is public, so the build holds to one rule:
**a claim is either observed, or it isn't made.** Every number on the site is a fact with a tier
(OBSERVED, DERIVED, LEAD, REQUEST), a source and a read date, and the check holds back anything that can't
name its source. The full design is in [docs/vamos.spec.md](docs/vamos.spec.md).

## The desk

```
npm install
npm run vamos      # the desk on http://localhost:3000/ (PORT and HOST change it)
npm run check      # the covenant check in the terminal; exits 1 while anything is held back
npm test
```

- `content/site.json` holds the site, the contents order and the About page.
- `content/projects/<id>.json` holds one project: header, theme, sources, facts and blocks.
- `content/themes/<id>.css` holds what a theme adds beyond its colours and faces.
- `public/catalog.css` holds the shared parts. `img/` holds logos and pictures.
- `tests/golden/catalog-sample.html` is V's Catalog sample. The render tests hold the built page to it,
  word for word, section by section.

`npm run import-sample` rebuilds `content/` from the sample. It overwrites `content/`, so run it only to start
over.

Since slice 2 the desk edits. Click any part of a spread to edit it on the right; every change is checked and
saved to `content/` at once, Undo (Ctrl or Cmd+Z) puts it back, and every replaced file is kept in
`drafts/history/`. The desk takes changes only from this machine (set `VAMOS_EDIT_FROM_ANYWHERE=1` to allow
others on your network).

- **Sources and facts** on each project: add the repository ("owner/name main"), then *Re-read sources now*.
  Git runs on your machine and refreshes every fact whose *Refreshed by* names a puller: commits per day, the
  file mix, a count of files by glob, an MCP server's tool count. Worked-out facts (totals, busiest day) follow.
  README passages and stack names are offered to pick from, never applied by themselves.
- Typing over a number makes it **your word**, dated, with the old value and its source kept in the note.
- **About** holds the landing page: confirm each part Claude drafted, fill LinkedIn and email, and confirm or
  dismiss proposals from chat waiting in `inbox/`.
- Pictures: drop them onto a gallery, picture, matrix or header, or choose a file. They go to `img/<project>/`.

What it does not do yet: build the site and résumé and open the pull request (slice 3).
