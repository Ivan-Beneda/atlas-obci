import {
  metrics,
  names,
  readOptions,
  facts,
  search,
  toCSV,
  listRows,
  belongs,
  capital,
  east,
  mapBucket,
} from './model.js';
import { escape as esc, control as btn, icon, select, trend, escapeArea } from './ui.js';
import { MapView } from './map.js';
const $ = (s) => document.querySelector(s),
  id = (k) => document.getElementById(k);
const embedded = window.parent !== window;
let index,
  state,
  geo,
  info,
  language,
  fmt,
  sort = 'count',
  direction = -1,
  page = 0,
  query = '',
  toastTimer,
  found = [],
  marker = -1,
  previousHeight = 0;
const perPage = 12;
const colors = ['#1556a3', '#cf5729', '#128273', '#7659a4'];
const main = id('app'),
  input = id('needle'),
  results = id('found');
const t = (a, b) => (state.en ? b : a);
const put = (key, s) => {
  id(key).innerHTML = s;
};
const num = (n, dec = 0) =>
  n == null || !Number.isFinite(n) ? '—' : fmt[dec].format(Math.abs(n) < 0.5 / 10 ** dec ? 0 : n);
const delta = (n, d = 0) => (n == null ? '—' : (n > 0 ? '+' : '') + num(n, d));
const share = (n) => (n == null ? '—' : num(n, 1) + ' %');
const signed = (n) => (n == null ? '—' : delta(n, 1) + ' %');
const get = (k) => index.byId.get(k);
const label = (k) =>
  ({
    change: t('Zmena počtu obyvateľov', 'Population change'),
    count: t('Počet obyvateľov', 'Population'),
    child: t('Deti do 15 rokov', 'Under 15'),
    senior: t('Obyvatelia od 65 rokov', 'Aged 65 and over'),
    median: t('Medián veku', 'Median age'),
  })[k];
const kind = (k) =>
  ({
    local: t('Obec alebo mestská časť', 'Municipality or borough'),
    region: t('Kraj', 'Region'),
    district: t('Okres', 'District'),
    country: t('Slovensko', 'Slovakia'),
    city: t('Celé mesto', 'Whole city'),
  })[k];
const description = (a) => {
  let list = [];
  if (a.parent && a.parent !== 'SK0') list.push(get(a.parent).name);
  if (a.kind === 'local') list.push(get(a.id.slice(0, 5)).name);
  if (!list.length || a.kind === 'city') list.unshift(kind(a.kind));
  return list.join(' · ');
};
const navText = (k) =>
  ({ map: t('Mapa', 'Map'), compare: t('Porovnanie', 'Compare'), list: t('Tabuľka', 'Table') })[k];
const pretty = (n, m = state.metric) =>
  n == null
    ? '—'
    : m === 'change'
      ? signed(n)
      : m === 'count'
        ? num(n)
        : m === 'median'
          ? num(n, 1) + ' ' + t('r.', 'yr')
          : share(n);
const years = () => index.years.filter((y) => state.from <= y && y <= state.to);
const growth = (v) =>
  '<span class="growth ' + (v > 0 ? 'plus' : v < 0 ? 'minus' : '') + '">' + signed(v) + '</span>';
const profileRows = (ids) => ids.map((k) => ({ a: get(k), v: info.get(k) }));
const link = (k, name = '') =>
  '<button type="button" class="jump" data-go="' +
  esc(k) +
  '">' +
  (name ? esc(name) : escapeArea(get(k))) +
  '</button>';
const actions = () =>
  btn('csv', 'CSV', 'download', 'flat') + btn('print', t('Tlačiť', 'Print'), 'print', 'flat');
