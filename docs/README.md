# Reference material

## The published paper

`Oiknine-2026-WFS1-severity-scoring-Front-Genet.pdf`

> Oiknine L, Tang AF, Lee EM, Palaniappan N, Verma M, Vand K, Somalraju S,
> Chandra Janga S, Urano F (2026). Genotype-based severity scoring system in
> Wolfram Syndrome: correlation with onset of cardinal symptoms and WFS1 gene
> variant types. *Frontiers in Genetics* 17:1839135.
> doi: [10.3389/fgene.2026.1839135](https://doi.org/10.3389/fgene.2026.1839135)

Version of record:
<https://www.frontiersin.org/journals/genetics/articles/10.3389/fgene.2026.1839135/full>

Published 15 July 2026. Open access under the Creative Commons Attribution
License (CC BY), which permits redistribution provided the original authors and
the original publication in the journal are credited — hence this file. The
PDF here is the publisher's typeset version, kept so the definitions the code
implements can be checked without network access; cite the link above, not this
copy.

## What the code takes from it

`server/scoring.py` holds the six severity definitions. They are **word for word
the ones published in the paper** — this was checked against the PDF rather than
paraphrased, because the whole point of the module is to be the paper in
executable form.

| Score | Criteria |
|-------|----------|
| 1 | Both alleles in-frame; neither variant in a transmembrane domain |
| 2 | Both alleles in-frame; one variant in a transmembrane domain |
| 3 | Both alleles in-frame; both variants in transmembrane domains |
| 4 | One allele out-of-frame; the in-frame variant is **not** in a transmembrane domain |
| 5 | One allele out-of-frame; the in-frame variant **is** in a transmembrane domain |
| 6 | Both alleles out-of-frame |

The paper cites this application's calculator at
`https://severity-scoring.vercel.app/calculator`, so the deployed tool and the
published definitions have to stay in step. If a definition in `scoring.py` ever
needs to change, it is a correction to the paper, not a code change — raise it
before editing.

## What the paper does not settle

Two registry rows sit on questions the paper never addresses. Both remain open
and need an author's or the PI's answer, not a judgment call in code:

- **Patient 104** — two variants in cis on one allele. The paper never uses the
  words "in cis", "complex allele", or "compound heterozygous", and gives no rule
  for collapsing two variants on one allele into a single frame class. The code
  currently takes the more severe of the two (`parse_allele` in
  `server/variant.py`), which yields 2 where the registry says 3.
- **Patient 91** — `p.Leu554_Tyr563delinsHis`, a multi-residue change whose last
  residue is the first residue of transmembrane domain 563–583. The paper gives
  no boundary rule for a variant that only partly overlaps a domain. The code
  uses `TRANSMEMBRANE_RULE = 'overlap'` (any overlap counts), which yields 5
  where the registry's single-position flag implies 4.

Searched terms that are **not** in the paper: "in cis", "cis", "complex allele",
"compound heterozyg", "two variants", "both variants on", "haplotype",
"spanning", "boundary".

## Other reference data in the repo

- `server/reference/wfs1_cds.fa` — the NM_006005.3 coding sequence, vendored with
  a provenance header. Protein NP_005996.2, UniProt O76024.
- `server/tools/validate_against_references.py` — checks the classifier against
  Ensembl VEP, UniProt, Mutalyzer and ClinVar. Needs network; deliberately not
  part of the test suite.
