/* The read-only desk answers on 127.0.0.1, serves the site and the check, and serves nothing outside its folders. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { app, listen } from '../src/server.ts';

test('the desk serves the site, the check and pictures, and refuses the rest', async () => {
  const s = app();
  const port = await listen(s, 8120);
  try {
    assert.equal((s.address() as AddressInfo).address, '127.0.0.1');
    const get = (p: string, init?: RequestInit) => fetch(`http://127.0.0.1:${port}${p}`, init);
    const desk = await get('/'); assert.equal(desk.status, 200); assert.match(await desk.text(), /Vamos desk/);
    const site = await (await get('/site')).text();
    assert.match(site, /data-tier="LEAD"/); assert.match(site, /id="beuk"/);
    assert.doesNotMatch(await (await get('/site?marks=0')).text(), /data-tier=/);
    const api = await (await get('/api/content')).json() as { problems: string[]; items: { lvl: string }[] };
    assert.deepEqual(api.problems, []); assert.ok(api.items.some(x => x.lvl === 'hold'));
    assert.equal((await get('/img/logo-beuk.png')).headers.get('content-type'), 'image/png');
    assert.equal((await get('/themes/beuk.css')).status, 200);
    for (const p of ['/img/../package.json', '/img/%2e%2e/package.json', '/public/../content/site.json', '/content/site.json', '/themes/../../package.json']) assert.equal((await get(p)).status, 404, p);
    assert.equal((await get('/site', { method: 'POST' })).status, 405);
  } finally { s.close(); }
});