function report() {
  if (!embedded) return;
  const h = Math.ceil(main.getBoundingClientRect().height);
  if (h !== previousHeight) {
    previousHeight = h;
    parent.postMessage({ kind: 'lab-height', value: h }, location.origin);
  }
}
function announce(msg) {
  const toast = id('toast');
  toast.textContent = msg;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), 3400);
}
function address() {
  const u = new URL(location.pathname, location.origin);
  const s = u.searchParams;
  for (const k of ['id', 'from', 'to', 'metric', 'view', 'area']) s.set(k, state[k]);
  if (state.compare.length) s.set('compare', state.compare.join(','));
  s.set('lang', state.en ? 'en' : 'sk');
  if (state.view === 'list') {
    if (query) s.set('filter', query);
    if (state.bin != null) s.set('bin', state.bin);
    s.set('sort', sort);
    s.set('dir', direction);
    s.set('page', page + 1);
  }
  return u.href;
}
async function copy() {
  const url = address();
  try {
    await navigator.clipboard.writeText(url);
    announce(t('Odkaz je skopírovaný.', 'Link copied.'));
  } catch {
    const a = id('about');
    a.innerHTML =
      '<h2 id="aboutTitle">' +
      t('Odkaz na výber', 'Link to this selection') +
      '</h2><input readonly type="text" aria-label="URL">' +
      btn('close', t('Zavrieť', 'Close'), 'x', 'primary');
    a.querySelector('input').value = url;
    a.showModal();
    a.querySelector('input').select();
  }
}
function top() {
  const lang = state.en ? 'en' : 'sk';
  if (language !== lang) {
    language = lang;
    document.documentElement.lang = lang;
    fmt = [0, 1, 2].map(
      (n) =>
        new Intl.NumberFormat(state.en ? 'en-GB' : 'sk-SK', {
          minimumFractionDigits: n,
          maximumFractionDigits: n,
          useGrouping: 'always',
        })
    );
    document.title = 'Atlas obcí · ' + t('Slovensko', 'Slovakia');
    $('.brand small').textContent = t('Slovensko', 'Slovakia');
    put(
      'actions',
      btn('about', t('O dátach', 'Data'), 'info', 'flat optional') +
        btn('print', t('Tlačiť', 'Print'), 'print', 'icon') +
        btn('copy', t('Kopírovať odkaz', 'Copy link'), 'share', 'icon') +
        btn('language', t('EN', 'SK'), '', 'lang')
    );
    put('glass', icon('search'));
    put('lookupGo', icon('arrow'));
    id('lookupGo').setAttribute('aria-label', t('Vyhľadať', 'Search'));
    input.setAttribute('aria-label', t('Hľadať územie alebo kód', 'Search areas and codes'));
    $('.zoom').innerHTML =
      btn('zoomIn', t('Priblížiť', 'Zoom in'), 'zoomIn', 'icon') +
      btn('zoomOut', t('Oddialiť', 'Zoom out'), 'zoomOut', 'icon') +
      btn('fit', t('Celé Slovensko', 'Show Slovakia'), 'focus', 'icon');
    $('footer').innerHTML =
      '<div><b>' +
      t('Nezávislý projekt', 'Independent project') +
      '</b><span> · ' +
      t('Údaje k 31. 12.', 'Year-end figures') +
      ' ' +
      state.to +
      '</span></div><div>' +
      t('Dáta', 'Data') +
      ' <a href="https://statdata.statistics.sk/public/ui/dc/" target="_blank" rel="noreferrer">ŠÚ SR</a> · ' +
      t('hranice', 'boundaries') +
      ' <a href="https://www.skgeodesy.sk/geoportal/zbgis/na-stiahnutie/" target="_blank" rel="noreferrer">GKÚ Bratislava</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></div>';
  }
  $('footer div:first-child span').textContent =
    ' · ' + t('Údaje k 31. 12.', 'Year-end figures') + ' ' + state.to;
  put(
    'nav',
    ['map', 'compare', 'list']
      .map((k) => btn(k, navText(k), k, 'navItem', 'aria-pressed="' + (k === state.view) + '"'))
      .join('')
  );
  $('nav').setAttribute('aria-label', t('Zobrazenie údajov', 'Data view'));
  input.placeholder =
    state.view === 'compare'
      ? t('Pridať územie', 'Add an area')
      : t('Obec, okres alebo kód', 'Town, district or code');
  const opts = [
    ['SK0', t('Slovensko', 'Slovakia')],
    ...[capital, east].map((k) => [k, get(k).name]),
    ...index.regions.map((r) => [r.id, r.name]),
    ...index.districts.map((r) => [r.id, r.name]),
  ];
  if (state.view === 'compare') {
    put(
      'scope',
      '<strong>' + state.compare.length + ' / 4</strong> ' + t('vybrané územia', 'areas selected')
    );
  } else {
    put('scope', select('area', t('Obmedziť výber', 'Limit area'), opts, state.area));
  }
  put(
    'date',
    '<span>' +
      t('Obdobie', 'Period') +
      '</span>' +
      select(
        'from',
        t('Od roku', 'From year'),
        index.years.filter((y) => y < state.to).map((y) => [y, y]),
        state.from
      ) +
      '<span aria-hidden="true">–</span>' +
      select(
        'to',
        t('Do roku', 'To year'),
        index.years.filter((y) => y > state.from).map((y) => [y, y]),
        state.to
      )
  );
  put('printTitle', 'Atlas obcí · ' + navText(state.view) + ' · ' + state.from + ' – ' + state.to);
}
function profile() {
  const a = get(state.id),
    v = info.get(a.id);
  const ranges = [
    ['0–14', v.child],
    ['15–64', v.working],
    ['65+', v.senior],
  ];
  const age =
    v.child !== null
      ? '<div class="stack" aria-hidden="true">' +
        ranges.map(([k, n], i) => '<i class="c' + i + '" style="width:' + n + '%"></i>').join('') +
        '</div><div class="ranges">' +
        ranges
          .map(
            ([s, n], j) =>
              '<div><i class="dot c' + j + '"></i>' + s + '<b>' + share(n) + '</b></div>'
          )
          .join('') +
        '</div>'
      : '<p>' + t('Pre toto územie vekový profil chýba.', 'No age profile for this area.') + '</p>';
  const head =
    '<div class="eyebrow">' +
    esc(description(a)) +
    '</div><div class="place"><h1 tabindex="-1">' +
    escapeArea(a) +
    '</h1>' +
    btn('focus', t('Ukázať na mape', 'Focus map'), 'focus', 'icon', 'id="locate"') +
    '</div>';
  const val =
    '<div class="stat"><strong>' +
    num(v.count) +
    '</strong>' +
    growth(v.change) +
    '</div><p class="meta">' +
    t('Obyvateľov v roku ', 'Residents in ') +
    state.to +
    ' · ' +
    delta(v.diff) +
    ' ' +
    t('od roku ', 'since ') +
    state.from +
    '</p>';
  const chart =
    '<div class="chartBox" id="localChart" tabindex="0" role="group" aria-label="' +
    esc(label('count')) +
    '">' +
    trend([{ a, color: '#185aa8' }], years(), num) +
    '<output hidden></output></div>';
  const group =
    '<div class="age"><div class="row"><h2>' +
    t('Vekové skupiny', 'Age groups') +
    '</h2><span>' +
    state.to +
    '</span></div>' +
    age +
    '<div class="row median"><span>' +
    label('median') +
    '</span><b>' +
    pretty(v.median, 'median') +
    '</b></div></div>';
  put(
    'profile',
    head +
      val +
      chart +
      group +
      contextRows(a) +
      '<div class="profileLinks">' +
      btn('compare', t('Porovnať', 'Compare'), 'compare', 'primary') +
      btn('csv', 'CSV', 'download', 'flat') +
      '</div>'
  );
  chartEvents(id('localChart'), [a.id]);
}
function chartEvents(box, ids) {
  if (!box) return;
  const output = box.querySelector('output'),
    svg = box.querySelector('svg');
  if (!svg) return;
  let focus = years().length - 1;
  const show = (i) => {
    const list = years();
    focus = Math.max(0, Math.min(list.length - 1, i));
    const y = list[focus];
    output.innerHTML =
      '<strong>' +
      y +
      '</strong>' +
      ids
        .map(
          (k) =>
            '<div>' + esc(get(k).name) + ' <b>' + num(get(k).values[y - 2011][0]) + '</b></div>'
        )
        .join('');
    output.hidden = false;
    output.style.left =
      Math.max(
        0,
        Math.min(
          box.clientWidth - output.offsetWidth,
          ((box.clientWidth - output.offsetWidth) * focus) / (list.length - 1)
        )
      ) + 'px';
  };
  box.onpointermove = (e) => {
    const b = svg.getBoundingClientRect(),
      width = +svg.dataset.width;
    const f =
      (((e.clientX - b.left) * width) / b.width - +svg.dataset.left) /
      (width - svg.dataset.left - svg.dataset.right);
    show(Math.round(f * (years().length - 1)));
  };
  box.onfocus = () => show(focus);
  box.onblur = box.onpointerleave = () => (output.hidden = true);
  box.onkeydown = (e) => {
    if (e.key === 'Escape') output.hidden = true;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      show(focus + (e.key === 'ArrowRight' ? 1 : -1));
    }
  };
}
// Every interval uses the same unrounded values as the map and table.
function bucketLabel(metric, bin) {
  if (bin === -1) return t('Bez údaja', 'Unavailable');
  const { cuts, unit } = metrics[metric];
  const mark = (v) => metric === 'change' ? delta(v) : num(v);
  const suffix = metric === 'median' ? t(' r.', ' yr') : unit ? ' ' + unit : '';
  if (bin === 0) return '< ' + mark(cuts[0]) + suffix;
  if (bin === cuts.length) return '≥ ' + mark(cuts.at(-1)) + suffix;
  return mark(cuts[bin - 1]) + t(' až < ', ' to < ') + mark(cuts[bin]) + suffix;
}

