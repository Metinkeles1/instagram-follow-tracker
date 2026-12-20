/* Uydurma örnek veri. Bu modda profil bağlantıları kapalıdır. */
(function (root) {
  'use strict';
  root.createDemoData = function () {
    const names = ['deniz', 'ece', 'mert', 'selin', 'baran', 'zeynep', 'kaan', 'ilayda', 'umut', 'derya', 'emre', 'naz'];
    const suffixes = ['foto', 'gezi', 'mutfak', 'kitap', 'studio', 'muzik', 'spor', 'atolye', 'film', 'kahve', 'cizim', 'doga'];
    const now = Math.floor(Date.now() / 1000);
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const people = names.flatMap((name) => suffixes.map((suffix) => ({
      entry: ['ornek.' + name + '_' + suffix, now - Math.floor(random() * 1500 * 86400)],
      roll: random(),
    })));
    const between = (min, max) => people.filter((p) => p.roll >= min && p.roll < max).map((p) => p.entry);
    return {
      data: {
        account: 'ornek.hesap', exportedAt: now, partial: false,
        following: between(0, 0.62),
        followers: between(0.28, 0.85),
        pending: between(0.9, 1),
        received: between(0.88, 0.9),
        unfollowed: between(0.85, 0.88),
      },
      previous: { exportedAt: now - 30 * 86400, partial: false, followers: between(0.24, 0.78) },
    };
  };
})(globalThis);
