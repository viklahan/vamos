/* The stored data. See vamos.spec.md, section 2. */

export type Tier = 'OBSERVED' | 'DERIVED' | 'LEAD' | 'REQUEST';
export const TIERS: Tier[] = ['OBSERVED', 'DERIVED', 'LEAD', 'REQUEST'];

/** Where a fact came from. k: repo, help (README or help file), mcp, chat (confirmed by V), v (V's word),
 *  derived, sample (carried from the Catalog sample with no source named). */
export type SourceKind = 'repo' | 'help' | 'mcp' | 'chat' | 'v' | 'derived' | 'sample';
export const SOURCE_KINDS: SourceKind[] = ['repo', 'help', 'mcp', 'chat', 'v', 'derived', 'sample'];

export interface Source {
  k: SourceKind;
  /** What was read: a repository and branch (with @commit once a puller has read it), a file, a server. */
  ref?: string;
  /** The words the public note uses, e.g. "repository history". */
  label?: string;
  /** How it was read, e.g. "git log --format=%as". */
  how?: string;
  /** For derived facts: the facts it was worked out from. */
  from?: string[];
  /** For derived facts: how it is worked out, so Vamos can work it out again when what it rests on changes.
   *  sum, max, count (entries in a series), days (first day of a series to its read date, both counted),
   *  or mix:A+B (the sum of those kinds in a file mix). See derive.ts. */
  calc?: string;
  /** For a count of files (pull git.count): which files, as a glob over the repository's paths, e.g.
   *  "migrations/*.sql" or "**\/*.test.{ts,tsx}". */
  glob?: string;
  /** For a repository: read this commit instead of the branch head (a pin, e.g. a tree that has since changed). */
  at?: string;
}

/** Optional per-card typography override chosen in the desk inspector. */
export interface CardTypo {
  font?: string;
  size?: 'sm' | 'md' | 'lg';
  weight?: 'bold';
  italic?: boolean;
}

export interface Fact {
  /** Label, as the facts grid shows it. */
  l: string;
  /** A number, or text such as "49 of 126", or a series "2026-10-24:83 2026-10-25:145 …". */
  v: number | string;
  tier: Tier;
  src: Source;
  /** YYYY-MM-DD the value was read. */
  read?: string;
  /** Which puller refreshes it (slice 2). */
  pull?: string;
  note?: string;
  /** Optional typography override for this fact card. */
  typo?: CardTypo;
}

export interface Theme {
  bg: string; ink: string; mut: string; acc: string; line: string; card: string;
  disp: string; body: string; mono: string;
  /** Class name the theme's stylesheet uses, e.g. "t-beuk". */
  cls: string;
  dark?: boolean;
}

/** What every block may carry: where its words came from and optional card typography overrides. */
export interface BlockCommon {
  origin?: Source[];
  typo?: CardTypo;
  itemTypos?: Record<string, CardTypo>;
}

/** A text field that may hold "{source}" (filled from facts) and "{range}" (filled from a series). */
export type Text = string;

export type Block = BlockCommon & (
  | { id: string; t: 'header' }
  | { id: string; t: 'intro'; h: string; pull?: string; verdict?: [string, string]; paras: string[];
      statesH?: string; states?: string[]; note?: Text; noteFacts?: string[];
      plan?: { h: string; text: string }; chips?: string[]; stackH: string; stack: [string, string][] }
  | { id: string; t: 'arch'; h: string; lanes: Lane[]; note?: Text }
  | { id: string; t: 'flow'; h?: string; steps: [string, string, (0 | 1)?][]; pipe?: boolean; note?: Text }
  | { id: string; t: 'cards'; h: string; cards: [string, string][]; steps?: [string, string, (0 | 1)?][] }
  | { id: string; t: 'stackfull'; h: string; groups: [string, string[]][] }
  | { id: string; t: 'mcp'; h: string; say: string; intro: string; tools: [string, string][]; toolsFact?: string }
  | { id: string; t: 'mix'; h: string; fact: string; note: Text }
  | { id: string; t: 'stats'; left: StatPart[]; facts: string[] }
  | { id: string; t: 'gallery'; h: string; items: { src: string; alt: string; cap: string; w: number; h: number }[]; note?: Text }
  | { id: string; t: 'matrix'; h: string; cols: string[]; rows: string[]; src: string; alt: string; iw: number; ih: number; note?: Text }
  | { id: string; t: 'picture'; src: string; alt: string; cap?: string; w: number; h: number }
  | { id: string; t: 'screens'; h: string; items: Screen[]; note?: Text }
  | { id: string; t: 'text'; paras: string[] }
  | { id: string; t: 'pull'; pull: string; cite?: string }
  | { id: string; t: 'graph'; h: string; ref: string; mode?: string;
      nodes: { id: string; label: string; layer: string; files: number; role: string }[];
      edges: { from: string; to: string; weight: number }[];
      hubs?: { path: string; inDegree: number }[]; note?: Text }
  /** Outside links only. The next, previous and Contents links are made from the contents order. */
  | { id: string; t: 'links'; items: [string, string][] });

