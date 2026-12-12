import { names, facts, search, toCSV, validPeriod } from './model.js';
export function makeEndpoint(data) {
  let index;
  let full;
  const headers = { 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' };
  const reject = (error, status = 400) =>
    Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
  return (request) => {
    if (request.method !== 'GET') return reject('method', 405);
    const u = new URL(request.url),
      p = u.searchParams;
    if (u.search.length > 500 || p.size !== new Set(p.keys()).size) return reject('parameters');
    const keys = (...a) => [...p.keys()].every((k) => a.includes(k));
    if (p.get('all') === '2025' && keys('all'))
      return new Response((full ||= JSON.stringify(data)), {
        headers: { ...headers, 'Content-Type': 'application/json;charset=UTF-8' },
      });
    index ||= names(data);
    const source = 'Štatistický úrad SR · om7101rr / om7052rr · CC BY 4.0';
    if (p.has('q')) {
      const needle = p.get('q').trim();
      if (!keys('q') || needle.length < 2 || needle.length > 64) return reject('query');
      return Response.json(
        {
          source,
          results: search(index, needle, 20).map(({ id, name, kind, parent }) => ({
            id,
            name,
            kind,
            parent,
          })),
        },
        { headers }
      );
    }
    if (!p.has('id') || !keys('id', 'from', 'to', 'format')) return reject('parameters');
    const ids = p.get('id').split(',');
    if (ids.length > 4 || new Set(ids).size !== ids.length) return reject('list');
    if (ids.some((id) => !index.byId.has(id))) return reject('area', 404);
    const dates = [p.get('from') ?? '2015', p.get('to') ?? '2025'];
    const [from, to] = dates.map(Number);
    if (!dates.every((s) => /^20[0-9]{2}$/.test(s)) || !validPeriod(index.years, from, to))
      return reject('range');
    const result = ids.map((id) => {
      const a = index.byId.get(id);
      return { a, v: facts(a, from, to) };
    });
    if (p.get('format') === 'csv')
      return new Response(toCSV(index, result, from, to), {
        headers: {
          ...headers,
          'Content-Type': 'text/csv;charset=UTF-8',
          'Content-Disposition': 'attachment; filename="atlas-' + from + '-' + to + '.csv"',
        },
      });
    if (p.has('format') && p.get('format') !== 'json') return reject('format');
    return Response.json(
      {
        source,
        from,
        to,
        areas: result.map(({ a, v }) => ({
          id: a.id,
          name: a.name,
          level: a.kind,
          parent: a.parent,
          ...v,
          population: a.values.slice(from - 2011, to - 2010).map(([count], i) => [from + i, count]),
        })),
      },
      { headers }
    );
  };
}
