// The server does exactly two things for this app: it serves the registry, and
// it scores a genotype. Everything else -- filtering, grouping, statistics --
// happens in the browser against the registry it already has.
//
// Scoring stays on the server on purpose. server/scoring.py is the published
// classification, and a second copy of it in JavaScript would be a second thing
// to keep correct.

// Set in the hosting environment, not here. Two things must agree with it and
// neither is checked automatically:
//
//   * client/vercel.json names this origin in the Content-Security-Policy's
//     connect-src. If they diverge the browser blocks every request, and the
//     only symptom is a failed fetch with nothing in the response to explain
//     it.
//   * the server's CORS_ORIGINS must name the origin this app is served from.
//
// Change one, change all three.
const BASE = process.env.REACT_APP_API_URL || 'http://localhost:3456/api';

/** A GET that fails loudly, with the server's own message where it gave one. */
async function getJSON(url, { timeout = 90000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { signal: controller.signal });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = body && body.error ? `: ${body.error}` : '';
      throw new Error(`Request failed (${response.status})${detail}`);
    }
    return body;
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new Error('The server did not respond in time.');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchRegistry() {
  const data = await getJSON(`${BASE}/patients`);
  if (!Array.isArray(data)) {
    throw new Error('The registry came back in an unexpected shape.');
  }
  return data;
}

/**
 * Score a two-allele genotype.
 *
 * The endpoint answers with the same body shape on success and on a rejected
 * input, so a 400 is a result to display rather than an exception: an
 * unreadable notation is something the user needs to read, not a crash.
 */
export async function fetchScore(allele1, allele2) {
  const url = new URL(`${BASE}/score`);
  url.searchParams.set('m1', allele1);
  url.searchParams.set('m2', allele2);
  const response = await fetch(url);
  const body = await response.json().catch(() => null);
  if (!body) {
    throw new Error(`The server returned an unreadable response (${response.status}).`);
  }
  return body;
}
