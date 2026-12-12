import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { listen } from '../server.mjs';

const remote = process.env.QA_BASE?.replace(/\/$/, '');
async function withPage(run) {
  const server = remote ? null : await listen();
  const base = remote
    ? remote + '/play/atlas-obci/'
    : 'http://127.0.0.1:' + server.address().port + '/';
  const b = await chromium.launch({ channel: process.env.CHANNEL || undefined });
  try {
    const p = await b.newPage({ viewport: { width: 1180, height: 975 } }),
      errors = [];
    p.setDefaultTimeout(15500);
    p.on('pageerror', (e) => errors.push(e.message));
    const l = (x) => p.locator(x),
      go = async (q = '') => {
        await p.goto(base + q, { waitUntil: 'domcontentloaded' });
        await l('body[data-ready=true]').waitFor();
        await p.evaluate(() => document.fonts.ready);
      };
    const search = async (q) => {
      await l('#needle').fill(q);
      await l('#needle').press('Enter');
    };
    const action = (k) =>
      l('[data-do="' + k + '"]:visible')
        .first()
        .click();
    const csv = async () => {
      const [dl] = await Promise.all([p.waitForEvent('download'), action('csv')]);
      return (await readFile(await dl.path())).toString('utf8');
    };
    await run({ p, l, go, search, action, csv, base });
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
    server?.closeAllConnections();
    server?.close();
  }
}

test('map, pointer selection, zoom, keyboard search, period and missing base', () =>
  withPage(async ({ p, l, go, search, action, csv }) => {
    await go();
    assert.equal(await l('#profile h1').innerText(), 'Nitra');
    await p.waitForFunction(() => document.querySelector('.scale i')?.style.width);
    const map = await l('canvas').boundingBox();
    const before = await l('canvas').evaluate((c) => c.toDataURL().length);
    assert.ok(before > 60000);
    await l('canvas').click({ position: { x: map.width * 0.52, y: map.height * 0.52 } });
    assert.notEqual(await l('#profile h1').innerText(), 'Nitra');
    await action('zoomIn');
    await p.waitForFunction(() => !document.querySelector('[data-do="zoomOut"]').disabled);
    await action('fit');
    await l('#needle').fill('Terchova');
    await l('#needle').press('ArrowDown');
    await l('#needle').press('Enter');
    assert.equal(await l('#profile h1').innerText(), 'Terchová');
    await l('#metric').selectOption('senior');
    await l('#from').selectOption('2011');
    await l('#to').selectOption('2024');
    assert.ok((await csv()).includes('SK031B518042'));
    await search('Valaskovce');
    assert.ok((await l('#profile h1').innerText()).includes('Valaškovce'));
    assert.equal(await l('#profile .growth').innerText(), '—');
    await action('language');
    assert.equal(await l('html').getAttribute('lang'), 'en');
    await action('about');
    assert.ok(await l('#about').isVisible());
    await action('close');
  }));
test('four locations, shareable URLs, relative trends, removal and table export', () =>
  withPage(async ({ p, l, go, search, action, csv }) => {
    await go('?lang=en');
    await action('compare');
    assert.equal(await l('.tiles article').count(), 3);
    await search('Cifer');
    assert.equal(await l('.tiles article').count(), 4);
    await search('Poprad');
    assert.equal(await l('.tiles article').count(), 4);
    assert.ok((await l('#toast').innerText()).includes('Remove'));
    assert.equal((await csv()).trim().split('\n').length, 5);
    await action('remove');
    assert.equal(await l('.tiles article').count(), 3);
    await p.reload();
    await l('body[data-ready=true]').waitFor();
    assert.equal(await l('.tiles article').count(), 3);
    await action('list');
    await l('#area').selectOption('SK_CAP');
    await action('next');
    assert.equal(await l('#places tbody tr').count(), 5);
    assert.equal((await csv()).trim().split('\n').length, 18);
    await l('#filter').fill('petrzalka');
    assert.equal(await l('#places tbody .jump').count(), 1);
    await p.reload();
    await l('body[data-ready=true]').waitFor();
    assert.equal(await l('#places tbody .jump').count(), 1);
    assert.ok((await l('#places tbody .jump').innerText()).includes('Petržalka'));
    await l('#filter').fill('');
    await l('[data-sort=change]').click();
    assert.equal(await l('th[aria-sort=descending]').count(), 1);
    await l('#places tbody .jump').first().click();
    assert.ok(await l('#explore').isVisible());
  }));
test('responsive maps, comparisons and print in both languages', () =>
  withPage(async ({ p, l, go, action }) => {
    await go(
      '?id=SK0103529346&from=2011&to=2025&metric=count&compare=SK0103529346,SK0,SK_CAP,SK0422_0425'
    );
    for (const lang of ['sk', 'en']) {
      if (lang === 'en') await action('language');
      for (const view of ['map', 'compare', 'list']) {
        await action(view);
        for (const width of [
          320, 350, 380, 390, 420, 550, 560, 610, 768, 786, 810, 930, 966, 1010, 1180, 1450,
        ]) {
          await p.setViewportSize({ width, height: 900 });
          const result = await p.evaluate(async () => {
            await new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
            );
            const buttons = [
              ...document.querySelectorAll('header button, .profileLinks button'),
            ].filter((o) => o.offsetWidth);
            return [
              document.documentElement.scrollWidth > innerWidth + 1,
              buttons.filter((o) => o.scrollWidth > o.clientWidth + 1).map((o) => o.dataset.do),
            ];
          });
          assert.deepEqual(
            result,
            [false, []],
            lang + ' ' + view + ' ' + width + ' ' + JSON.stringify(result)
          );
        }
        await p.emulateMedia({ media: 'print' });
        await p.waitForTimeout(100);
        const report = await p.pdf({
          format: 'A4',
          printBackground: true,
          preferCSSPageSize: true,
        });
        assert.equal(report.subarray(0, 4).toString(), '%PDF');
        assert.ok(report.length > 12000);
        await p.emulateMedia({ media: 'screen' });
      }
    }
  }));
test('missing map still permits search and a CSV download', () =>
  withPage(async ({ p, l, go, search, csv }) => {
    await p.route('**/slovensko.svg', (r) => r.abort());
    await go();
    await search('terchova');
    assert.equal(await l('#profile h1').innerText(), 'Terchová');
    assert.ok((await csv()).includes('SK031B518042'));
  }));
