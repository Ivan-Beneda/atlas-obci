# Atlas obcí

**Slovensko v rokoch 2011 – 2025.** Nájdi obec, pozri sa na jej vývoj a porovnaj ju s okresom, krajom alebo ďalšou obcou. Na mape je 2 927 miestnych jednotiek. Samostatne sa dá vybrať aj celé hlavné mesto a celé Košice.

[Mapa Slovenska](https://ivan-beneda.vezen.chatgpt.site/play/atlas-obci/?lang=sk) · [Príklad pre Terchovú](https://ivan-beneda.vezen.chatgpt.site/play/atlas-obci/?lang=sk&id=SK031B518042&metric=senior) · [English demo](https://ivan-beneda.vezen.chatgpt.site/play/atlas-obci/?lang=en) · [API and methodology](docs/METHOD.md)

![Atlas obcí so zmenami počtu obyvateľov a profilom Nitry](docs/preview.webp)

## Vyskúšaj za minútu

1. Napíš `terchova`, šípkami vyber obec a stlač Enter. Vyhľadávanie rozumie aj kódu `518042`.
2. Ukazovateľ zmeníš kliknutím na názov **Zmena počtu obyvateľov**. Vyskúšaj vekové podiely a zmenu obdobia.
3. Pod mapou vyber stĺpec **+10 % a viac**. Pre obdobie 2015 – 2025 sa zobrazí 545 území. Počet obyvateľov sa na začiatku obdobia rovnal nule v jednom území. Nájdeš ho v samostatnej voľbe **Bez údaja**.
4. **Porovnať** zobrazí aj okres a Slovensko. Vo vyhľadávaní pridaj štvrté územie. Každá čiara vychádza z počtu v prvom roku.
5. Klikni na ikonu odkazu. Výber sa dá otvoriť aj na inom zariadení. **Tlačiť** vytvorí podklad na A4, **CSV** poskytne čísla. V tabuľke CSV obsahuje všetky filtrované riadky aj pri stránkovaní.

Mapa podporuje posun po priblížení. Na klávesnici použi **/** na vyhľadávanie, **+**, **−** a šípky pri zameranej mape, **Home** na návrat a šípky nad grafom na čítanie rokov. Obec sa dá nájsť a porovnať aj vtedy, keď sa mapový súbor nenačíta.

![Vývoj počtu obyvateľov Nitry, okresu Nitra, Nitrianskeho kraja a Slovenska v rokoch 2015 – 2025](docs/compare.webp)

## Ako čítať údaje

V roku 2015 mala Nitra podľa súboru ŠÚ SR na konci roka 77 670 obyvateľov, v roku 2025 ich mala 75 301. Rozdiel je −2 369 ľudí, po zaokrúhlení −3,1 %. Celý okres Nitra v rovnakom období narástol zo 160 381 na 164 220. Okres zahŕňa aj samotné mesto. Z takého porovnania nemožno odvodiť, kam sa konkrétni ľudia presťahovali.

Podkladom sú [štatistiky obyvateľstva](https://statdata.statistics.sk/public/api/dc/opendata/cube/dataset/om7101rr) a [vekového zloženia](https://statdata.statistics.sk/public/api/dc/opendata/cube/dataset/om7052rr) Štatistického úradu SR. Hranice pochádzajú od [GKÚ Bratislava, ZBGIS](https://www.skgeodesy.sk/geoportal/zbgis/na-stiahnutie/). Všetky tri zdroje sú pod [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Prevzaté 12. 12. 2026. Úpravy, identifikátory a obmedzenia sú v [metodike](docs/METHOD.md).

Ide o nezávislý študentský projekt. Územné polygóny slúžia na orientačné porovnanie. Nezachytávajú zmeny hraníc v jednotlivých rokoch.

## Spustenie

Lokálny server vyžaduje Node.js 24 alebo novší. Používa iba vstavané moduly. Podklady sú pripravené v adresári `web/`, takže na beh netreba pripojenie k zdrojovým portálom.

```sh
npm start
```

Otvor [localhost na porte 4201](http://127.0.0.1:4201). Ak potrebuješ iný port, nastav premennú `PORT`. [Ukážka verejného JSON rozhrania](https://ivan-beneda.vezen.chatgpt.site/api/atlas?id=SK0233500011,SK0233&from=2015&to=2025) vracia profil mesta aj okresu.

## Testy

```sh
npm test
npm ci
npx playwright install chromium
npm run test:browser
python tools/build.py --check
```

Pre nainštalovaný Microsoft Edge nastav `CHANNEL=msedge`. Posledný príkaz používa Python 3.11 alebo novší. Pri prvom spustení načíta tri verejné ZIP súbory do ignorovaného adresára `.cache`. Kontroluje ich odtlačky aj presné výstupné bajty.

Desať dátových a serverových testov kontroluje identifikátory, 1 350 územných súčtov, hraničné hodnoty, diakritiku, CSV a rozhranie API. Šesť testov v prehliadači zahŕňa slovenčinu a angličtinu, 17 šírok od 288 px, výber na mape, porovnávanie, tlač, zdieľané odkazy a nedostupný mapový podklad. Od 13. 12. 2026 sa klávesnicou overuje aj presun fokusu pri zmene zobrazenia, jazyka a stránkovaní na okrajoch zoznamu. Od 18. 12. 2026 sa overuje aj presnosť intervalov pre všetkých päť ukazovateľov, návrat zo zdieľaného odkazu a počet riadkov v exporte.

![Terchová a podiel obyvateľov vo veku 65 rokov a viac](docs/terchova.webp)

## Engineering overview

The Python generator reads the statistical cubes as streams, joins them to PolygonZ and DBF records using official area codes and verifies all selected annual totals. Node and the hosted Worker use one read-only endpoint. The browser builds its own spatial display from SVG paths, uses a Canvas hit test and does not request map tiles or device location. There is no account, submitted personal data or analytics SDK.

Read the [source manifest, data flow, API contract and checks](docs/METHOD.md). The Manrope fonts are included under the [SIL Open Font License](web/manrope-OFL.txt).

Ivan Beneda · December 2026 · Developed with AI assistance.