function populationKey(metric, values) {
  const { palette, cuts } = metrics[metric];
  const counts = palette.map(() => 0);
  let missing = 0;
  for (const [, v] of values) {
    const bin = mapBucket(metric, v[metric]);
    if (bin < 0) missing++;
    else counts[bin]++;
  }
  const max = Math.max(...counts, 1);
  const button = (n, bin, content, attr = '') => {
    const total = bin < 0 ? bucketLabel(metric, bin) + ' · ' + num(n) :
      num(n) + ' · ' + t('Počet území', 'Number of areas') + ' · ' + bucketLabel(metric, bin);
    const name = total + ' · ' + t('Otvoriť tabuľku', 'Open table');
    return '<button type="button" data-do="bin" data-bin="' + bin + '" aria-label="' +
      esc(name) + '" title="' + esc(name) + '"' + (n ? '' : ' disabled') + attr +
      '>' + content + '</button>';
  };
  const scale = counts.map((n, i) => button(n, i,
    '<b>' + num(n) + '</b><i style="height:' + (n * 28 / max).toFixed(1) + 'px"></i>' +
    '<em></em>',
    ' style="--key:' + palette[i] + '"' + (i < cuts.length ? ' data-cut="' +
      (metric === 'change' ? delta(cuts[i]) : num(cuts[i])) + '"' : ''))).join('');
  const unknown = missing ? button(missing, -1,
    '<i></i>' + bucketLabel(metric, -1) + ' · ' + num(missing), ' class="noData"') : '';
  return { scale, unknown };
}

function contextRows(a) {
  const refs = [a.parent, a.parent && a.parent !== 'SK0' ? 'SK0' : null].filter(Boolean);
  if (!refs.length) return '';
  const metric = state.metric;
  return '<div class="benchmark"><h2>' + label(metric) + ' · ' +
    (metric === 'change' ? state.from + '–' : '') + state.to + '</h2>' +
    [a.id, ...refs].map((k, i) => {
      const area = get(k);
      const name = k === 'SK0' ? kind('country') : area.name;
      const value = info.get(k)[metric];
      return '<div>' + (i ? link(k, name) : '<span>' + esc(name) + '</span>') +
        '<strong>' + pretty(value, metric) + '</strong></div>';
    }).join('') + '</div>';
}

