# Wolfram Syndrome Severity Scoring Tool

A web application for visualizing and analyzing Wolfram Syndrome patient data from the Urano Lab at Washington University in St. Louis. This tool helps researchers and clinicians explore patterns in disease manifestation and calculate predicted severity scores based on genetic mutations.

## What it does

Two pages.

**Registry** — one set of filters driving a chart and a table together, over all 213
de-identified patients. Three views:

- **Onset by severity**, the association the paper is about: age of onset against severity
  score, or against the Mild / Moderate / Severe tiers, for one symptom at a time. The
  published median for each group is drawn alongside this registry's own.
- **Onset by symptom**, all four on a shared age axis, which is also the order they tend to
  present in, with a count of which came first.
- **Compare two symptoms**, onset against onset within the same patient, colored by severity.

Filters cover severity (including the patients who have no score), which symptoms a patient
has, which symptoms have a recorded onset age, inheritance, sex and a variant search. Each
option carries the number of patients it would yield. The filter state lives in the URL, so a
subset can be sent to a colleague as a link, and the filtered cohort downloads as CSV.

**Calculator** — enter the variant on each allele and get the severity score with the
reasoning for each allele. Both alleles are required, because the classification is defined by
comparing the two. The fields suggest from the 183 distinct notations in the registry with the
number of patients carrying each, and the result says what that score looks like in the
cohort: how many patients share it, and when their symptoms began.

### What the app is careful about

Presence of a symptom is recorded for nearly every patient; the *age it began* often is not —
138 of 213 for diabetes mellitus, and only 50 for diabetes insipidus. Any chart of onset is
therefore drawing a subset, so every view states how much of the filtered cohort it could
actually plot and why the rest is missing.

The score is also not equally informative across symptoms. The paper found a clear
association with diabetes mellitus onset, a weaker one with optic atrophy, and none with
hearing loss or diabetes insipidus. Each view says which, so a reader is not invited to find
a trend the authors looked for and did not find.

Descriptive statistics are computed live; p-values are not. Recomputing significance over
whatever subset a visitor has filtered to would be p-hacking through a user interface, so the
app shows n, medians and quartiles for the current selection and cites the paper's published
p-values as fixed context.

## How the severity score is calculated

