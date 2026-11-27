// The peer-reviewed paper this tool implements.
//
// The severity definitions in server/scoring.py are the ones published here,
// word for word. A copy of the article is vendored at
// docs/Oiknine-2026-WFS1-severity-scoring-Front-Genet.pdf; the link below is the
// publisher's version of record and should be preferred when citing.

export const PUBLICATION = {
  title:
    'Genotype-based severity scoring system in Wolfram Syndrome: correlation with ' +
    'onset of cardinal symptoms and WFS1 gene variant types',
  authors:
    'Oiknine L, Tang AF, Lee EM, Palaniappan N, Verma M, Vand K, Somalraju S, ' +
    'Chandra Janga S, Urano F',
  journal: 'Frontiers in Genetics',
  volume: '17',
  articleNumber: '1839135',
  year: 2026,
  published: '15 July 2026',
  doi: '10.3389/fgene.2026.1839135',
  url:
    'https://www.frontiersin.org/journals/genetics/articles/10.3389/fgene.2026.1839135/full',
  license: 'CC BY',
};

// Short form for inline references: "Oiknine et al., Front. Genet. 2026".
export const PUBLICATION_SHORT = `Oiknine et al., Front. Genet. ${PUBLICATION.year}`;

// Full citation string, without the title (the title is rendered as the link).
export const PUBLICATION_CITATION =
  `${PUBLICATION.authors} (${PUBLICATION.year}). ` +
  `${PUBLICATION.journal} ${PUBLICATION.volume}:${PUBLICATION.articleNumber}. ` +
  `doi: ${PUBLICATION.doi}`;
