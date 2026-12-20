/* Okunan listeleri karşılaştırır. Saf fonksiyonlar: DOM ve depolama yok. */
(function (root) {
  'use strict';
  const DAY = 86400;

  /* Bütün kayıtlar son bir yıldansa dışa aktarma büyük ihtimalle eksiktir. */
  function looksPartial(data) {
    const timestamps = [...data.followers, ...data.following].map((e) => e[1]).filter(Boolean);
    if (timestamps.length < 2) return false;
    const oldest = timestamps.reduce((a, b) => Math.min(a, b));
    return data.exportedAt - oldest < 370 * DAY;
  }

  function analyze(data, previous) {
    const followers = new Set(data.followers.map((e) => e[0]));
    const following = new Set(data.following.map((e) => e[0]));
    const result = {
      notFollowingBack: data.following.filter((e) => !followers.has(e[0])),
      // Dosya hazırlanırken kabul edilmiş istekler bekliyor sayılmaz.
      pending: (data.pending || []).filter((e) => !following.has(e[0])),
      notFollowedByMe: data.followers.filter((e) => !following.has(e[0])),
      mutual: data.following.filter((e) => followers.has(e[0])),
      received: (data.received || []).filter((e) => !followers.has(e[0])),
      unfollowedByMe: (data.unfollowed || []).filter((e) => !following.has(e[0])),
      lost: null,
      gained: null,
    };
    if (previous) {
      const before = new Set(previous.followers.map((e) => e[0]));
      result.lost = previous.followers.filter((e) => !followers.has(e[0]));
      result.gained = data.followers.filter((e) => !before.has(e[0]));
    }
    return result;
  }

  function filterAndSort(list, { search = '', minDays = 0, sort = 'newest', now }) {
    const query = search.trim().replace(/^@/, '').toLowerCase();
    const matches = list.filter(([username, timestamp]) =>
      username.includes(query) && (!minDays || (timestamp && now - timestamp >= minDays * DAY)));
    const byName = (a, b) => (a[0] < b[0] ? -1 : 1);
    // Tarihi bilinmeyenler her iki sıralamada da sona gider.
    const byDate = (direction) => (a, b) => (!a[1] - !b[1]) || direction * (a[1] - b[1]) || byName(a, b);
    return matches.sort(sort === 'name' ? byName : byDate(sort === 'oldest' ? 1 : -1));
  }

  root.Analysis = { looksPartial, analyze, filterAndSort, DAY };
})(globalThis);
