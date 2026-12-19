export const fallback = 'SK0233500011';
export const capital = 'SK_CAP',
  east = 'SK0422_0425';
export const cities = {
  [capital]: ['SK0101', 'SK0102', 'SK0103', 'SK0104', 'SK0105'],
  [east]: ['SK0422', 'SK0423', 'SK0424', 'SK0425'],
};
export const metrics = {
  change: {
    cuts: [-10, -5, -1, 1, 5, 10],
    palette: ['#9e422d', '#d17447', '#edb589', '#f3e5c7', '#a9d8ca', '#4baf9c', '#087768'],
    unit: '%',
  },
  count: {
    cuts: [250, 500, 1000, 2500, 5000, 10000],
    palette: ['#e4f2f1', '#c4e5e3', '#98d2d7', '#64b9d1', '#358cb8', '#236398', '#173b6d'],
    unit: '',
  },
  child: {
    cuts: [10, 13, 16, 19, 22, 25],
    palette: ['#ebf3ee', '#d3e6cf', '#b0d7b6', '#80c89d', '#46a878', '#188469', '#12584f'],
    unit: '%',
  },
  senior: {
    cuts: [10, 14, 18, 22, 26, 30],
    palette: ['#eeebf7', '#d6d6ee', '#b4c3e6', '#8da3d2', '#777cb9', '#5a539b', '#392c69'],
    unit: '%',
  },
  median: {
    cuts: [34, 38, 41, 44, 47, 50],
    palette: ['#fcf1d0', '#f5d993', '#f3b872', '#e78b5e', '#d66258', '#a64862', '#752e59'],
    unit: 'yr',
  },
};
export const folds = (s) =>
  String(s)
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[-,·/()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const collate = new Intl.Collator('sk', { sensitivity: 'base', numeric: true });
export const compareNames = (a, b) => collate.compare(a.name, b.name) || a.id.localeCompare(b.id);
export const validPeriod = (years, from, to) =>
  Number.isInteger(from) &&
  Number.isInteger(to) &&
  years.includes(from) &&
  years.includes(to) &&
  from < to;
export const townCode = (id) => (id.length === 12 ? id.slice(-6) : id);
export function belongs(id, parent) {
  if (id === parent || parent === 'SK0') return true;
  if (id.length !== 12 && id.length !== 6) return false;
  return Object.hasOwn(cities, parent)
    ? cities[parent].includes(id.slice(0, 6))
    : id.startsWith(parent);
}
export function parentArea(id) {
  if (id === capital) return 'SK010';
  if (id === east) return 'SK042';
  if (id.length === 12) return id.slice(0, 6);
  if (id.length === 6) return id.slice(0, 5);
  if (id.length === 5) return 'SK0';
  return null;
}
export function names(data) {
  const all = Object.entries(data.rows)
    .map(([id, r]) => ({ id, ...r, parent: parentArea(id) }))
    .sort(compareNames);
  const byId = new Map(all.map((r) => [r.id, r]));
  const locals = [],
    districts = [],
    regions = [];
  for (const a of all) {
    if (a.kind === 'local') locals.push(a);
    if (a.kind === 'district') districts.push(a);
    if (a.kind === 'region') regions.push(a);
    a.key = folds(a.name);
    a.query =
      a.key +
      ' ' +
      folds(byId.get(a.parent)?.name || '') +
      ' ' +
      folds(a.id) +
      (a.id === 'SK0' ? ' slovensko slovakia' : '');
  }
  return { all, locals, districts, regions, byId, years: data.years };
}
export function search(index, needle, n = 10) {
  const q = folds(String(needle).slice(0, 94));
  if (!q) return [];
  const words = q.split(' ');
  function score(r) {
    if (r.key === q || folds(r.id) === q || townCode(r.id) === q) return 0;
    if (r.key.startsWith(q)) return 1;
    if (r.key.includes(' ' + q)) return 2;
    if (r.key.includes(q)) return 3;
    return 4;
  }
  return index.all
    .filter((x) => words.every((w) => x.query.includes(w)))
    .sort((a, b) => score(a) - score(b) || compareNames(a, b))
    .slice(0, n);
}
export function facts(row, from, to, first = 2011) {
  const start = row.values[from - first][0];
  const [count, ...age] = row.values[to - first];
  const [child, working, senior, median] = age.map((v) => (v == null ? null : v / 100));
  const diff = count === null || start === null ? null : count - start;
  return {
    start,
    count,
    diff,
    change: start && diff !== null ? (diff * 100) / start : null,
    child,
    working,
    senior,
    median,
  };
}
export function mapBucket(metric, value) {
  if (value === null || !Number.isFinite(value)) return -1;
  const { cuts } = metrics[metric];
  const n = cuts.findIndex((c) => value < c);
  return n < 0 ? cuts.length : n;
}
export function listRows(index, opts) {
  const { area = 'SK0', query = '', from, to, sort = 'count', direction = -1 } = opts;
  const terms = folds(query).split(' ');
  const { metric, bin } = opts;
  const entries = index.locals
    .filter((a) => belongs(a.id, area) && terms.every((w) => a.query.includes(w)))
    .map((a) => ({ a, v: facts(a, from, to) }))
    .filter(({ v }) => bin == null || mapBucket(metric, v[metric]) === bin);
  entries.sort((left, right) => {
    if (sort === 'name') return compareNames(left.a, right.a) * direction;
    const x = left.v[sort],
      y = right.v[sort];
    if (x === null && y !== null) return 1;
    if (y === null && x !== null) return -1;
    if (x !== y) return (x - y) * direction;
    return compareNames(left.a, right.a);
  });
  return entries;
}
export function readOptions(index, query) {
  const params = new URLSearchParams(query);
  const id = index.byId.has(params.get('id')) ? params.get('id') : fallback;
  const m = params.get('metric');
  const metric = Object.hasOwn(metrics, m) ? m : 'change';
  const bin = params.get('bin');
  const start = Number(params.get('from')),
    end = Number(params.get('to'));
  const [from, to] = validPeriod(index.years, start, end) ? [start, end] : [2015, 2025];
  const compare = [
    ...new Set((params.get('compare') || '').split(',').filter((x) => index.byId.has(x))),
  ].slice(0, 4);
  const area = params.get('area');
  const v = params.get('view');
  return {
    id,
    metric,
    bin: v === 'list' && Object.hasOwn(metrics, m) && /^(?:-1|[0-6])$/.test(bin)
      ? Number(bin)
      : null,
    from,
    to,
    compare,
    area: index.byId.has(area) && index.byId.get(area).kind !== 'local' ? area : 'SK0',
    view: ['compare', 'list'].includes(v) ? v : 'map',
    en: params.get('lang') === 'en',
  };
}
export function toCSV(index, rows, from, to) {
  const escape = (x) =>
    typeof x === 'number'
      ? String(Math.round(x * 100) / 100).replace('.', ',')
      : x == null
        ? ''
        : '"' + String(x).replaceAll('"', '""') + '"';
  const columns = [
    'Kód',
    'Územie',
    'Obdobie od',
    'Obdobie do',
    'Obyvatelia od',
    'Obyvatelia do',
    'Rozdiel',
    'Zmena (%)',
    '0–14 (%)',
    '15–64 (%)',
    '65+ (%)',
    'Medián veku',
    'Zdroj',
  ];
  const lines = rows.map(({ a, v }) => [
    a.id,
    a.name,
    from,
    to,
    v.start,
    v.count,
    v.diff,
    v.change,
    v.child,
    v.working,
    v.senior,
    v.median,
    'ŠÚ SR · om7101rr / om7052rr · CC BY 4.0 · Atlas obcí',
  ]);
  return (
    '\ufeff' + [columns, ...lines].map((row) => row.map(escape).join(';')).join('\r\n') + '\r\n'
  );
}