function mapView() {
  if (!geo)
    put(
      'noMap',
      t(
        'Mapa sa nenačítala. Údaje sú dostupné cez vyhľadávanie a tabuľku.',
        'Map unavailable. Use the table or search instead.'
      )
    );
  const metric = state.metric,
    m = metrics[metric];
  const unit = metric === 'median' ? t('rokov', 'years') : m.unit;
  const values = [...info.entries()].filter(
    ([k, v]) => get(k).kind === 'local' && belongs(k, state.area)
  );
  const total = values.length;
  const epoch = metric === 'change' ? state.from + ' – ' + state.to : state.to;
  const start = state.area === 'SK0' ? t('Slovensko', 'Slovakia') : get(state.area).name;
  put(
    'mapHeading',
    '<div class="overline">' +
      esc(start) +
      '<span> / </span>' +
      num(total) +
      ' ' +
      t('území', 'areas') +
      '</div><div class="metric">' +
      select(
        'metric',
        t('Ukazovateľ', 'Metric'),
        Object.keys(metrics).map((k) => [k, label(k)]),
        metric
      ) +
      '<span>' +
      epoch +
      '</span></div>'
  );
  const { scale, unknown } = populationKey(metric, values);
  const words = {
    change: [t('Úbytok', 'Decline'), t('Prírastok', 'Growth')],
    count: [t('Menej', 'Fewer'), t('Viac', 'More')],
    child: [t('Nižší podiel', 'Smaller share'), t('Vyšší podiel', 'Higher share')],
    senior: [t('Nižší podiel', 'Smaller share'), t('Vyšší podiel', 'Higher share')],
    median: [t('Mladší', 'Younger'), t('Starší', 'Older')],
  }[metric];
  put(
    'legend',
    '<div class="legendCap"><span>' + words[0] + '</span><strong>' +
      t('Počet území', 'Number of areas') + '</strong><span>' + words[1] +
      '</span></div><div class="gradient" role="group" aria-label="' +
      esc(label(metric)) + '">' + scale + '</div>' +
      '<div class="limits">' + (unit || t('počet obyvateľov', 'residents')) + '</div>' +
      '<div class="mapFoot"><span>' +
      t('Výberom stĺpca otvoríš obce v tabuľke.', 'Select a column to list its areas.') +
      '</span>' + unknown + '</div>'
  );
  $('canvas').setAttribute(
    'aria-label',
    label(metric) +
      ' · ' +
      epoch +
      '. ' +
      t('Obec vyhľadáš aj v poli nad mapou.', 'Choose an area using search above the map.')
  );
  geo?.change(state, info, pretty);
  profile();
}

