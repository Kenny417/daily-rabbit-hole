# Run log — 2026-12-23

**Outcome:** PUBLISHED — `posts/2026/12/2026-12-23-chowdhuri-bose-himalayan-photographic-plates.md`

- Date check: `date +%F` = 2026-12-23; no article existed for today.
- Seed log: `logs/2026-12-23-seed-040006.md`. Assigned category **science**, region **south-asia**.
- Model/author note: the run's system context first named Sonnet 5.6 (claude-sonnet-5-6) and a later system message named Sonnet 5.5 (claude-sonnet-5-5). The article uses the most recent one (Sonnet 5.5).

## Candidates (ranked)
1. **Chowdhuri/Bose Himalayan emulsion mass estimates (south-asia, science) — selected.** Unexpected, strong open-access historical papers, clear causal story (method vs. discovery).
2. S. N. De's 1959 cholera enterotoxin/rabbit-loop work (south-asia, science). Good, but I could only read a Citation Classic PDF (downloaded, not examined in depth) and secondary search snippets; the WHO and PMC pages were blocked (403 / bot check). Insufficient verified reading.
3. Formery et al. 2023 sea-star "head" paper (not region-assigned; science). Weak on region and only search snippets read.
(Also glanced at U. N. Brahmachari's urea stibamine: search snippets only, rejected.)

**Lead-derived candidate:** none. The Wikipedia hooks and featured articles (sports, fashion, film, song, Hu Yepin, Stravinsky, rabbi hostage story, etc.) were reviewed and discarded as unsuitable for the science category; I did not build a candidate from them, so this requirement was not met. The assigned region candidate was chosen.

## Source verification
- Full documents examined via `npm run fetch-source` + `pdftotext`: Roy & Singh 2015 (IJHS 50:438-455, read in full text), Roy & Singh 2018 (IJHS 53:356-373, 18 pp., read in full text), Powell Nobel lecture 1950 (read first ~200 lines only: through the pion/muon decay discussion, pp. 145-153), Perlmutter arXiv:physics/0110028 (read in full).
- Also downloaded: a Blau-related student slide PDF (bibha.pdf, 8 pp.) and De's Citation Classic (only downloaded, not examined); neither cited.
- WebFetch summaries (not cited): CTAO profile, Wikipedia pages, Pitt pion page.
- Not obtained: the original Nature letters (1940-42; nature.com paywall/redirect), Powell 1959 book (quoted only as quoted by Roy & Singh 2015, attributed that way in article), Bose 1951 Science & Culture paper (same).
- Where sources conflict (stations/altitudes; mass values; Powell's discovery year not in lecture) I attributed claims or noted the conflict. Muon discovery year given as "late 1930s" since sources say 1936/1937.

## Uncertainties
- Mass numbers depend on Roy & Singh's secondary summaries of Bose/Chowdhuri papers; I did not read the originals.
- Whether better plates could have caught the pion decay is left open.

## Research-quality measures
- Sources actually consulted: 4 cited (+ several uncited web pages/snippets)
- Primary or institutional: 1 (Nobel lecture); the others are scholarly secondary/historical papers
- Full documents or substantial sections examined: 4 (2 full IJHS papers, arXiv paper, part of Powell lecture)
- PDFs inspected: 4 cited (2 uncited downloads not inspected); 0 required OCR
- Claims qualified because of uncertainty: ~6
- Claims removed for insufficient evidence: ~4 (e.g. "first Indian woman physics PhD", transport by camel/mule, Nobel-snub framing, Blackett-Nobel contribution)
- Sources inaccessible or unusable: ~7 (nature.com articles, scielosp WHO, PMC pages, core.ac.uk, original 2015 jain URL 404, Scroll 403, Nature PDF redirects)
