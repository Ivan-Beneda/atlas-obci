# Atlas obcí · data and engineering notes

## Reproducible snapshot

The input files were obtained on **12 December 2026**. Each input has a SHA-256 pin in [tools/build.py](../tools/build.py). The releases represented here end on 31 December 2025. This is a fixed, reproducible snapshot.

| Publisher | Published dataset and use | Download | Input size |
| --- | --- | --- | --- |
| Statistical Office of the Slovak Republic | [om7101rr](https://statdata.statistics.sk/public/api/dc/opendata/cube/dataset/om7101rr), resident population at year end | [full Slovak CSV archive](https://statdata.statistics.sk/public/api/dc/opendata/cube/dataset/om7101rr/download?lang=SK&type=CSV&scope=FULL) | 895,950 rows |
| Statistical Office of the Slovak Republic | [om7052rr](https://statdata.statistics.sk/public/api/dc/opendata/cube/dataset/om7052rr), age structure | [full Slovak CSV archive](https://statdata.statistics.sk/public/api/dc/opendata/cube/dataset/om7052rr/download?lang=SK&type=CSV&scope=FULL) | 2,446,712 rows |
| GKÚ Bratislava | [ZBGIS administrative boundaries](https://www.skgeodesy.sk/geoportal/zbgis/na-stiahnutie/), generalization level 3 | [S-JTSK Shapefile archive](https://opendata.skgeodesy.sk/static/ZBGIS/usj/ah_shp_3.zip) | 2,927 local units, 79 districts and 8 regions |

All three datasets are licensed under [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). The output selects years, normalizes labels, groups indicators, transforms coordinates to SVG, derives differences and calculates comparisons. This independent project has no official affiliation or endorsement.

```mermaid
flowchart LR
  A[Official CSV archives] --> P[Stream rows and retain selected years]
  B[ZBGIS DBF and PolygonZ] --> Q[Read polygons and area codes]
  P --> J[Check codes and yearly sums]
  Q --> J
  J --> S[slovensko.svg]
  J --> D[atlas.json]
  D --> H[Node or Worker API]
  S --> M[Canvas and lookup]
  H --> M
  M --> O[Share link, CSV or print]
```

The Python standard library is sufficient. The importer validates member sizes before reading them, keeps the ZIPs out of the web directory and verifies input hashes before decoding. It consumes named members without extracting the archive. It checks shapefile record structure and closed rings. It emits an SVG with one path per unique code. Coordinates use a 10 metre integer grid in the original EPSG:5514 orientation with the vertical axis inverted for display. One geometry is used for all years. The source record dates span 31 December 2024 to 30 June 2026. The [generalization description](https://www.skgeodesy.sk/geoportal/zbgis/zbgis/udaje-zbgis/uzemne-spravne-usporiadanie/) specifies a 140 metre point reduction setting. Deep zoom is a selection aid. Displayed boundaries cannot establish cadastral limits.

## Rebuild or update

```sh
python tools/build.py --check
python tools/build.py --cache .cache --refresh --check
```

The first command reuses existing pinned inputs or downloads the files. The second checks the live sources again. A new archive can differ after a correction or packaging change. The importer stops on an unreviewed digest. To adopt a later release, inspect the licence, headings, indicator definitions, time coverage, area codes and known national totals first. Update the pins, baseline checks, date labels, tests and this document as a single reviewed change. Run the generator without `--check` to update the two tracked artifacts. The output is compared byte for byte with the regenerated files.

| File | SHA-256 |
| --- | --- |
| web/atlas.json | `4950eda7505b32997ac097d9e2cedd6f3b5eaa789d8760194e9d3f298c0d06e8` |
| web/slovensko.svg | `c7605079ba1fb6f69c2a52cf8e70f872552f53abf2069446c81c5616d68ea3aa` |

## Statistical conventions

- Every series selects `TOTAL` across sexes and years 2011 through 2025. There are 3,017 selectable areas. The 2,927 local units include boroughs and military districts. The national, eight regional, 79 district and two city aggregates have separate records.
- Population uses `U_OM_0057`. The three shares use `U_OM_0089`, `U_OM_0090`, `U_OM_0091`. Median age uses `U_OM_0040`. The compact source stores the age fields as integer hundredths. The API converts these back to percentages and years.
- The generator checks local sums for 90 groups × 15 years. Bratislava uses its five districts and Košice its four central city districts. The district of Košice-okolie is outside the latter. The population count for the country in 2025 is 5,409,407. Every non-empty population profile has a valid set of age shares within 0.01 percentage points of 100 before presentation rounding.
- Relative change equals 100 times the absolute difference divided by the population in the first year. Relative trend lines use the same starting year at every point. A zero denominator yields a missing percentage. Empty populations have no age profile. The map assigns colours using unrounded values, inclusive on the lower edge and exclusive on the upper edge.
- Earlier source years are outside the chosen window. During review, year-end entries for Javorina contained negative numbers in 1993 and 1994. Some older age percentages were negative too. They were not changed or interpreted as zero. There were no such anomalies in the selected years.
- This is a descriptive view. It cannot isolate changes through births, deaths, migration, boundary edits or administrative revisions. Area size on a map is independent of headcount. Values for very small areas can fluctuate sharply.

## Reading the map key · 18 December 2026

A column counts local units in one colour class. Column widths are categorical. Heights share a zero baseline and the largest count for the selected area. Heights cannot be compared across different filters. Unavailable values have their own link. The population view maps headcounts, so the area of a polygon gives no indication of population size. The default map shows relative change. The profile uses the published parent and country figures, which include the selected place. The parent value is the aggregate for the territory, not a simple average of municipal percentages.

Selecting a class opens a table with the selected indicator beside the area name. A shared table URL carries `view=list`, `metric` and `bin` (0 through 6, or −1 for unavailable). The filter precedes display rounding and pagination. The table CSV exports the full matching selection. For 2015–2025 the national change counts run from left to right as 368, 483, 544, 272, 398, 316 and 545, plus one undefined value. These sum to 2,927. Map output for A4 is redrawn at three times the print resolution with the print aspect ratio to avoid stretching a narrow phone canvas.

Review sources consulted on 18 December 2026 include the [Statistical Office's demographic quality report](https://zber.statistics.sk/metaudaje/spravy-o-kvalite?p_p_cacheability=cacheLevelPage&p_p_id=sk_susr_isis_pub_quality_reports_portlet_QualityReportsPortlet_INSTANCE_vrbi&p_p_lifecycle=2&p_p_mode=view&p_p_resource_id=getQualityReportsDetail&p_p_state=normal&qruuid=0f822626-2ac2-4750-8421-0c46b9c36362) and the [ONS guide to choropleth maps](https://service-manual.ons.gov.uk/data-visualisation/chart-types/choropleth-maps). The original snapshot and its source hashes are unchanged.

## HTTP interface

GET requests are read-only. Responses use JSON by default. Names are returned in Slovak. Use a valid unique area code from the search results.

| Example | Result |
| --- | --- |
| [Search by name](https://ivan-beneda.vezen.chatgpt.site/api/atlas?q=terchova) | 2–64 characters, at most 20 matches |
| [Compare two profiles](https://ivan-beneda.vezen.chatgpt.site/api/atlas?id=SK031B518042,SK0&from=2015&to=2025) | Up to four distinct codes, endpoint values and annual population series |
| [Download CSV](https://ivan-beneda.vezen.chatgpt.site/api/atlas?id=SK031B518042,SK0&format=csv) | UTF-8, BOM, semicolon delimiters and decimal commas |
| [Full reviewed snapshot](https://ivan-beneda.vezen.chatgpt.site/api/atlas?all=2025) | Data keyed by code. Each yearly tuple holds population, three age shares and median age. |

Default period is 2015 to 2025. Both endpoints must be present in the supported year range and start must precede end. Duplicate parameters, extra fields, invalid ranges, overlong input and unsupported formats return 400. An unknown code returns 404. Errors are not cached. The standalone service binds only to the loopback interface and exposes files from the web directory. The hosted route uses the [same endpoint implementation](../web/api.js). The browser performs map interactions and local search without sending typed keystrokes to that endpoint.

## Verification

The [data tests](../tests/atlas.test.mjs) independently recompute the 1,350 checks and compare the SVG identifiers with the statistical index. The [browser tests](../tests/browser.mjs) exercise real Canvas selection, round-trip a location list, inspect a CSV, simulate a failed map, switch languages and print to PDF. They launch a temporary loopback server by default. Set `QA_BASE` to the portfolio origin to exercise the published player. No personal data is required.