function compareView() {
  const ids = state.compare,
    rows = profileRows(ids);
  const cards = rows
    .map(
      ({ a, v }, j) =>
        '<article style="--series:' +
        colors[j] +
        '"><div class="tileName">' +
        link(a.id) +
        btn('remove', t('Odobrať ', 'Remove ') + a.name, 'x', 'icon', 'data-id="' + a.id + '"') +
        '</div>' +
        '<small>' +
        esc(description(a)) +
        '</small><div class="tileNum">' +
        num(v.count) +
        '</div><div>' +
        growth(v.change) +
        ' <span class="tiny">' +
        delta(v.diff) +
        ' ' +
        t('ľudí', 'people') +
        '</span></div></article>'
    )
    .join('');
  const widths = Math.max(500, id('comparison').clientWidth - 80);
  const plot = trend(
    rows.map(({ a }, n) => ({ a, color: colors[n] })),
    years(),
    num,
    { width: widths, height: 226, relative: true, multi: true }
  );
  const matrix = ['start', 'count', 'diff', 'change', 'child', 'working', 'senior', 'median']
    .map((m) => {
      const text =
        {
          start: label('count') + ' · ' + state.from,
          count: label('count') + ' · ' + state.to,
          diff: t('Rozdiel', 'Difference'),
          change: t('Zmena v %', 'Change in %'),
          working: t('Vek 15 – 64 rokov', 'Aged 15 – 64'),
        }[m] || label(m);
      return (
        '<tr><th scope="row">' +
        text +
        '</th>' +
        rows
          .map(
            ({ v }) =>
              '<td>' +
              (m === 'start' ? num(v.start) : m === 'diff' ? delta(v.diff) : pretty(v[m], m)) +
              '</td>'
          )
          .join('') +
        '</tr>'
      );
    })
    .join('');
  const caption = t('Porovnanie území', 'Area comparison');
  const unavailable = rows.some(({ v }) => !v.start)
    ? '<p class="meta">' +
      t(
        'Krivka chýba, ak je počiatočný počet obyvateľov nula.',
        'Areas with zero initial population have no trend line.'
      ) +
      '</p>'
    : '';
  put(
    'comparison',
    '<div class="resultTop"><h1>' +
      caption +
      '</h1><div>' +
      actions() +
      '</div></div><div class="tiles">' +
      cards +
      (ids.length < 4 ? btn('add', t('Pridať územie', 'Add area'), 'plus', 'add') : '') +
      '</div>' +
      (ids.length
        ? '<h3>' +
          t('Vývoj oproti roku ', 'Relative to ') +
          state.from +
          ' (%)</h3><div id="compareChart" class="chartBox" tabindex="0" aria-label="' +
          caption +
          '">' +
          plot +
          '<output hidden></output></div>' +
          unavailable +
          '<div class="scroll"><table class="matrix"><thead><tr><th scope="col">' +
          t('Ukazovateľ', 'Indicator') +
          '</th>' +
          rows
            .map(
              ({ a }, j) =>
                '<th scope="col"><i class="dot" style="background:' +
                colors[j] +
                '"></i>' +
                escapeArea(a) +
                '</th>'
            )
            .join('') +
          '</tr></thead><tbody>' +
          matrix +
          '</tbody></table></div>'
        : '<p>' +
          t(
            'Vyhľadaj územie alebo vyber jednu z možností.',
            'Use the search field or choose an example.'
          ) +
          '</p>') +
      '<div class="examples"><b>' +
      t('Pridať', 'Add') +
      '</b>' +
      ['SK0', 'SK_CAP', 'SK0422_0425', 'SK031B518042', 'SK0217506877', 'SK0416523381']
        .filter((k) => !ids.includes(k))
        .slice(0, 4)
        .map((k) => btn('example', get(k).name, '', 'plain', 'data-id="' + k + '"'))
        .join('') +
      '</div>'
  );
  $('.examples').hidden = ids.length >= 4;
  chartEvents(id('compareChart'), ids);
}
function sorted() {
  return listRows(index, { ...state, sort, direction, query });
}
function directoryView(onlyRows = false) {
  if (!onlyRows) {
    const title = t('Obce a mestské časti', 'Municipalities and boroughs');
    put(
      'directory',
      '<div class="resultTop"><h1>' +
        title +
        '</h1><div>' +
        actions() +
        '</div></div>' +
        (state.bin == null ? '' :
          '<div class="restriction"><strong>' + label(state.metric) + ' · ' +
          esc(bucketLabel(state.metric, state.bin)) + '</strong>' +
          btn('unbin', t('Zrušiť interval', 'Clear interval'), 'x', 'flat') + '</div>') +
        '<div class="filterList"><input aria-label="' +
        t('Filtrovať riadky', 'Filter rows') +
        '" type="search" id="filter" maxlength="94" placeholder="' +
        t('Filtrovať tabuľku', 'Filter the table') +
        '" value="' +
        esc(query) +
        '"><span id="matches" role="status"></span></div><div id="tableScroll" class="scroll" tabindex="0" role="region" aria-label="' +
        title +
        '"><table id="places"></table></div><div class="pages"></div>'
    );
    id('filter').oninput = (e) => {
      query = e.target.value;
      page = 0;
      directoryView(true);
    };
  }
  const items = sorted(),
    n = items.length;
  const last = Math.max(0, Math.ceil(n / perPage) - 1);
  page = Math.min(page, last);
  const text = [
    ['name', t('Obec', 'Area')],
    ['count', state.to],
    ['diff', t('Rozdiel', 'Difference')],
    ['change', t('Zmena', 'Change')],
    ['child', '0–14'],
    ['senior', '65+'],
    ['median', label('median')],
  ];
  // Keep the selected quantity next to the sticky name on narrow screens.
  if (state.bin != null) {
    const chosen = text.findIndex(([key]) => key === state.metric);
    if (chosen > 1) text.splice(1, 0, ...text.splice(chosen, 1));
  }
  const head = text
    .map(
      ([m, l]) =>
        '<th scope="col" aria-sort="' +
        (m !== sort ? 'none' : direction === 1 ? 'ascending' : 'descending') +
        '">' +
        btn(
          'sort',
          String(l),
          m === sort ? (direction === 1 ? 'ascending' : 'descending') : '',
          'plain',
          'data-sort="' + m + '"'
        ) +
        '</th>'
    )
    .join('');
  const part = items.slice(page * perPage, (page + 1) * perPage);
  put(
    'places',
    '<thead><tr>' +
      head +
      '</tr></thead><tbody>' +
      part
        .map(
          ({ a, v }) =>
            '<tr><th scope="row">' +
            link(a.id) +
            '<small>' +
            esc(get(a.parent).name) +
            '</small></th>' +
            text.slice(1).map(([m]) => {
              const display = m === 'change' ? growth(v.change)
                : m === 'diff' ? delta(v.diff)
                : m === 'median' ? num(v.median, 1)
                : pretty(v[m], m);
              return '<td>' + display + '</td>';
            }).join('') +
            '</tr>'
        )
        .join('') +
      (n ? '' : '<tr><td colspan="7">' + t('Bez výsledkov.', 'No results.') + '</td></tr>') +
      '</tbody>'
  );
  put(
    'matches',
    n
      ? num(page * perPage + 1) +
          ' – ' +
          num(page * perPage + part.length) +
          ' ' +
          t('z ', 'of ') +
          num(n)
      : '0'
  );
  $('.pages').innerHTML =
    btn('prev', t('Predošlé', 'Previous'), 'prev', 'flat', page === 0 ? 'disabled' : '') +
    '<span>' +
    (page + 1) +
    ' / ' +
    (last + 1) +
    '</span>' +
    btn('next', t('Ďalšie', 'Next'), 'next', 'flat', page === last ? 'disabled' : '');
  $('#directory [data-do=csv]').disabled = !n;
  id('printTitle').textContent =
    'Atlas obcí · ' +
    (state.area === 'SK0' ? t('Slovensko', 'Slovakia') : get(state.area).name) +
    ' · ' +
    state.from +
    ' – ' +
    state.to +
    ' · ' +
    t('Riadky ', 'Rows ') +
    id('matches').textContent;
  if (!embedded) history.replaceState(null, '', address());
}
function render() {
  info = new Map(index.all.map((a) => [a.id, facts(a, state.from, state.to)]));
  id('explore').hidden = state.view !== 'map';
  id('comparison').hidden = state.view !== 'compare';
  id('directory').hidden = state.view !== 'list';
  top();
  hideSearch();
  if (state.view === 'map') mapView();
  else if (state.view === 'compare') compareView();
  else directoryView();
  if (!embedded && state.view !== 'list') history.replaceState(null, '', address());
  put(
    'printNote',
    t(
      'Obyvatelia k 31. decembru. Percentuálna zmena vychádza z počtu v prvom roku. Vekové podiely sú zaokrúhlené. Hranice sú orientačné a pre všetky roky rovnaké.',
      'Population on 31 December. Changes use the first year as the baseline. Age shares are rounded. Boundaries are indicative and fixed across years.'
    ) +
      '<br>ŠÚ SR · om7101rr, om7052rr · ZBGIS · 12. 12. 2026 · <a href="' +
      esc(address()) +
      '">' +
      t('Otvoriť výber v Atlase obcí', 'Open this selection in Atlas obcí') +
      '</a>'
  );
  report();
}
function compareAdd(k) {
  if (state.compare.includes(k)) announce(t('Územie už je vo výbere.', 'Area already included.'));
  else if (state.compare.length < 4) state.compare.push(k);
  else announce(t('Najprv odober jedno zo štyroch území.', 'Remove one of the four areas first.'));
  render();
}
function showView(v) {
  if (v === 'compare') {
    const context = get(state.id).parent;
    if (!state.compare.length)
      state.compare = [...new Set([state.id, context, 'SK0'].filter(Boolean))];
    else if (state.view === 'map' && !state.compare.includes(state.id)) {
      state.compare = [state.id, ...state.compare].slice(0, 4);
    }
  }
  if (v !== 'list' && state.bin != null) {
    state.bin = null;
    page = 0;
  }
  state.view = v;
  render();
  if (v === 'map' && state.id === state.area) geo?.focus(state.area, true);
}
function choose(k, zoom = true) {
  if (!get(k)) return;
  state.id = k;
  if (!belongs(k, state.area)) state.area = 'SK0';
  showView('map');
  if (zoom) geo?.focus(k, false);
}
function hideSearch() {
  found = [];
  marker = -1;
  results.hidden = true;
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
}
function choices() {
  const q = input.value.trim();
  found = q
    ? search(index, q, 14)
    : ['SK0233500011', 'SK031B518042', capital, east, 'SK0217506877', 'SK0'].map(get);
  marker = -1;
  results.innerHTML = found.length
    ? found
        .map(
          (a, j) =>
            '<button role="option" aria-selected="false" tabindex="-1" id="res' +
            j +
            '" type="button" data-choice="' +
            a.id +
            '">' +
            icon('region') +
            '<span><b>' +
            escapeArea(a) +
            '</b><small>' +
            esc(description(a)) +
            '</small></span><i>' +
            esc(a.kind === 'local' ? a.id.slice(-6) : kind(a.kind)) +
            '</i></button>'
        )
        .join('')
    : '<p>' + t('Takéto územie sa nenašlo.', 'No matching area.') + '</p>';
  results.hidden = false;
  results.scrollTop = 0;
  input.setAttribute('aria-expanded', 'true');
}
function activate(k) {
  if (!k) return;
  input.value = '';
  hideSearch();
  input.blur();
  if (state.view === 'compare') compareAdd(k);
  else choose(k);
}
function searchControls() {
  input.onfocus = choices;
  input.onclick = choices;
  input.oninput = choices;
  id('lookup').onsubmit = (e) => {
    e.preventDefault();
    if (!found.length) choices();
    activate(found[Math.max(0, marker)]?.id);
  };
  input.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      hideSearch();
      return;
    }
    if (e.key === 'Tab') {
      hideSearch();
      return;
    }
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    if (results.hidden) choices();
    if (!found.length) return;
    marker =
      marker < 0
        ? e.key === 'ArrowDown'
          ? 0
          : found.length - 1
        : (marker + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length;
    for (const [j, child] of Array.from(results.children).entries())
      child.setAttribute('aria-selected', String(marker === j));
    input.setAttribute('aria-activedescendant', 'res' + marker);
    const a = id('res' + marker);
    if (a.offsetTop + a.offsetHeight > results.scrollTop + results.clientHeight)
      results.scrollTop = a.offsetTop + a.offsetHeight - results.clientHeight;
    else if (a.offsetTop < results.scrollTop) results.scrollTop = a.offsetTop;
  };
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#lookup')) hideSearch();
  });
}
function download() {
  const current =
    state.view === 'list'
      ? sorted()
      : profileRows(state.view === 'map' ? [state.id] : state.compare);
  if (!current.length) {
    announce(t('Najprv vyber územie.', 'Choose an area first.'));
    return;
  }
  const data = toCSV(index, current, state.from, state.to);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' }));
  a.download =
    'atlas-' +
    (current.length === 1 ? current[0].a.id : 'obci') +
    '-' +
    state.from +
    '-' +
    state.to +
    '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 8000);
}

