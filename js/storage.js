/* Tarayıcı deposu: son kayıt, eski takipçi listeleri, gizlenenler, üstü çizilenler. */
(function (root) {
  'use strict';
  const PREFIX = 'instagram-follow-tracker:';
  const MAX_SNAPSHOTS = 12;

  function get(key, fallback) {
    try { return JSON.parse(localStorage.getItem(PREFIX + key)) ?? fallback; } catch { return fallback; }
  }
  function set(key, value) {
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); return true; } catch { return false; }
  }

  const getHistory = (account) => get('history:' + account, []);

  /* Aynı hesabın bu tarihten önceki en yakın kaydı. */
  const getPrevious = (data) => getHistory(data.account)
    .filter((s) => s.exportedAt < data.exportedAt && s.partial === data.partial)
    .sort((a, b) => b.exportedAt - a.exportedAt)[0] || null;

  function save(data) {
    const snapshot = { exportedAt: data.exportedAt, partial: data.partial, followers: data.followers };
    const history = [...getHistory(data.account).filter((s) => s.exportedAt !== data.exportedAt), snapshot]
      .sort((a, b) => a.exportedAt - b.exportedAt).slice(-MAX_SNAPSHOTS);
    const trySave = () => set('history:' + data.account, history) && set('latest', data);
    let saved = trySave();
    // Yer kalmadıysa en eski kayıtlardan vazgeç.
    while (!saved && history.length > 1) { history.shift(); saved = trySave(); }
    return saved;
  }

  function clearAll() {
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
  }

  root.Store = { get, set, getPrevious, save, clearAll };
})(globalThis);
