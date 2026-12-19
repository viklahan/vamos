# Vamos

V's private editor for **The Catalog**, a public portfolio site laid out like a publisher's catalog: a contents
page, one spread per project in that project's own type and colours, and an About page.

The editor is private. Everything it builds is public, so the build holds to one rule:
**a claim is either observed, or it isn't made.** Every number on the site is a fact with a tier
(OBSERVED, DERIVED, LEAD, REQUEST), a source and a read date, and the check holds back anything that can't
name its source. The full design is in [docs/vamos.spec.md](docs/vamos.spec.md).

## Slice 1: the read-only desk

```
npm install
npm run vamos      # the desk on http://127.0.0.1:8120/ (or the next free port)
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

What slice 1 does not do yet: edit (slice 2), pull fresh numbers from repositories (slice 2), or build and
publish (slice 3).
