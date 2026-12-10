// Cached reference data shared by pages.
import { api } from "./api.js";

const cache = new Map();
export const cached = (path) => {
  if (!cache.has(path)) cache.set(path, api(path).catch((e) => { cache.delete(path); throw e; }));
  return cache.get(path);
};
export const invalidate = (prefix) => { for (const k of cache.keys()) if (k.startsWith(prefix)) cache.delete(k); };

const BKEY = "shopintent.batch";
export const batchSel = {
  get: () => Number(localStorage.getItem(BKEY)) || null,
  set: (id) => (id ? localStorage.setItem(BKEY, id) : localStorage.removeItem(BKEY)),
};

// the batch to show: latest uploaded batch or seeded sample batch
export async function currentBatch() {
  try {
    const batch = await api("/api/batches/latest");
    return { list: batch ? [batch] : [], batch };
  } catch (e) {
    if (e?.status === 404) return { list: [], batch: null };
    throw e;
  }
}

// last single-visit input, reused as the What-If baseline
const VKEY = "shopintent.visit";
export const lastVisit = {
  get: () => JSON.parse(localStorage.getItem(VKEY) || "null"),
  set: (v) => localStorage.setItem(VKEY, JSON.stringify(v)),
};
