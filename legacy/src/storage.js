export function lsGet(k) {
  try { return localStorage.getItem(k); } catch (e) { return null; }
}

export function lsSet(k, v) {
  try { localStorage.setItem(k, v); } catch (e) {}
}
