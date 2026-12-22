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
npm run site:draft # the site and résumé as they stand, into drafts/site/, with a draft banner; never public
npm run site       # the public site and résumé into dist/; refuses while anything is held back
npm run publish    # build, then a branch site/<date> with content/, img/ and inbox/, pushed, and a pull request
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
- Pictures: drop them onto a gallery, screens, picture, matrix or header, or choose a file. They go to `img/<project>/`.

## Build and publish (slice 3)

- **The build** checks first and refuses while anything holds back publish. It then renders the site with a mark on
  every number that comes from a fact, traces each mark to a fact that passes (and fails if a number shows with
  no mark), takes the marks off and writes `dist/`: `index.html` (About first), `css/`, `img/` (only the pictures
  the site shows), `fonts/` and the résumé. A failed build leaves the old `dist/` as it was.
- **Faces are self-hosted.** The first build fetches the faces the site uses from Google Fonts (Latin and Latin
  Extended only) and keeps them in `.cache/fonts/`, with each face's licence (all SIL Open Font License) in
  `dist/fonts/LICENSES.txt`. The public site asks no font host.
- **The résumé** (`resume.html`, Letter paper) is made from the same data: About, the landing numbers, the career,
  the field story, the skills and each project with up to three of its numbers and their source. It never shows
  a number that holds back publish, even in a draft. A project's `resume` field picks its numbers; left out, the
  first that pass from its facts grid. `resume.pdf` is printed by **Edge or Chrome already on your machine**,
  headless and with a throwaway profile, so Vamos adds no dependency. `VAMOS_BROWSER` names a browser by path.
  With none found, the site links `resume.html` instead and the build says so.
- **Recruiter extras** in the head: a description, sharing card tags and schema.org Person data. Set `url` in
  `site.json` once hosting is settled to add the canonical address.
- **Publish** builds again, then, with your own git and gh: a new branch `site/<date>`, a commit of `content/`,
  `img/` and `inbox/` only, a push, and a pull request into main listing what changed and the check's result.
  It stops there; merging and deploying are yours. `npm run publish -- --dry-run` changes nothing and prints the
  pull request it would open. After publishing you are on the new branch; once it is merged,
  `git switch main && git pull`.
- In the desk, **Publish…** builds drafts or production sites and pushes/deploys both **Catalog** and **Blog** together.

## Publishing & Deploying to Production (Hetzner)

Vamos ships both **The Catalog** (`dist/index.html`) and **The Blog** (`dist/blog/`, `dist/blog/feed.xml`, `dist/sitemap.xml`, `dist/robots.txt`) in one pipeline. Local blog drafts (`content/blog/_draft-*`) stay strictly on your machine and are never committed or deployed.

1. **Configure your server once**: copy `.env.example` to `.env` (gitignored) and set `VAMOS_PROD_HOST`, `VAMOS_PROD_PATH` (e.g. `/var/www/vamos`), and optional `VAMOS_PROD_URL` / `VAMOS_SSH_KEY`.
2. **Serve `dist/` on Hetzner**: copy `deploy/Caddyfile` to `/etc/caddy/Caddyfile`, replace `example.com` with your domain, and reload Caddy for automatic HTTPS.
3. **Ship from the Vamos Desk or terminal**:
   - **Desk**: open **Publish…**, choose **Push directly to main** or **Open pull request**, and click **Ship to repo & prod** (or **Push to repo** / **Deploy to prod** separately; toggle **Dry run** to preview first).
   - **Terminal**:
     - `npm run ship` — build Catalog + Blog, commit & push to `main`, and rsync `dist/` to Hetzner.
     - `npm run deploy` — build and rsync `dist/` directly to Hetzner (`-- --dry-run` to preview).
     - `npm run publish -- --direct` — build and commit/push directly to `main` (omit `--direct` for a PR).
   Published posts are held to the same check as the spreads: a post that breaks a required editorial rule, or makes a
   claim with no source, can't be published, and one edited that way later stops the build, publish and deploy.
4. **Automatic CI/CD**: `.github/workflows/deploy.yml` runs the tests and the covenant check on every push to `main`. While anything is held back it stops there with a warning and deploys nothing (a run started by hand fails instead). With nothing held it builds `dist/` and rsyncs it to Hetzner, once you add `HETZNER_HOST`, `HETZNER_USER`, `HETZNER_SSH_KEY`, `HETZNER_PATH` (and optional `HETZNER_PORT`) in your repository's GitHub Secrets.

