import { metrics, mapBucket, cities, belongs } from './model.js';
const BASE = [0, 0, 42587, 20207];
const accents = [
  'SK_CAP',
  'SK0422_0425',
  'SK0321508438',
  'SK031B517402',
  'SK0417524140',
  'SK0233500011',
  'SK0229505820',
  'SK0217506745',
  'SK0416523381',
  'SK0315510262',
  'SK0427522279',
  'SK0329514462',
  'SK0234503011',
  'SK0316512036',
  'SK0411519006',
  'SK0214507440',
  'SK0312509132',
];
const between = (x, a, b) => Math.max(a, Math.min(x, b));
function bbox(points) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (let j = 0; j < points.length; j += 2) {
    left = Math.min(left, points[j]);
    top = Math.min(top, points[j + 1]);
    right = Math.max(right, points[j]);
    bottom = Math.max(bottom, points[j + 1]);
  }
  return [left, top, right, bottom];
}
function union(boxes) {
  return bbox(boxes.flat());
}
function centre([l, t, r, b]) {
  return [(l + r) / 2, (t + b) / 2];
}
function inside([l, t, r, b], x, y) {
  return x >= l && x <= r && y >= t && y <= b;
}
function overlap([l, t, r, b], [x, y, w, h]) {
  return l < w && r > x && t < h && b > y;
}
function read(svg) {
  const all = new Map();
  for (const [, id, d] of svg.matchAll(/<path id="(SK[A-Z0-9]+)" d="([MZ\d, ]+)"\/>/g)) {
    const path = new Path2D(d),
      points = d.match(/\d+/g).map(Number);
    const box = bbox(points);
    all.set(id, { path, box, centre: centre(box) });
  }
  if (all.size !== 3014) throw Error('map');
  for (const [id, districts] of Object.entries(cities)) {
    const path = new Path2D();
    const shapes = districts.map((k) => all.get(k));
    for (const s of shapes) path.addPath(s.path);
    const box = union(shapes.map((x) => x.box));
    all.set(id, { path, box, centre: centre(box) });
  }
  return all;
}

