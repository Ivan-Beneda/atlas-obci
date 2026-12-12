"""Rebuild the Slovak atlas using only the Python 3.11+ standard library.

Inputs stay outside the website. ZIP members are streamed, never extracted.
The pinned source digests describe the reviewed release (12 December 2026).
"""
import argparse
import csv
from collections import Counter, defaultdict
from datetime import date
from decimal import Decimal
from hashlib import sha256
from io import BytesIO, TextIOWrapper
import json
from pathlib import Path
import re
from struct import unpack_from
from urllib.request import Request, urlopen
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'web'
YEARS = tuple(range(2011, 2026))
BRATISLAVA = 'SK_CAP'
KOSICE = 'SK0422_0425'
CITIES = {
    BRATISLAVA: ('SK0101', 'SK0102', 'SK0103', 'SK0104', 'SK0105'),
    KOSICE: ('SK0422', 'SK0423', 'SK0424', 'SK0425'),
}
URL = 'https://statdata.statistics.sk/public/api/dc/opendata/cube/dataset/{}/download?lang=SK&type=CSV&scope=FULL'
SOURCES = {
    'om7101rr': (URL.format('om7101rr'), '6ee1017ff657b789a10b2e41cb3b46f0490f7af808f65ddce4fa5398f33a7ecd'),
    'om7052rr': (URL.format('om7052rr'), '6598ad2d45e001e418fb731268cab958ffe1653bd4534eb33e7203699d0b6dc8'),
    'ah_shp_3': ('https://opendata.skgeodesy.sk/static/ZBGIS/usj/ah_shp_3.zip', 'face6904d0dfca65d20c462efebb3bd7b5077399abbca48e2cf3e20e6743aeb0'),
}
INDICATORS = {'U_OM_0057': 0, 'U_OM_0089': 1, 'U_OM_0090': 2, 'U_OM_0091': 3, 'U_OM_0040': 4}
LEVELS = {3: 'country', 5: 'region', 6: 'district', 12: 'local'}


def check(condition, reason):
    if not condition:
        raise ValueError(reason)


def put(path, data):
    if path.exists() and path.read_bytes() == data:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    check(path.read_bytes() == data, path)


def sources(folder, refresh=False):
    archives = {}
    for key, (url, digest) in SOURCES.items():
        p = folder / (key + '.zip')
        if not p.exists() or refresh:
            with urlopen(Request(url, headers={'User-Agent':'Atlas-obci/1.0'}), timeout=80) as r:
                body = r.read(45_000_001)
            check(len(body) <= 45_000_000, 'Archive exceeds size limit')
        else:
            body = p.read_bytes()
        observed = sha256(body).hexdigest()
        check(observed == digest, f'{key}: source changed to {observed}. Review it before updating the pin.')
        if not p.exists():
            put(p, body)
        z = ZipFile(BytesIO(body))
        check(sum(m.file_size for m in z.infolist()) < 512_000_000, 'Unexpected expansion')
        archives[key] = z
    return archives


def district(code):
    return code[:6]


def level(code):
    if code in CITIES:
        return 'city'
    if code.startswith('SK0'):
        return LEVELS.get(len(code))
    return None


def collect(archives):
    by_area = {}
    counts = {}
    for key in ('om7101rr', 'om7052rr'):
        n = 0
        with archives[key].open(key + '_CSV_SK_FULL.csv') as raw:
            lines = csv.reader(TextIOWrapper(raw, encoding='utf-8-sig', newline=''))
            head = next(lines)
            lookup = [head.index(f) for f in ('e_nuts15_code', 'e_nuts15', 'e_sex_code',
                                              'e_indic_code', 'e_year_code', 'hodnota')]
            for fields in lines:
                if not fields:
                    continue
                n += 1
                if fields[lookup[2]] != 'TOTAL' or fields[lookup[3]] not in INDICATORS:
                    continue
                code, title, sex, indicator, year, raw_value = (fields[i] for i in lookup)
                full_year = int(year)
                kind = level(code)
                if not kind or full_year not in YEARS:
                    continue
                k = INDICATORS[indicator]
                value = Decimal(raw_value)
                check(value.is_finite() and value >= 0, (code, full_year, indicator, raw_value))
                if not k:
                    check(value % 1 == 0, (code, year, value))
                else:
                    check(value <= 100 and value * 100 % 1 == 0, (code, year, value))
                if code not in by_area:
                    by_area[code] = {'name': title, 'kind': kind, 'values': [[None] * 5 for _ in YEARS]}
                row = by_area[code]
                if kind == 'city':
                    row['name'] = 'Bratislava' if code == BRATISLAVA else 'Košice'
                elif full_year == YEARS[-1] and not k:
                    row['name'] = title
                values = row['values'][full_year - YEARS[0]]
                check(values[k] is None, (code, year, k, 'duplicate'))
                values[k] = int(value) if not k else int(value*100)
        counts[key] = n
    return by_area, counts


