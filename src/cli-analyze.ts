/* npm run analyze [projectId|--all] [--apply]
   Runs Vamos's Graphify & Archify Repository Intelligence Engine against real GitHub repositories
   configured on Catalog projects.
   - Prints a concise breakdown of subsystems, import edges, central hub modules, API routes, SQL tables,
     Archify layers, and GitHub metadata (description, license, release, stars).
   - With --apply, upserts the extracted Graphify `graph` block and missing OBSERVED facts into
     content/projects/<id>.json (never silently overwriting existing V-authored facts or blocks). */
import { load } from './content.ts';
import { loadDotEnv } from './deploy.ts';
import { today } from './server.ts';
import { Refused, reread, saveProject } from './store.ts';
import type { Block } from './types.ts';

loadDotEnv('.');

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const all = args.includes('--all');
const targetIds = args.filter(a => !a.startsWith('-'));

const c = load('content', 'public');
const ids = targetIds.length
  ? targetIds
  : Object.values(c.projects)
      .filter(p => (p.sources || []).some(s => s.k === 'repo'))
      .map(p => p.id);

if (!ids.length) {
  console.log('No projects with a repository source found.');
  process.exit(0);
}

const date = today();
const githubToken = process.env.GITHUB_TOKEN;
const mcpToken = process.env.VAMOS_MCP_TOKEN;

for (const id of ids) {
  if (!c.projects[id]) {
    console.error(`Unknown project "${id}". Available: ${Object.keys(c.projects).join(', ')}`);
    if (!all) process.exit(1);
    continue;
  }
  console.log(`\n━━ ${c.projects[id].name} (${id}) ━━`);
  try {
    const r = await reread('.', id, { today: date, mcpToken, githubToken });
    for (const line of r.reads) console.log(`  Read: ${line}`);
    for (const err of r.errors) console.error(`  Error: ${err}`);
    if (r.changes.length) {
      console.log(`  Refreshed ${r.changes.length} fact(s):`);
      for (const ch of r.changes) console.log(`    · ${ch.l}: ${ch.old} → ${ch.now}`);
    }
    for (const intel of r.offers.intel) {
      const badge = intel.sourceMode === 'graphify-native' ? 'GRAPHIFY' : intel.sourceMode === 'archify-native' ? 'ARCHIFY' : 'EXTRACTED';
      console.log(`  [${badge}] ${intel.ref}`);
      if (intel.github) {
        const g = intel.github;
        const meta = [g.language, g.license, g.latestRelease, g.stars !== undefined ? `${g.stars} stars` : ''].filter(Boolean).join(' · ');
        if (g.description) console.log(`  GitHub: ${g.description}`);
        if (meta) console.log(`  Meta:   ${meta}`);
      }
      const st = intel.stats;
      console.log(`  Graph:  ${st.sourceFiles} modules · ${st.importEdges} internal imports · ${st.subsystems} subsystems · ${st.routes} routes · ${st.sqlTables} SQL tables · ${st.testFiles} tests`);
      if (intel.hubs.length) {
        console.log(`  Hubs:   ${intel.hubs.slice(0, 4).map(h => `${h.path} (${h.inDegree} in)`).join(', ')}`);
      }
      if (intel.archLanes.length) {
        console.log(`  Lanes:  ${intel.archLanes.map(l => `${l[0]} (${l[3].length})`).join(' → ')}`);
      }

      if (apply && intel.nodes.length) {
        const fresh = load('content', 'public').projects[id];
        const existingIdx = fresh.blocks.findIndex(b => b.t === 'graph');
        const nextId = () => {
          let n = fresh.blocks.length + 1;
          while (fresh.blocks.some(b => b.id === `${fresh.id}${n}`)) n++;
          return `${fresh.id}${n}`;
        };
        const graphBlock: Block = {
          id: existingIdx >= 0 ? fresh.blocks[existingIdx].id : nextId(),
          t: 'graph',
          h: 'Codebase structure & dependency graph',
          ref: intel.ref,
          mode: badge,
          nodes: intel.nodes.map(n => ({ id: n.id, label: n.label, layer: n.layer, files: n.files, role: n.role })),
          edges: intel.edges.map(e => ({ from: e.from, to: e.to, weight: e.weight })),
          hubs: intel.hubs.slice(0, 5).map(h => ({ path: h.path, inDegree: h.inDegree, exports: h.exports })),
          origin: [{ k: 'repo', ref: intel.ref }],
        };
        if (existingIdx >= 0) fresh.blocks[existingIdx] = graphBlock;
        else {
          const linksIdx = fresh.blocks.findIndex(b => b.t === 'links');
          fresh.blocks.splice(linksIdx < 0 ? fresh.blocks.length : linksIdx, 0, graphBlock);
        }
        let addedFacts = 0;
        for (const fo of intel.factOffers) {
          if (fresh.facts[fo.key]) continue;
          fresh.facts[fo.key] = {
            l: fo.l,
            v: fo.v,
            tier: 'OBSERVED',
            src: { k: 'repo', ref: intel.ref, label: 'repository graph analysis', how: fo.how, ...(fo.glob ? { glob: fo.glob } : {}) },
            read: date,
            ...(fo.pull ? { pull: fo.pull } : {}),
          };
          addedFacts++;
        }
        saveProject('.', fresh, date);
        console.log(`  Applied: ${existingIdx >= 0 ? 'updated' : 'added'} graph block + ${addedFacts} new observed fact(s) in content/projects/${id}.json`);
      }
    }
  } catch (e) {
    if (e instanceof Refused) {
      console.error(`  Refused: ${e.message}`);
      for (const d of e.detail) console.error(`    ${d}`);
    } else {
      console.error(`  Failed: ${(e as Error).message}`);
    }
  }
}