function about() {
  const page = id('about');
  const link = (url, title) =>
    '<a target="_blank" rel="noreferrer" href="' + url + '">' + title + ' ↗</a>';
  const cube = (k) => 'https://statdata.statistics.sk/public/api/dc/opendata/cube/dataset/' + k;
  const items = [
    [
      t('Čo je na mape', 'What the map shows'),
      t(
        'Mapa zobrazuje 2 927 miestnych jednotiek vrátane mestských častí a vojenských obvodov. Bratislavu a Košice nájdeš aj ako celé mestá. V tabuľke sú po častiach, aby sa obyvateľstvo nezarátalo dvakrát.',
        'The 2,927 local units include boroughs and military districts. You can also search for Bratislava and Košice as whole cities. The table counts only their constituent boroughs to avoid duplication.'
      ),
    ],
    [
      t('Počet a vek obyvateľov', 'Population and age'),
      t(
        'Stav k 31. decembru, všetky pohlavia spolu. Počet obyvateľov pochádza z ukazovateľa U_OM_0057. Vekové podiely skupín 0–14, 15–64 a 65+ sa po zaokrúhlení nemusia sčítať na 100 %. Medián delí obyvateľstvo podľa veku na dve polovice.',
        'Year-end resident population, all sexes, indicator U_OM_0057. The age brackets 0–14, 15–64 and 65+ use rounded percentages that may not add up to 100%. The median splits the population into two equal halves by age.'
      ),
    ],
    [
      t('Výpočet zmeny', 'Change calculation'),
      t(
        'Rozdiel medzi koncovým a počiatočným počtom delím počiatočným počtom a násobím 100. Pomlčka znamená chýbajúci údaj alebo nulový menovateľ. Farba sa určuje pred zaokrúhlením. Každé pásmo zahŕňa svoju dolnú hranicu a vylučuje hornú. Pri porovnaní sa roky vzťahujú k prvému zvolenému roku.',
        'I divide the difference by the starting population and multiply by 100. A dash means a missing value or zero denominator. Bins use the unrounded figure and include the lower bound only. Comparison curves use the first selected year as their baseline.'
      ),
    ],
    [
      t('Ako čítať vývoj', 'Reading the trend'),
      t(
        'Štatistiky používajú územné kódy jednotlivých ročníkov. Na všetkých mapách sa používa jedna novšia sada hraníc. Zmeny hraníc, evidencie alebo metodiky môžu ovplyvniť časové rady. Zmena počtu sama nevysvetľuje príčinu.',
        'The same recent boundaries are used for every period, joined by each year’s area code. Boundary, register and methodology changes may affect the time series. A change in the count does not establish a cause.'
      ),
    ],
    [
      t('Údaje a licencia', 'Data and license'),
      t(
        'Nezávislá vizualizácia bez prepojenia na úrady. Údaje z 12. 12. 2026. Úpravy zahŕňajú výber rokov 2011–2025, výpočet rozdielov, spojenie cez územné kódy a prevod polygónov do SVG.',
        'Independent visualization without government affiliation. Retrieved 12 December 2026. Changes include selecting 2011–2025, calculating differences, joining by area codes and converting polygons to SVG.'
      ),
    ],
  ];
  page.innerHTML =
    btn('close', t('Zavrieť', 'Close'), 'x', 'icon') +
    '<h2 id="aboutTitle">' +
    t('Ako funguje Atlas obcí', 'How Atlas obcí works') +
    '</h2>' +
    items.map(([a, b]) => '<h3>' + a + '</h3><p>' + b + '</p>').join('') +
    '<p>Štatistický úrad SR · ' +
    link(cube('om7101rr'), 'om7101rr') +
    ' · ' +
    link(cube('om7052rr'), 'om7052rr') +
    '</p>' +
    '<p>' +
    link('https://www.skgeodesy.sk/geoportal/zbgis/na-stiahnutie/', 'GKÚ Bratislava · ZBGIS') +
    ' · ' +
    t(
      '3. úroveň generalizácie, orientačné hranice.',
      'Generalization level 3. Indicative boundaries.'
    ) +
    '</p>' +
    '<p>' +
    link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0') +
    ' · ' +
    link(
      'https://github.com/Ivan-Beneda/atlas-obci',
      t('Výpočty a dokumentácia', 'Code and documentation')
    ) +
    '</p>' +
    '<p>' +
    link(
      '/api/atlas?id=' + encodeURIComponent(state.id) + '&from=' + state.from + '&to=' + state.to,
      'API · JSON'
    ) +
    '</p>';
  page.showModal();
  page.scrollTop = 0;
}
function controls() {
  searchControls();
  document.addEventListener('keydown', (e) => {
    if (
      e.key === '/' &&
      !e.ctrlKey &&
      !e.metaKey &&
      !id('about').open &&
      !e.target.matches('input,select')
    ) {
      e.preventDefault();
      input.focus();
    }
  });
  document.addEventListener('click', (e) => {
    if (e.target === id('about') && !e.target.closest('p')) {
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        e.target.close();
    }
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    if (b.dataset.choice) {
      activate(b.dataset.choice);
      return;
    }
    if (b.dataset.go) {
      const context = b.closest('.benchmark');
      choose(b.dataset.go);
      if (context) $('#profile h1')?.focus();
      return;
    }
    const key = b.dataset.do;
    if (['map', 'compare', 'list'].includes(key)) {
      const inNav = Boolean(b.closest('#nav'));
      showView(key);
      // The selected button was replaced along with the navigation.
      $('#nav [data-do="' + key + '"]')?.focus({ preventScroll: inNav });
      return;
    }
    switch (key) {
      case 'bin':
        state.bin = Number(b.dataset.bin);
        page = 0;
        query = '';
        sort = state.metric;
        direction = -1;
        showView('list');
        $('#directory [data-do=unbin]').focus();
        break;
      case 'unbin':
        state.bin = null;
        page = 0;
        render();
        id('filter').focus();
        break;
      case 'home':
        state = readOptions(index, '?lang=' + (state.en ? 'en' : 'sk'));
        input.value = query = '';
        page = 0;
        sort = 'count';
        direction = -1;
        render();
        geo?.focus('SK0');
        break;
      case 'print':
        window.print();
        break;
      case 'copy':
        copy();
        break;
      case 'language':
        state.en = !state.en;
        render();
        $('#actions [data-do="language"]')?.focus({ preventScroll: true });
        break;
      case 'about':
        about();
        break;
      case 'close':
        id('about').close();
        break;
      case 'csv':
        download();
        break;
      case 'zoomIn':
        geo?.pan(1.7);
        break;
      case 'zoomOut':
        geo?.pan(1 / 1.7);
        break;
      case 'fit':
        geo?.focus('SK0');
        break;
      case 'focus':
        geo?.focus(state.id, true);
        break;
      case 'add':
        input.focus();
        choices();
        break;
      case 'remove':
        state.compare = state.compare.filter((x) => x !== b.dataset.id);
        render();
        break;
      case 'example':
        compareAdd(b.dataset.id);
        break;
      case 'prev':
      case 'next': {
        page += key === 'next' ? 1 : -1;
        directoryView(true);
        const same = $('.pages [data-do="' + key + '"]:enabled');
        (same || $('.pages button:enabled'))?.focus();
        break;
      }
      case 'sort':
        direction = sort === b.dataset.sort ? -direction : b.dataset.sort === 'name' ? 1 : -1;
        sort = b.dataset.sort;
        page = 0;
        directoryView(true);
        $('[data-sort="' + sort + '"]')?.focus({ preventScroll: true });
        break;
    }
  });
  main.addEventListener('change', (e) => {
    const k = e.target.id;
    if (k === 'metric') state.metric = e.target.value;
    else if (k === 'from' || k === 'to') state[k] = Number(e.target.value);
    else if (k === 'area') {
      state.area = e.target.value;
      state.id = state.area;
      page = 0;
      query = '';
    } else return;
    page = 0;
    render();
    if (k === 'area') geo?.focus(state.area, true);
    id(k)?.focus({ preventScroll: true });
  });
  new ResizeObserver(report).observe(main);
  let previous = innerWidth;
  addEventListener('beforeprint', () => {
    if (state.view === 'map') geo?.print(true);
    const link = $('#printNote a');
    if (link) link.href = address();
  });
  addEventListener('afterprint', () => geo?.print(false));
  addEventListener('resize', () => {
    if (innerWidth !== previous && state.view === 'compare') compareView();
    previous = innerWidth;
    report();
  });
}
async function loadData() {
  const r = await fetch('/api/atlas?all=2025');
  if (!r.ok || !r.headers.get('content-type')?.includes('application/json')) throw Error('api');
  return r.json();
}
async function start() {
  const [data, map] = await Promise.all([
    loadData().catch(async () => {
      const r = await fetch('./atlas.json');
      if (!r.ok) throw Error('data');
      return r.json();
    }),
    fetch('./slovensko.svg')
      .then((r) => (r.ok ? r.text() : ''))
      .catch(() => ''),
  ]);
  index = names(data);
  state = readOptions(index, location.search);
  const options = new URLSearchParams(location.search);
  if (state.view === 'list') {
    const by = options.get('sort');
    sort = ['name', 'count', 'diff', 'change', 'child', 'senior', 'median'].includes(by)
      ? by
      : 'count';
    query = (options.get('filter') || '').slice(0, 94);
    direction = options.get('dir') === '1' ? 1 : -1;
    page = Math.max(0, Math.min(244, Math.floor(Number(options.get('page')) || 1) - 1));
  }
  document.querySelectorAll('header,#bar').forEach((n) => (n.hidden = false));
  id('load').hidden = true;
  try {
    geo = new MapView(id('mapWindow'), index, map, { select: (k) => choose(k, false) });
  } catch {
    document.documentElement.classList.add('noMap');
    const fallback = document.createElement('p');
    fallback.id = 'noMap';
    id('mapWindow').append(fallback);
  }
  controls();
  render();
  if (state.area !== 'SK0') geo?.focus(state.area, true);
  else if (state.id !== 'SK0233500011') geo?.focus(state.id, false);
  main.classList.toggle('embedded', embedded);
  document.body.dataset.ready = 'true';
  await document.fonts.ready;
  report();
}
start().catch((e) => {
  console.error(e.message);
  id('load').hidden = false;
  id('load').innerHTML = '<button data-do="retry" type="button">Načítať znova · Retry</button>';
  id('load').onclick = () => location.reload();
});
