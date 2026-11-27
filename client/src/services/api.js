// src/services/api.js
const BASE = process.env.REACT_APP_API_URL || "http://localhost:3456/api";

export async function fetchData(query) {
  const url = new URL(`${BASE}/data`);
  Object.entries(query).forEach(([k, v]) => url.searchParams.append(k, v));
  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) throw new Error(`API error ${res.status}`);
  return res.json();
}

export async function getScore(m1, m2){
  const url = new URL(`${BASE}/score`);
  url.searchParams.set('m1', m1);
  url.searchParams.set('m2', m2);
  const res = await fetch(url, { credentials: 'include' });
  // The API returns {success, score, error} on both 200 and 400, so the caller
  // reads the body either way. Only a non-JSON body needs to surface as a throw.
  try {
    return await res.json();
  } catch (err) {
    throw new Error(`API error ${res.status}`);
  }
}