/** One screen of the real app (plates.ts). Never a drawing or a mock-up: from and on say where and when it was taken. */
export interface Screen {
  src: string; alt: string; w: number; h: number;
  title: string;
  text?: string;
  /** Where it was taken, as the caption says it: "beuk.studio". */
  from: string;
  /** YYYY-MM-DD it was taken. */
  on: string;
  /** Set when only the day it went into a repository is known: from names the repository, and the caption says "added". */
  added?: true;
  /** What the picture shows when that isn't real use, e.g. "beuk’s own sample story". The caption says so. */
  sample?: string;
  /** The part lifted out in colour, in percent of the picture. Left out, the whole screen is shown in colour. */
  lift?: { x: number; y: number; w: number; h: number };
  /** How the whole screen is printed. Left out: as a blueprint, light lines on the project's deep ink, which suits a
   *  light app. 'straight' keeps light light, for a dark app or a screen full of pictures. 'light' is dark ink on pale paper, for a light app
   *  that should stay light. */
  print?: 'straight' | 'light';
  /** Which side the lift stands on. Left out: away from the part it was cut from. */
  side?: 'left' | 'right';
}

/** One lane: label, its note, planned or not, and its parts [name, what, key]. */
export type Lane = [string, string, 0 | 1, [string, string, (0 | 1)?][]];

export type StatPart =
  | { k: 'profile'; h: string; facts: string[]; note?: Text }
  | { k: 'bars'; h: string; fact: string }
  | { k: 'heat'; h: string; fact: string }
  | { k: 'area'; h: string; fact: string }
  | { k: 'note'; text: Text; facts?: string[] }
  | { k: 'list'; h: string; rows: [string, string][] }
  | { k: 'heading'; h: string; note?: Text };

export interface Project {
  vamos: 1;
  id: string;
  /** As the contents page lists it. */
  name: string;
  /** As the spread's header shows it, when it differs from name ("Gooner Graphics"). */
  title?: string;
  kicker: string;
  dek: string;
  toc: string;
  /** The highlighted tag in the spread's header. */
  status: string;
  /** The contents page's status, when it differs from status. */
  tocStatus?: string;
  tags: string[];
  logo?: string;
  logoAlt?: string;
  /** An employer's project: it cannot join the contents order until V ticks cleared. */
  work?: boolean;
  cleared?: boolean;
  theme: Theme;
  sources: Source[];
  facts: Record<string, Fact>;
  blocks: Block[];
  /** Numbers in prose that V tied to a fact key, or "v" for his own word. Keyed by block id, then number. */
  ties?: Record<string, Record<string, string>>;
  /** Up to three fact keys the résumé shows for this project. Left out, the first of its facts grid that pass. */
  resume?: string[];
}

export interface Site {
  vamos: 1;
  title: string;
  owner: string;
  edition: string;
  season: string;
  buildLabel: string;
  order: string[];
  /** Where the public site will be served, e.g. "https://example.com/". Left out until V settles hosting; with
   *  it, the build adds the canonical address and the résumé names the site. */
  url?: string;
  /** Active Vamos logo mark ('aperture' | 'folio' | 'seal' | 'signal'). */
  logo?: 'aperture' | 'folio' | 'seal' | 'signal';
  contents: { h1: string; lede: string; meta: string[]; src: Source[]; typo?: CardTypo };
  about: {
    kicker: string;
    h2: string;
    role: string;
    employer: string;
    team: string;
    location: string;
    lede: string;
    paras: string[];
    src: Source[];
    /** Numbers on the landing page. A fact worked out from "@order" counts the projects in the contents order. */
    facts: Record<string, Fact>;
    stats: string[];
    /** The facts the 3D intro's opening line shows, by key. Left out, the line shows no numbers. */
    intro?: string[];
    story: { h: string; title: string; steps: [string, string][] };
    career: { start: number; end: number | null; when: string; where: string; role: string; points: string[] }[];
    works: [string, string[]][];
    /** [label, address, tier, placeholder, words after] */
    elsewhere: [string, string, 'OBSERVED' | 'REQUEST' | 'BUILD', string, string][];
    /** Parts Claude drafted from V's notes. Each holds publish until V confirms the words (removes it here). */
    drafted?: string[];
    /** The covenant line at the foot of the landing page. Left out, the built-in line is used. */
    vow?: string;
    /** Optional per-card typography overrides keyed by section/card key (e.g. 'hero', 'story:0', 'career:1'). */
    typos?: Record<string, CardTypo>;
  };
}

/** A proposal from chat, waiting in inbox/ for V (spec 2.6). The excerpt is V's own words, copied. */
export interface Proposal {
  id: string;
  /** A project id, or "about". */
  project: string;
  what: string;
  text: string;
  /** "<chat title>, <date>" */
  from: string;
  excerpt: string;
  /** Where it goes once confirmed: a fact (with fact), a paragraph, or the landing page's covenant line. */
  to?: 'fact' | 'para' | 'vow';
  fact?: { key: string; l: string; v: number | string };
}

export interface Content { site: Site; projects: Record<string, Project> }