def audit(rows):
    counts = Counter(d['kind'] for d in rows.values())
    check(counts == {'country':1, 'region':8, 'district':79, 'city':2, 'local':2927}, counts)
    totals = defaultdict(Counter)
    issues = []
    missing = Counter()
    for code, item in rows.items():
        for year, values in zip(YEARS, item['values']):
            pop, young, working, old, median = values
            if pop is None:
                missing[code] += 1
                continue
            if pop == 0:
                values[1:] = [None] * 4
            elif None in values[1:] or abs(young + working + old - 10_000) > 1:
                issues.append((code, year, values.copy()))
                values[1:] = [None] * 4
            if item['kind'] != 'local':
                continue
            for group in ('SK0', code[:5], district(code)):
                totals[group][year] += pop
            for city, districts in CITIES.items():
                if district(code) in districts:
                    totals[city][year] += pop
    mismatches = []
    for group, occasions in totals.items():
        for year, num in occasions.items():
            published = rows[group]['values'][year-YEARS[0]][0]
            if num != published:
                mismatches.append((group, year, num, published))
    check(not mismatches, ('population',len(mismatches),mismatches[:6]))
    check(rows['SK0']['values'][-1][0] == 5_409_407, 'National figure changed')
    check(not missing, ('incomplete population',dict(missing)))
    print('Geography', dict(counts), 'Population reconciliations', sum(map(len, totals.values())))
    print('Unavailable age groups', len(issues), 'Examples', issues[:3])
    return issues


def records(dbf):
    count, start, step = unpack_from('<IHH', dbf, 4)
    spec = [(dbf[i:i+11].split(b'\0')[0].decode('ascii'), dbf[i+16]) for i in range(32, start-1, 32)]
    check(sum(n for _, n in spec) == step - 1, 'Unexpected DBF layout')
    for offset in range(start, start+count*step, step):
        check(dbf[offset] == 32, 'Deleted or truncated record')
        cursor = offset + 1
        row = {}
        for name, length in spec:
            row[name] = dbf[cursor:cursor+length].decode('utf8').strip()
            cursor += length
        yield row


def polygons(shp):
    # The source contains PolygonZ shapes. Only XY is needed for display.
    check(unpack_from('>i', shp, 0)[0] == 9994, 'Invalid shapefile header')
    check(unpack_from('<i', shp, 32)[0] == 15, 'Expected PolygonZ')
    position = 100
    while position < len(shp):
        size = unpack_from('>i', shp, position + 4)[0] * 2
        start = position + 8
        position = start + size
        check(position <= len(shp) and size >= 44, 'Truncated polygon')
        check(unpack_from('<i', shp, start)[0] == 15, 'Unexpected shape type')
        n, m = unpack_from('<ii', shp, start + 36)
        check(0 < n <= m and size >= 44 + 4*n + 16*m, 'Bad part count')
        offsets = unpack_from(f'<{n}i', shp, start + 44) + (m,)
        point = start + 44 + 4*n
        rings = []
        for a,b in zip(offsets, offsets[1:]):
            check(0 <= a < b <= m, 'Unexpected offset')
            ring = [unpack_from('<dd', shp, point + 16*k) for k in range(a,b)]
            check(len(ring) >= 4 and ring[-1] == ring[0], 'Unclosed ring')
            rings.append(ring[:-1])
        yield rings

def draw(geo, rows):
    # Keep EPSG:5514 orientation. The SVG uses a 10 m grid with y pointing down.
    x0, y0 = -591_300, -1_132_690
    def grid(x, y):
        return round((x-x0)/10), round((y0-y)/10)
    dates = set()
    lines = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="-20 -20 42627 20248">',
             '<title>Slovensko · GKÚ Bratislava, ZBGIS, CC BY 4.0 · zjednodušené</title>']
    for name, field, kind, stroke, weight in [
        ('obec','LAU2_CODE','local','#e8f4fa',12),
        ('okres','LAU1_CODE','district','#7396bc',25),
        ('kraj','NUTS3_CODE','region','#23477d',40),
    ]:
        mapped = set()
        dbf = geo.read(name+'_3.dbf')
        shp = geo.read(name+'_3.shp')
        lines.append(f'<g id="{kind}" fill="{"#cce2ed" if kind=="local" else "none"}" fill-rule="evenodd" stroke="{stroke}" stroke-width="{weight}">')
        paths = []
        for record, parts in zip(records(dbf),polygons(shp),strict=True):
            code = record[field]
            check(re.fullmatch('SK0[A-Z0-9]+',code), code)
            check(code in rows and code not in mapped and rows[code]['kind'] == kind,code)
            mapped.add(code)
            dates.add(record['DOW'])
            rings = []
            for part in parts:
                points = [grid(x,y) for x,y in part]
                check(all(0 <= x <= 42588 and 0 <= y <= 20208 for x,y in points), code)
                check(len(set(points)) >= 3, ('collapsed',code))
                rings.append('M'+' '.join(f'{x},{y}' for x,y in points)+'Z')
            paths.append('<path id="'+code+'" d="'+''.join(rings)+'"/>')
        check(mapped == {k for k,v in rows.items() if v['kind']==kind}, kind+' join')
        lines.extend(sorted(paths))
        lines.append('</g>')
    lines.append('</svg>')
    print('Map record dates', min(dates), max(dates))
    return ('\n'.join(lines)+'\n').encode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, default=ROOT/'.cache')
    parser.add_argument('--refresh', action='store_true', help='Recheck the remote pinned files')
    parser.add_argument('--check', action='store_true', help='Compare the current web output byte for byte')
    args = parser.parse_args()
    archives = sources(args.cache, args.refresh)
    rows, counts = collect(archives)
    issues = audit(rows)
    graphic = draw(archives['ah_shp_3'],rows)
    print('Published source rows',counts)
    # Fixed-point hundredths for the four age indicators. One row per geography per year.
    data = {'years': YEARS, 'rows': dict(sorted(rows.items()))}
    for path, content in [('slovensko.svg',graphic),('atlas.json',(json.dumps(
        data,ensure_ascii=False,separators=(',',':'))+'\n').encode())]:
        print(path,len(content),'SHA256',sha256(content).hexdigest())
        if args.check:
            check((OUT/path).read_bytes() == content, 'Output has drifted: '+path)
        else:
            put(OUT/path,content)


if __name__ == '__main__':
    main()
