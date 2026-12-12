export const shape = {
  map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16m6-14v16',
  compare: 'M5 19v-7m7 7V4m7 15V8M2 21h20',
  list: 'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11',
  download: 'M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5',
  share: 'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
  print: 'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11h1',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v5m0-9v.4',
  x: 'M6 6l12 12M6 18 18 6',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
  region:
    'M12 22S4.5 14 4.5 9.5a7.5 7.5 0 0 1 15 0C19.5 14 12 22 12 22ZM15 9.5a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  down: 'm6 9 6 6 6-6',
  next: 'm9 6 6 6-6 6',
  prev: 'm15 6-6 6 6 6',
  focus: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  zoomIn: 'M5 12h14M12 5v14',
  zoomOut: 'M5 12h14',
  plus: 'M4 12h16M12 4v16',
  pin: 'M4 14 12 4l8 10M6 12v8h12v-8M10 20v-6h4v6',
  ascending: 'M12 20V4m-6 6 6-6 6 6',
  descending: 'M12 4v16m-6-6 6 6 6-6',
  arrow: 'M3 12h18m-6-6 6 6-6 6',
  reset: 'M4 5v6h6M4 11a8 8 0 1 1 2.4 7',
  chart: 'M3 18l6-7 4 4 8-10m-5 0h5v5',
};
export const icon = (name) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  shape[name] +
  '"/></svg>';
export const escape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
export function control(doWhat, title, glyph = '', className = '', attr = '') {
  return (
    '<button type="button" class="' +
    className +
    '" data-do="' +
    doWhat +
    '" title="' +
    escape(title) +
    '" aria-label="' +
    escape(title) +
    '" ' +
    attr +
    '>' +
    (glyph ? icon(glyph) : '') +
    '<span>' +
    escape(title) +
    '</span></button>'
  );
}
export function select(id, title, list, value) {
  return (
    '<label class="picker">' +
    (id === 'area' ? icon('region') : '') +
    '<select id="' +
    id +
    '" aria-label="' +
    escape(title) +
    '">' +
    list
      .map(
        ([val, name]) =>
          '<option value="' +
          escape(val) +
          '"' +
          (String(val) === String(value) ? ' selected' : '') +
          '>' +
          escape(name) +
          '</option>'
      )
      .join('') +
    '</select>' +
    icon('down') +
    '</label>'
  );
}
export const escapeArea = (r) => escape(r.name.replace(' - mestská časť ', ' · '));

export function trend(series, years, number, options = {}) {
  const { width: w = 320, height: h = 120, relative = false, multi = false } = options;
  const left = multi ? 42 : 7,
    right = multi ? 26 : 8,
    top = multi ? 24 : 25,
    bottom = h - 27;
  const values = series.map(({ a, color }) => {
    const initial = a.values[years[0] - 2011][0];
    return {
      a,
      color,
      line: years.map((y) => {
        const v = a.values[y - 2011][0];
        return relative ? (initial && v != null ? (100 * (v - initial)) / initial : null) : v;
      }),
    };
  });
  const nums = values.flatMap((v) => v.line).filter((v) => v != null);
  if (!nums.length) return '';
  let low = Math.min(...nums),
    high = Math.max(...nums);
  const diff = high - low || 2;
  low -= diff * 0.15;
  high += diff * 0.15;
  if (multi) {
    const step = Math.max(0.1, 10 ** Math.floor(Math.log10(diff / 2)));
    low = Math.floor(low / step) * step;
    high = Math.ceil(high / step) * step;
  }
  const x = (i) => left + ((w - left - right) * i) / (years.length - 1);
  const y = (v) => bottom - ((v - low) / (high - low)) * (bottom - top);
  const lines = [0, 0.5, 1]
    .map((f) => {
      const val = low + f * (high - low);
      return (
        '<path d="M' +
        left +
        ' ' +
        y(val) +
        'H' +
        (w - right) +
        '" stroke="#d7e1e7" stroke-width=".8" stroke-dasharray="3 4"/>' +
        (multi
          ? '<text x="' +
            (left - 6) +
            '" y="' +
            (y(val) + 4) +
            '" text-anchor="end">' +
            number(Math.abs(val) < 0.05 ? 0 : val, high - low <= 5 ? 1 : 0) +
            '%</text>'
          : '')
      );
    })
    .join('');
  const paths = values
    .map(({ a, line, color }, j) => {
      if (line.some((n) => n == null)) return '';
      const d = line
        .map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(2) + ' ' + y(v).toFixed(2))
        .join('');
      const circles = line
        .map(
          (v, i) =>
            '<circle cx="' +
            x(i) +
            '" cy="' +
            y(v) +
            '" r="' +
            (multi ? 2.45 : i === 0 || i === line.length - 1 ? 3.9 : 2.6) +
            '" stroke="#fff" stroke-width="1.35" fill="' +
            color +
            '"><title>' +
            escape(a.name) +
            ' · ' +
            years[i] +
            ' · ' +
            number(v, multi ? 1 : 0) +
            (multi ? ' %' : '') +
            '</title></circle>'
        )
        .join('');
      const edge = [0, line.length - 1]
        .map(
          (i) =>
            '<text class="edge" x="' +
            x(i) +
            '" y="' +
            (y(line[i]) - 11) +
            '" text-anchor="' +
            (i ? 'end' : 'start') +
            '">' +
            number(line[i], 0) +
            '</text>'
        )
        .join('');
      return (
        (!multi ? '<path d="' + d + 'V' + bottom + 'H' + left + 'Z" fill="url(#wash)"/>' : '') +
        '<path d="' +
        d +
        '" stroke="' +
        color +
        '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" fill="none"/>' +
        circles +
        (multi ? '' : edge)
      );
    })
    .join('');
  const steps = Math.max(
    1,
    Math.ceil((years.length - 1) / (multi ? Math.min(8, Math.floor(w / 72)) : 5))
  );
  const axis = years
    .map((yy, i) =>
      i === 0 ||
      i === years.length - 1 ||
      (i % steps === 0 && i >= steps && years.length - 1 - i >= Math.max(1, steps * 0.6))
        ? '<text x="' +
          x(i) +
          '" y="' +
          (h - 5) +
          '" text-anchor="' +
          (i === 0 ? 'start' : i === years.length - 1 ? 'end' : 'middle') +
          '">' +
          yy +
          '</text>'
        : ''
    )
    .join('');
  const zero =
    multi && low <= 0 && high >= 0
      ? '<path d="M' + left + ' ' + y(0) + 'H' + (w - right) + '" stroke="#adbece"/>'
      : '';
  return (
    '<svg class="trend" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '" data-left="' +
    left +
    '" data-right="' +
    right +
    '" data-width="' +
    w +
    '" role="img" aria-label="' +
    escape(series.map((s) => s.a.name).join(' · ') + ' ' + years[0] + ' – ' + years.at(-1)) +
    '">' +
    (!multi
      ? '<defs><linearGradient id="wash" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#2377c5" stop-opacity=".2"/><stop offset="1" stop-color="#2377c5" stop-opacity=".02"/></linearGradient></defs>'
      : '') +
    lines +
    zero +
    paths +
    axis +
    '</svg>'
  );
}
