import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { listen } from '../server.mjs';
import data from '../web/atlas.json' with { type: 'json' };
import {
  names,
  readOptions,
  search,
  belongs,
  facts,
  metrics,
  mapBucket,
  toCSV,
  listRows,
  capital,
  east,
} from '../web/model.js';
import { makeEndpoint } from '../web/api.js';
const i = names(data);
test('all geography codes are unique and present in the map', async () => {
  const graphic = await readFile(new URL('../web/slovensko.svg', import.meta.url), 'utf8');
  const ids = Array.from(graphic.matchAll(/<path id="(SK[A-Z0-9]+)"/g), (v) => v[1]);
  assert.equal(ids.length, 3014);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(i.all.length, 3017);
  assert.equal(i.locals.length, 2927);
  for (const id of ids) assert.ok(i.byId.has(id));
});
test('all 1350 annual aggregates match local units and age groups sum to 100 within rounding', () => {
  let n = 0;
  for (const g of i.all.filter((r) => r.kind !== 'local')) {
    const parts = i.locals.filter((x) => belongs(x.id, g.id));
    assert.ok(parts.length > 0, g.name);
    for (const [a, values] of g.values.entries()) {
      assert.equal(
        parts.reduce((s, r) => s + r.values[a][0], 0),
        values[0],
        g.name
      );
      n++;
    }
  }
  assert.equal(n, 1350);
  for (const r of i.all)
    for (const [pop, x, y, z, median] of r.values) {
      assert.ok(Number.isInteger(pop) && pop >= 0);
      if (pop === 0) assert.deepEqual([x, y, z, median], [null, null, null, null]);
      else {
        assert.ok(Math.abs(x + y + z - 10000) <= 1);
        assert.ok(median >= 0 && median <= 10000);
      }
    }
});
test('Bratislava and Košice are not counted twice', () => {
  assert.equal(i.locals.filter((r) => belongs(r.id, capital)).length, 17);
  assert.equal(i.locals.filter((r) => belongs(r.id, east)).length, 22);
  assert.equal(facts(i.byId.get(capital), 2015, 2025).count, 480902);
  assert.equal(facts(i.byId.get(east), 2015, 2025).count, 222286);
  assert.equal(facts(i.byId.get('SK0'), 2015, 2025).count, 5409407);
});
test('diacritics, exact match, duplicate names, district qualifier and six-digit lookup', () => {
  assert.equal(search(i, 'cifer')[0].name, 'Cífer');
  assert.equal(search(i, '500011')[0].name, 'Nitra');
  assert.equal(search(i, 'Kosice')[0].id, east);
  assert.equal(search(i, 'terchova')[0].id, 'SK031B518042');
  assert.ok(search(i, 'poproc').length >= 2);
  assert.equal(search(i, 'Poproc Rimavska sobota')[0].id, 'SK0329515337');
  assert.equal(search(i, '<svg onload>').length, 0);
});
test('relative change uses the initial year and a zero denominator stays missing', () => {
  const f = facts(i.byId.get('SK0233500011'), 2015, 2025);
  assert.equal(f.diff, -2369);
  assert.equal(f.change, (-2369 * 100) / 77670);
  assert.equal(f.median, 46.2);
  assert.equal(f.child, 13.58);
  const g = facts(i.byId.get('SK0412518638'), 2015, 2025);
  assert.equal(g.change, null);
  assert.equal(g.child, null);
});
test('map breaks and malformed URLs', () => {
  for (const [key, m] of Object.entries(metrics)) {
    assert.equal(mapBucket(key, null), -1);
    m.cuts.forEach((v, n) => {
      assert.equal(mapBucket(key, v - 0.001), n);
      assert.equal(mapBucket(key, v), n + 1);
    });
  }
  assert.deepEqual(
    readOptions(i, '?metric=__proto__&id=constructor&view=x&from=2014&to=2013&area=1'),
    readOptions(i, '')
  );
  assert.deepEqual(readOptions(i, '?compare=SK0,SK0,SK010,SK_CAP,SK042,SK041').compare, [
    'SK0',
    'SK010',
    'SK_CAP',
    'SK042',
  ]);
});
test('table filters and CSV use the same order', () => {
  const list = listRows(i, { area: capital, from: 2015, to: 2025, sort: 'name', direction: 1 });
  assert.equal(list.length, 17);
  const report = toCSV(i, list, 2015, 2025);
  assert.equal(report.split('\r\n').length, 19);
  assert.equal(report.codePointAt(0), 0xfeff);
  assert.ok(report.split('\r\n')[1].includes(list[0].a.name));
});
test('strict read-only endpoint and a multi-location download', async () => {
  const call = makeEndpoint(data),
    q = (s) => call(new Request('https://example.test/api/atlas?' + s));
  assert.equal((await q('q=cifer').json()).results[0].id, 'SK0217506877');
  assert.equal((await q('id=SK0,SK_CAP&from=2014&to=2017').json()).areas[1].population.length, 4);
  assert.equal((await q('id=SK0,SK_CAP&format=csv').text()).split('\r\n').length, 4);
  assert.equal(q('id=wrong').status, 404);
  for (const query of [
    'id=SK0&id=SK0',
    'id=SK0&format=xml',
    'q=x',
    'id=SK0&from=2010',
    'id=SK0&to=2025&from=2025',
    'id=SK0&x=y',
    'id=SK0,SK0',
    'id=SK0,SK010,SK_CAP,SK041,SK042',
  ]) {
    assert.equal(q(query).status, 400, query);
  }
});
test('standalone server exposes the map and its own read-only API', async () => {
  const s = await listen(0);
  try {
    const b = 'http://127.0.0.1:' + s.address().port;
    assert.equal((await fetch(b + '/')).status, 200);
    assert.equal((await fetch(b + '/tools/build.py')).status, 404);
    assert.equal((await fetch(b + '/api/atlas?id=SK0', { method: 'POST' })).status, 405);
    const a = await (await fetch(b + '/api/atlas?all=2025')).json();
    assert.deepEqual(a, data);
  } finally {
    s.closeAllConnections();
    s.close();
  }
});

test('class filters partition the same local units as the map, including unavailable data', () => {
  for (const [metric, scale] of Object.entries(metrics)) {
    const ids = new Set();
    for (let bin = -1; bin < scale.palette.length; bin++) {
      const opts = readOptions(i, '?view=list&metric=' + metric + '&bin=' + bin);
      assert.equal(opts.bin, bin);
      for (const { a, v } of listRows(i, opts)) {
        assert.equal(mapBucket(metric, v[metric]), bin);
        assert.equal(ids.has(a.id), false);
        ids.add(a.id);
      }
    }
    assert.equal(ids.size, i.locals.length);
  }
  for (const bad of ['7', 'null', '0.1', '', '-2', '00']) {
    assert.equal(readOptions(i, '?view=list&metric=child&bin=' + bad).bin, null);
  }
  assert.equal(readOptions(i, '?view=map&metric=count&bin=1').bin, null);
  assert.equal(readOptions(i, '?view=list&metric=unknown&bin=1').bin, null);
});
