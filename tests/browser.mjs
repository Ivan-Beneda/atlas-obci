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
    if (!remote) await p.route('**/*', (r) =>
      new URL(r.request().url()).origin === new URL(base).origin ? r.continue() : r.abort()
    );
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
test('keyboard navigation keeps focus on the active view and an available page control', () =>
  withPage(async ({ p, l, go }) => {
    const focused = (selector) => l(selector).evaluate((b) => b === document.activeElement);
    const press = async (selector) => {
      await l(selector).focus();
      await p.keyboard.press('Enter');
    };
    for (const [lang, width] of [['sk', 288], ['en', 1180]]) {
      await p.setViewportSize({ width, height: 800 });
      await go('?lang=' + lang);
      for (const view of ['compare', 'map', 'list']) {
        const tab = '#nav [data-do=' + view + ']';
        await press(tab);
        assert.equal(await focused(tab), true);
        assert.equal(await l(tab).getAttribute('aria-pressed'), 'true');
      }
      await p.keyboard.press('Tab');
      assert.equal(await p.evaluate(() => Boolean(document.activeElement.closest('#actions'))), true);
      await l('#area').selectOption('SK_CAP');
      await press('.pages [data-do=next]');
      assert.match(await l('#matches').innerText(), /13.*17/);
      assert.equal(await focused('.pages [data-do=prev]'), true);
      await p.keyboard.press('Enter');
      assert.match(await l('#matches').innerText(), /1.*12/);
      assert.equal(await focused('.pages [data-do=next]'), true);
      assert.ok(await p.evaluate(() => {
        const bounds = document.activeElement.getBoundingClientRect();
        return bounds.top >= 0 && bounds.bottom <= innerHeight;
      }));
      await l('#area').selectOption('SK0');
      await press('.pages [data-do=next]');
      assert.equal(await focused('.pages [data-do=next]'), true);
      await press('#actions [data-do=language]');
      assert.equal(await focused('#actions [data-do=language]'), true);
    }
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
          288, 320, 350, 380, 390, 420, 550, 560, 610, 768, 786, 810, 930, 966, 1010, 1180, 1450,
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

test('legend links preserve the exact class through CSV, reload, language and keyboard navigation', () =>
  withPage(async ({ p, l, go, action, csv }) => {
    for (const [lang, width] of [['sk', 1366], ['en', 320]]) {
      await p.setViewportSize({ width, height: 900 });
      await go('?lang=' + lang);
      assert.match(await l('.benchmark').innerText(), /Nitra/);
      assert.equal(await l('.benchmark strong').count(), 3);
      await l('[data-bin="6"]').press('Enter');
      assert.equal(await p.evaluate(() => document.activeElement?.dataset.do), 'unbin');
      assert.match(await l('#matches').innerText(), /545/);
      assert.equal((await csv()).trim().split('\n').length, 546);
      await p.reload();
      await l('#matches').waitFor();
      assert.match(await l('#matches').innerText(), /545/);
      await action('language');
      await l('#filter').fill('Nitra');
      await action('unbin');
      assert.equal(await l('#filter').inputValue(), 'Nitra');
      assert.equal(await p.evaluate(() => document.activeElement?.id), 'filter');
      await action('map');
      await l('.noData').click();
      assert.match(await l('#places tbody').innerText(), /Valaškovce/);
      assert.equal((await csv()).trim().split('\n').length, 2);
      await action('map');
      await l('#metric').selectOption('child');
      await l('#area').selectOption('SK_CAP');
      const n = await l('.gradient b').evaluateAll(nodes =>
        nodes.reduce((sum, node) => sum + Number(node.textContent), 0));
      assert.equal(n, 17);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
  }));