The scoring system is the one published in [Oiknine et al. (2026), *Frontiers in Genetics*
17:1839135](https://www.frontiersin.org/journals/genetics/articles/10.3389/fgene.2026.1839135/full).
It predicts severity from two genotypic features (Lee et al., 2023): whether each allele is
**in-frame** (missense, in-frame insertion/deletion) or **out-of-frame** (frameshift, nonsense),
and whether an in-frame variant lies inside a **transmembrane domain** of wolframin.

The six definitions in `server/scoring.py` are word for word the ones in the paper, and the
paper cites this application's calculator — so a change to any of them is a correction to the
paper, not a code change. A copy of the article is vendored at
[`docs/`](docs/README.md) under its CC BY license.

| Score | Criteria |
|-------|----------|
| 1 | Both alleles in-frame; neither variant in a transmembrane domain |
| 2 | Both alleles in-frame; one variant in a transmembrane domain |
| 3 | Both alleles in-frame; both variants in transmembrane domains |
| 4 | One allele out-of-frame; the in-frame variant is **not** in a transmembrane domain |
| 5 | One allele out-of-frame; the in-frame variant **is** in a transmembrane domain |
| 6 | Both alleles out-of-frame |

Note the asymmetry between 4 and 5: only the *in-frame* allele's location matters, because a
truncating variant disrupts the protein wherever it sits.

Classifying a variant correctly requires the reference sequence. `c.1112G>A` reads as an
ordinary substitution but actually creates a stop codon, and `c.1549delC` removes a single base
and therefore shifts the reading frame. The server resolves coding notation against the real
WFS1 CDS (RefSeq `NM_006005.3`, vendored at `server/reference/wfs1_cds.fa`) and determines
frameshifts from the indel length, so `c.` and `p.` notation give the same answer for the same
variant.

**Splice-region variants cannot be scored.** An intronic position such as `c.631+2T>G` has no
codon to translate, and the classification is defined only over coding consequences. The
calculator says so explicitly rather than guessing.

Two further rules the paper does not spell out. Both are open questions for the authors rather
than settled policy — see [`docs/README.md`](docs/README.md) for the registry rows that turn on
them:

- **Multi-residue variants** are tested against the transmembrane domains by interval overlap,
  not by their first residue alone — a deletion that begins outside a helix and extends into it
  is still disrupting it. This is set by `TRANSMEMBRANE_RULE` in `server/variant.py`; the note
  there records what changes if you switch it back.
- **An allele carrying two variants in cis** (the registry writes these with `&`) is one complex
  allele, and is classified on its most severe variant, which is the convention annotators use
  when summarising multiple consequences. The variants that were not selected are listed in the
  calculator's reasoning so the choice is visible.

## Security

The threat model, the hardening and what is deliberately left alone are written
up in [SECURITY.md](SECURITY.md). In short: a public read-only API over
published, de-identified data, so the risks worth addressing are input handling
on the parser, response headers, abuse limits and dependency currency. All
dependencies are pinned, the Python stack has no known vulnerabilities, and of
the twenty npm packages that actually reach a browser all are clean bar two
documented and unreachable `react-router` advisories.

```bash
cd server && .venv/bin/pip-audit
cd client && npm audit
```

## Checking against external authorities

`server/tools/validate_against_references.py` compares the classifier against independent
sources. It needs network access and is deliberately outside the test suite, so the tests stay
offline and don't break when a third party is down.

```bash
cd server && python tools/validate_against_references.py          # full sweep
cd server && python tools/validate_against_references.py c.1620delGTG   # one variant
```

| Source | What it settles |
|--------|-----------------|
| [Ensembl VEP](https://rest.ensembl.org) | Molecular consequence per variant — the direct check on our in-frame vs out-of-frame call |
| [UniProt O76024](https://www.uniprot.org/uniprotkb/O76024) | The transmembrane helix boundaries our domain map is built from |
| [Mutalyzer](https://mutalyzer.nl) | Whether a notation is valid HGVS, and what it normalises to |
| [ClinVar](https://www.ncbi.nlm.nih.gov/clinvar/) | Submitted clinical interpretations, for adjudicating a single disputed entry |

At the time of writing the sweep reports **11/11 transmembrane domains matching UniProt exactly**
and **137/137 agreement with VEP** on frame classification across the registry.

## Technical Details

The app is built with a React frontend and Flask backend. Patient data is stored in
Firebase/Firestore and preloaded into memory on server startup for fast querying. The frontend
uses D3.js for custom visualizations and React Router for navigation.

**Frontend:** React, D3.js, React Router
**Backend:** Flask (Python), Firebase Admin SDK

The whole registry is about 10 kB gzipped, so the client fetches it once and does all
filtering, grouping and summarizing in the browser. That leaves the server two endpoints:

| Endpoint | Purpose |
|----------|---------|
| `GET /api/patients` | The registry, unfiltered |
| `GET /api/score?m1=&m2=` | Apply the published classification to two alleles |

Scoring stays on the server deliberately. `server/scoring.py` is the published classification,
and a second copy of it in JavaScript would be a second thing to keep correct.

Client modules of note:

| File | Responsibility |
|------|----------------|
| `client/src/data/registry.js` | Every pure operation on the registry: normalizing, filtering, facet counts, quantiles, grouping |
| `client/src/data/RegistryContext.jsx` | The single fetch, shared by both pages |
| `client/src/config/manifestations.js` | The four symptoms, and what the paper found about each |
| `client/src/config/severity.js` | The six scores, the three tiers, and the published contrasts |
| `client/src/components/OnsetDistribution.jsx` | Box-and-points chart, shared by two of the three views |

Server modules of note:

| File | Responsibility |
|------|----------------|
| `server/wfs1.py` | Reference data: the CDS, the genetic code, the transmembrane domain map |
| `server/variant.py` | Parses HGVS-style notation and classifies frame + location |
| `server/scoring.py` | The six-score table, transcribed from the published paper |
| `server/routes/api.py` | HTTP layer only |
| `server/tests/` | Unit tests plus a regression suite run against the patient registry |

`variant.py` accepts the notation variants the registry actually contains, not strict HGVS
only — frameshifts appear as `fs*29`, `fsx25`, `fsTer68`, `fs*?` and bare `fs`, and alleles are
sometimes stored as `c.X; p.Y`. It reports a warning when a named residue disagrees with the
reference sequence, which is usually a typo in the notation rather than a different variant.

## Running locally

```bash
# Backend (needs firebase.json at the project root, or FIREBASE_CONFIG set)
cd server
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python run.py            # serves on :3456

# Frontend
cd client
npm install
npm start                          # serves on :3000
```

Every dependency is pinned exactly, including Werkzeug, which is transitive. It was left open
before, so `pip install` picked up a Werkzeug newer than the pinned Flask knew about — the sort
of mismatch that appears as an unrelated failure much later.

There is no `SECRET_KEY` to set any more. It signed the session cookie that held the old
tracking list; selection is now ordinary client-side state and the server keeps no session.

## Tests

```bash
cd server && .venv/bin/python -m pytest -q                     # 110 tests
cd client && CI=true npx react-scripts test --watchAll=false   # 44 tests
```

The client suite covers the pure data layer in `client/src/data/registry.js` and the CSV
export — normalizing, filtering, facet counts, quantiles and onset grouping — because
everything the charts and the table show is derived there.

The registry suite in `server/tests/test_registry.py` checks the classifier against every row
of `scripts/data.csv`, which carries alleles the lab annotated by hand plus a curated severity
score. Run it directly for a reconciliation report of the rows that still disagree:

```bash
cd server && python tests/test_registry.py
```

Those remaining disagreements are documented registry annotation errors rather than classifier
gaps — for example several stop-codon variants (`p.Trp700Ter`, `p.Glu173Ter`) are labelled
"missense" in the `mutation_N` column, and the curated severity was derived from that label.
