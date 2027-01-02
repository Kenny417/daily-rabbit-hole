# Run log — 2027-01-02

**Outcome:** PUBLISHED — `posts/2027/01/2027-01-02-dead-water-ekman.md`

## Seed

- Seed log: `logs/2027-01-02-seed-040006.md`
- Category: science. Region: polar-oceans.
- No article existed for 2027-01-02 before discovery.

## Candidates (ranked)

1. **Dead water: Nansen's Fram and Ekman's internal waves** (polar-oceans). Selected. Strong primary record (Nansen's narrative, Ekman's monograph), a clear causal chain, vivid human detail and a modern revision.
2. **Why some Antarctic icebergs are green** (polar-oceans). Warren and Roesler's 2019 iron-oxide hypothesis replacing an organic-carbon one. Rejected: widely covered in 2019, and the explanation was still a proposal awaiting sampling. Search results only; full paper not read.
3. **Edward Sabine's 1823 pendulum observations on Spitsbergen** (polar-oceans; **lead-derived**, followed from the Svalbard governor hook to early science on Svalbard). Rejected: a close relative of the 2026-12-21 Lacaille meridian-arc article (figure of the Earth). Search results only.

The winning topic is from the assigned region. The 2026-12-22 SOFAR article also concerns ocean layering, but it is about acoustics and listening networks, not ship drag or internal waves. Dead water has had some popular coverage (notably around the 2020 paper), but is not on the overused list.

## Research

- Nansen, *Farthest North* vol. I (Project Gutenberg 30197): downloaded; read the dead-water passage and surrounding entries (Aug 20 to Sept 3, 1893).
- Ekman, *On Dead-Water* (Norwegian North Polar Expedition Scientific Results vol. 5, archive.org): read OCR of Bjerknes's preface, introduction, collective description (pp. 1–8), the start of the original accounts (pp. 9–11), velocity oscillations (pp. 67–71), explanation and remedies (pp. 94–96, 106–112), Fram application (pp. 137–138), and plate explanations. Viewed Plate XIV. The monograph was not read in full.
- Mercier, Vasseur, Dauxois 2011 (arXiv 1103.0903): `pdftotext`, full text read.
- Fourdrinoy et al. 2020 (PNAS, author-hosted copy): `pdftotext`, full main text and supplement text read; figures not inspected.
- CNRS press release: read through WebFetch (summary form), used only for the Actium research question.

### Notes and uncertainties

- OCR errors in the Ekman scan (for example "1903" for 1893 in the introduction). The date was checked against Ekman's account No. 1.
- Ekman corrects *Farthest North* on the hour the ice was sighted (6 p.m., not 5); the article gives no hour.
- The preface and introduction are dated 1903 and 1904; the bound volume is dated 1906.
- Nansen thought later wind and current swept the fresh layer away; the article reports the ice episode as Nansen described it and does not assert a mechanism for the release.
- Mercier et al. and Fourdrinoy et al. differ on whether nonlinear effects are needed; both positions are attributed. The escape from the oscillating regime rests partly on simulation, and the article says so.
- The Actium connection is described as a hypothesis under test.
- Grue's 2018 chapter on Fram's dead water and the 1906 *Nature* review were not accessible (login redirects); neither is cited.

## Images

- Hero: `fram-in-ice.webp`, https://commons.wikimedia.org/wiki/File:Fram_in_ice_1896.jpg — page states public domain (Public Domain Mark). Shows Fram in 1896, not during the 1893 episode; the caption says so.
- Supplemental: `ekman-plate-14.webp`, https://archive.org/details/norwegiannorthpo05nans — item metadata states `possible-copyright-status: NOT_IN_COPYRIGHT`; listed as Public domain. Ekman's 1904 work.
- Considered: "Fram Bergen 1893" (1024px, smaller than preferred) and "Afgang af FRAM fra Oslo" (departure postcard, less relevant). Plates XV and XVI are printed sideways.

## Research-quality measures

- Sources actually consulted: 5 cited (search-result pages not counted)
- Primary or institutional sources consulted: 5
- Full documents or substantial sections examined: 4
- PDFs inspected: 3 (Mercier, Fourdrinoy, Ekman scan pages); OCR run by this cycle: 0 (the Ekman text is archive.org's existing OCR)
- Claims qualified because of uncertainty: 4 (fresh-water origin, scaled ship example, cause of surging, Actium)
- Claims removed for insufficient evidence: unknown
- Sources inaccessible or unusable: 2 (Nature review, Springer chapter)

## Process note

One `awk` command on extracted text was denied for lack of approval and was not retried; page location was done with `pdftotext` page ranges and Grep/Read-style inspection instead.