export class MapView {
  constructor(container, index, svg, events) {
    this.root = container;
    this.c = container.querySelector('canvas');
    this.tip = container.querySelector('.mapTip');
    this.index = index;
    this.events = events;
    this.geo = read(svg);
    this.ctx = this.c.getContext('2d', { alpha: true });
    this.probe = document.createElement('canvas').getContext('2d');
    if (!this.ctx || !this.probe) throw Error('canvas');
    this.x = BASE[2] / 2;
    this.y = BASE[3] / 2;
    this.zoom = 1;
    this.regions = new Path2D();
    this.districts = new Path2D();
    this.locals = new Path2D();
    for (const { id, kind } of index.all) {
      const shape = this.geo.get(id);
      if (!shape) continue;
      if (kind === 'region') this.regions.addPath(shape.path);
      if (kind === 'district') this.districts.addPath(shape.path);
      if (kind === 'local') this.locals.addPath(shape.path);
    }
    // Concave, crescent and multipart boundaries need a point inside the filled area.
    for (const a of this.geo.values()) {
      const [cx, cy] = a.centre;
      if (this.probe.isPointInPath(a.path, cx, cy, 'evenodd')) continue;
      const [l, t, r, b] = a.box;
      let best = Infinity;
      for (let j = 1; j < 16; j++)
        for (let i = 1; i < 16; i++) {
          const x = l + ((r - l) * i) / 16,
            y = t + ((b - t) * j) / 16;
          const distance = Math.hypot(x - cx, y - cy);
          if (distance < best && this.probe.isPointInPath(a.path, x, y, 'evenodd')) {
            a.centre = [x, y];
            best = distance;
          }
        }
    }
    this.listen();
    this.resize = new ResizeObserver(() => this.invalidate());
    this.resize.observe(this.c);
    document.fonts.ready.then(() => this.invalidate());
  }
  change(state, info, pretty) {
    this.opts = state;
    this.info = info;
    this.pretty = pretty;
    const { metric, area } = state;
    const m = metrics[metric];
    this.groups = new Map();
    for (const { id } of this.index.locals) {
      const value = info.get(id)[metric];
      const color = belongs(id, area)
        ? m.palette[mapBucket(metric, value)] || '#bbc5cc'
        : '#d7e0e5';
      if (!this.groups.has(color)) this.groups.set(color, new Path2D());
      this.groups.get(color).addPath(this.geo.get(id).path);
    }
    this.hideTip();
    this.invalidate();
  }
  invalidate() {
    if (!this.frame)
      this.frame = requestAnimationFrame(() => {
        this.frame = null;
        this.draw();
      });
  }
  focus(id, close = false) {
    const area = this.geo.get(id);
    if (!area || id === 'SK0') {
      this.zoom = 1;
      [this.x, this.y] = centre(BASE);
    } else {
      [this.x, this.y] = area.centre;
      const [l, t, r, b] = area.box;
      this.zoom = between(0.77 * Math.min(BASE[2] / (r - l), BASE[3] / (b - t)), 1, close ? 26 : 6);
    }
    this.hideTip();
    this.invalidate();
  }
  pan(z) {
    this.zoom = between(this.zoom * z, 1, 32);
    if (this.zoom <= 1) [this.x, this.y] = centre(BASE);
    this.hideTip();
    this.invalidate();
  }
  screen([x, y]) {
    return [this.dx + x * this.s, this.dy + y * this.s];
  }
  at(x, y) {
    if (!this.s) return;
    x = (x - this.dx) / this.s;
    y = (y - this.dy) / this.s;
    for (const label of this.areas || [])
      if (inside(label.box, ...this.screen([x, y]))) return label.id;
    for (const { id } of this.index.locals) {
      const a = this.geo.get(id);
      if (inside(a.box, x, y) && this.probe.isPointInPath(a.path, x, y, 'evenodd')) return id;
    }
  }
  hideTip() {
    this.tip.hidden = true;
    this.hover = null;
    this.c.style.cursor = this.zoom > 1 ? 'grab' : 'default';
    this.invalidate();
  }
  hoverAt(x, y) {
    const id = this.at(x, y);
    if (!id) {
      this.hideTip();
      return;
    }
    if (this.hover !== id) {
      this.hover = id;
      const a = this.index.byId.get(id);
      this.tip.replaceChildren();
      const title = document.createElement('strong');
      title.textContent = a.name;
      const value = document.createElement('span');
      value.textContent = this.pretty(this.info.get(a.id)[this.opts.metric]);
      this.tip.append(title, value);
      this.tip.hidden = false;
      this.c.style.cursor = 'pointer';
      this.invalidate();
    }
    this.tip.style.left = between(x + 14, 6, this.w - this.tip.offsetWidth - 6) + 'px';
    this.tip.style.top =
      between(y - this.tip.offsetHeight - 10, 6, this.h - this.tip.offsetHeight - 6) + 'px';
  }
  listen() {
    let drag;
    const c = this.c,
      local = (e) => {
        const b = c.getBoundingClientRect();
        return [e.clientX - b.left, e.clientY - b.top];
      };
    c.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      this.hideTip();
      c.setPointerCapture(e.pointerId);
      drag = { pt: local(e), ox: this.x, oy: this.y, d: false };
      c.style.cursor = 'grabbing';
    });
    c.addEventListener('pointermove', (e) => {
      if (!e.isPrimary) return;
      const [x, y] = local(e);
      if (!drag || !c.hasPointerCapture(e.pointerId)) {
        if (e.pointerType !== 'touch') this.hoverAt(x, y);
        return;
      }
      const dx = x - drag.pt[0],
        dy = y - drag.pt[1];
      if (Math.hypot(dx, dy) > 6) drag.d = true;
      if (drag.d && this.zoom > 1) {
        this.x = drag.ox - dx / this.s;
        this.y = drag.oy - dy / this.s;
        this.invalidate();
      }
    });
    c.addEventListener('pointerup', (e) => {
      if (!drag || !e.isPrimary) return;
      if (!drag.d) {
        const id = this.at(...local(e));
        if (id) this.events.select(id);
      }
      drag = null;
      this.hideTip();
    });
    c.addEventListener('pointerleave', () => this.hideTip());
    c.addEventListener('lostpointercapture', () => {
      drag = null;
      this.hideTip();
    });
    c.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const moves = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] };
      if (['+', '='].includes(e.key)) this.pan(1.7);
      else if (e.key === '-') this.pan(1 / 1.7);
      else if (e.key === 'Home') this.focus('SK0');
      else if (Object.hasOwn(moves, e.key)) {
        const [a, b] = moves[e.key];
        this.x += (a * 54) / this.s;
        this.y += (b * 54) / this.s;
        this.invalidate();
      } else return;
      e.preventDefault();
    });
  }
  print(active) {
    // Use the physical content width of the A4 template even when printing from a phone.
    if (active && !this.paper) this.paper = [this.x, this.y];
    if (!active && this.paper) {
      [this.x, this.y] = this.paper;
      this.paper = null;
    }
    this.draw();
  }
  draw() {
    const { c, ctx: g, opts: o } = this;
    if (!o || !c.clientWidth || !c.clientHeight) return;
    const w = (this.w = this.paper ? Math.round((184 * 96) / 25.4) : c.clientWidth),
      h = (this.h = this.paper ? 318 : c.clientHeight);
    const ratio = this.paper ? 3 : Math.max(1, Math.min(3, devicePixelRatio || 1));
    if (c.width !== Math.round(w * ratio) || c.height !== Math.round(h * ratio)) {
      c.width = Math.round(w * ratio);
      c.height = Math.round(h * ratio);
    }
    const pad = w < 420 ? 9 : 17;
    const s = (this.s = this.zoom * Math.min((w - 2 * pad) / BASE[2], (h - 2 * pad) / BASE[3]));
    const hx = Math.min(BASE[2] / 2, (w * 0.36) / s),
      hy = Math.min(BASE[3] / 2, (h * 0.33) / s);
    this.x = between(this.x, hx, BASE[2] - hx);
    this.y = between(this.y, hy, BASE[3] - hy);
    const dx = (this.dx = w / 2 - this.x * s),
      dy = (this.dy = h / 2 - this.y * s);
    c.style.touchAction = this.zoom <= 1 ? 'pan-y' : 'none';
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    g.save();
    g.translate(dx, dy);
    g.scale(s, s);
    const stroke = (path, color, weight) => {
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.strokeStyle = color;
      g.lineWidth = weight / s;
      g.stroke(path);
    };
    // Opaque underpainting removes hairline cracks between antialiased path edges.
    g.fillStyle = '#b9cccd';
    g.fill(this.regions, 'evenodd');
    for (const [color, path] of this.groups) {
      g.fillStyle = color;
      g.fill(path, 'evenodd');
    }
    if (this.zoom > 1.4)
      stroke(this.locals, 'rgba(250,254,255,.7)', Math.min(1.4, 0.15 * this.zoom));
    stroke(this.districts, 'rgba(34,63,74,.44)', 0.54);
    stroke(this.regions, 'rgba(255,255,255,.8)', 2.0);
    stroke(this.regions, 'rgba(25,60,74,.95)', 0.9);
    if (this.hover && !this.paper) {
      const shape = this.geo.get(this.hover);
      stroke(shape.path, 'white', 4);
      stroke(shape.path, '#162a46', 1.8);
    }
    if (o.id !== 'SK0') {
      const sel = this.geo.get(o.id);
      stroke(sel.path, 'white', 4.5);
      stroke(sel.path, '#153459', 2.2);
    }
    g.restore();
    this.areas = [];
    let labels = [o.id, ...accents.filter((id) => id !== o.id)];
    if (this.zoom > 2) {
      const order = this.index.locals
        .filter((r) => !labels.includes(r.id))
        .sort((a, b) => this.info.get(b.id).count - this.info.get(a.id).count);
      labels = labels.concat(order.map((a) => a.id));
    }
    const blocked = this.root.querySelector('.zoom').getBoundingClientRect(),
      origin = c.getBoundingClientRect();
    const occupied = this.paper ? [] : [
      [
        blocked.x - origin.x - 3,
        blocked.y - origin.y - 3,
        blocked.right - origin.x + 3,
        blocked.bottom - origin.y + 3,
      ],
    ];
    for (const id of labels) {
      const extent = this.geo.get(id);
      if (!extent) continue;
      const active = id === o.id;
      const [x, y] = this.screen(extent.centre);
      if (x < 0 || y < 0 || x > w || y > h) continue;
      const r = this.index.byId.get(id);
      const name = r.name.replace(' - mestská časť ', ' · ').replace(/, okres .+$/, '');
      const font = active ? 13 : w < 455 ? 10.3 : 11.2;
      g.font = (active ? '800 ' : '720 ') + font + 'px Manrope,Arial,sans-serif';
      const tw = g.measureText(name).width,
        bw = tw + (active ? 22 : 5);
      if (bw > w - 12) continue;
      const tx = between(x, bw / 2 + 5, w - bw / 2 - 5);
      const ty = y - (active ? 24 : 12) < 14 ? y + (active ? 24 : 13) : y - (active ? 24 : 12);
      const rect = [
        tx - bw / 2 - 7,
        ty - (active ? 15 : 10),
        tx + bw / 2 + 7,
        ty + (active ? 15 : 10),
      ];
      if (
        !active &&
        (occupied.some((a) => overlap(a, rect) || inside(a, x, y)) ||
          y > h - 9 ||
          ty > h - 8 ||
          occupied.length > (w < 460 ? 6 : 14))
      )
        continue;
      occupied.push(rect, [x - 7, y - 7, x + 7, y + 7]);
      const navy = '#102e4c';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (active) {
        g.fillStyle = navy;
        g.beginPath();
        g.roundRect(tx - bw / 2, ty - 12, bw, 24, 4);
        g.fill();
        g.lineWidth = 1.5;
        g.strokeStyle = '#fff';
        g.stroke();
        g.fillStyle = '#fff';
      } else {
        g.lineJoin = 'round';
        g.strokeStyle = 'rgba(255,255,255,.95)';
        g.lineWidth = 3.1;
        g.strokeText(name, tx, ty);
        g.fillStyle = navy;
      }
      g.fillText(name, tx, ty);
      g.beginPath();
      g.arc(x, y, active ? 5.3 : 2.55, 0, Math.PI * 2);
      g.fillStyle = active ? '#e0482e' : navy;
      g.fill();
      g.strokeStyle = 'white';
      g.lineWidth = active ? 2 : 1.2;
      g.stroke();
      if (!active) this.areas.push({ id, box: [tx - bw / 2, ty - 9, tx + bw / 2, ty + 9] });
    }
    const unit = [100, 50, 25, 10, 5, 2, 1].find((v) => v * 100 * s <= w * 0.15) || 1;
    this.root.querySelector('.scale i').style.width = unit * 100 * s + 'px';
    this.root.querySelector('.scale span').textContent = unit + ' km';
    this.root.querySelector('[data-do=zoomOut]').disabled = this.zoom <= 1;
    this.root.querySelector('[data-do=zoomIn]').disabled = this.zoom >= 32;
  }
}
