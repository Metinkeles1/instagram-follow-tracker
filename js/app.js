(function () {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const PAGE_SIZE = 100;

  const SECTIONS = [
    { id: 'notFollowingBack', title: 'Geri takip etmeyenler', description: 'Sen takip ediyorsun, onlar seni etmiyor.', dateLabel: 'Takip ettin', sort: 'oldest' },
    { id: 'pending', title: 'İsteğini bekletenler', description: 'Takip isteği gönderdin, dosyanın hazırlandığı güne kadar kabul etmediler.', dateLabel: 'İstek', sort: 'oldest', showWaiting: true, emptyText: 'Dosyada bekleyen isteğin görünmüyor. Bekleyen istek yoksa Instagram bu listeyi dosyaya koymayabilir.' },
    { id: 'lost', title: 'Takibi bırakanlar', description: 'Önceki dosyanda takipçindi, bu dosyada değil. Hesabını kapatan ya da kullanıcı adını değiştirenler de burada çıkabilir.', dateLabel: 'Takip etmişti', sort: 'newest', needsPrevious: true },
    { id: 'gained', title: 'Yeni takipçiler', description: 'Önceki dosyandan bu yana gelenler.', dateLabel: 'Takip etti', sort: 'newest', needsPrevious: true },
    { id: 'notFollowedByMe', title: 'Senin takip etmediklerin', description: 'Onlar seni takip ediyor, sen onları etmiyorsun.', dateLabel: 'Takip etti', sort: 'newest' },
    { id: 'received', title: 'Sana gelen istekler', description: 'Onayını bekleyen takip istekleri.', dateLabel: 'İstek', sort: 'oldest', showWaiting: true, emptyText: 'Dosyada onayını bekleyen istek görünmüyor.' },
    { id: 'mutual', title: 'Karşılıklı takip', description: 'İkiniz de birbirinizi takip ediyorsunuz.', dateLabel: 'Takip ettin', sort: 'newest' },
    { id: 'unfollowedByMe', title: 'Senin bıraktıkların', description: 'Yakın zamanda takibi bıraktığın hesaplar.', dateLabel: 'Bıraktın', sort: 'newest', emptyText: 'Dosyada yakın zamanda bıraktığın hesap görünmüyor.' },
    { id: 'hidden', title: 'Gizlediklerin', description: 'Markalar, ünlüler, geri takip beklemediklerin. Diğer listelerde görünmezler.', dateLabel: 'Tarih', sort: 'name', emptyText: 'Henüz kimseyi gizlemedin. Geri takip beklemediğin hesaplarda “Gizle”ye bas.' },
  ];

  const state = {
    data: null, previous: null, isDemo: false, lists: {}, timestamps: new Map(),
    hidden: new Set(), done: {}, sectionId: 'notFollowingBack', sort: 'oldest', limit: PAGE_SIZE,
  };

  const formatNumber = (n) => n.toLocaleString('tr-TR');
  const formatDate = (seconds) => new Date(seconds * 1000).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  const currentSection = () => SECTIONS.find((s) => s.id === state.sectionId);

  function createElement(tag, attributes, ...children) {
    const element = document.createElement(tag);
    Object.entries(attributes || {}).forEach(([key, value]) => {
      if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
      else if (value != null) element.setAttribute(key, value);
    });
    element.append(...children);
    return element;
  }

  function formatWaiting(days) {
    if (days < 1) return 'bugün gönderildi';
    if (days < 60) return days + ' gündür bekliyor';
    if (days < 730) return Math.floor(days / 30.44) + ' aydır bekliyor';
    return Math.floor(days / 365.25) + ' yıldır bekliyor';
  }

  let toastTimer;
  function showToast(text) {
    $('#toast').textContent = text;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 4500);
  }

  /* ---------- veri ---------- */

  function openLedger(data, previous, isDemo) {
    Object.assign(state, { data, previous, isDemo });
    state.lists = Analysis.analyze(data, previous);
    state.hidden = new Set(isDemo ? [] : Store.get('hidden:' + data.account, []));
    // Dosyadan önce çizilenler geçersiz: yeni dosya güncel durumu zaten gösteriyor.
    const done = isDemo ? {} : Store.get('done:' + data.account, {});
    state.done = Object.fromEntries(Object.entries(done).filter(([, doneAt]) => doneAt > data.exportedAt));
    state.timestamps = new Map([...data.followers, ...data.following, ...(data.pending || [])]);
    $('#intro').hidden = true;
    $('#ledger').hidden = false;
    $('#upload-new').hidden = false;
    $('#clear-data').hidden = isDemo;
    $('#account').textContent = (isDemo ? 'Örnek defter' : data.account ? '@' + data.account : 'Defterin') + ', ' + formatDate(data.exportedAt);
    $('#partial-notice').hidden = !data.partial;
    $('#demo-notice').hidden = !isDemo;
    selectSection('notFollowingBack');
    window.scrollTo(0, 0);
  }

  async function handleFiles(fileList) {
    if (!fileList.length) return;
    const files = [...fileList];
    $('#error').hidden = true;
    document.body.classList.add('loading');
    try {
      const data = await Parser.readFiles(files);
      data.partial = Analysis.looksPartial(data);
      const previous = Store.getPrevious(data);
      const saved = Store.save(data);
      openLedger(data, previous, false);
      if (!saved) showToast('Liste açıldı ama tarayıcıda yer olmadığı için kaydedilemedi.');
    } catch (error) {
      $('#error').textContent = error.message;
      $('#error').hidden = false;
      $('#error').scrollIntoView({ block: 'center' });
    } finally {
      document.body.classList.remove('loading');
      $('#file-input').value = '';
    }
  }

  function getSectionList(id) {
    if (id === 'hidden') return [...state.hidden].map((username) => [username, state.timestamps.get(username) || 0]);
    const list = state.lists[id];
    return list && list.filter((e) => !state.hidden.has(e[0]));
  }

  function getVisibleEntries() {
    return Analysis.filterAndSort(getSectionList(state.sectionId) || [], {
      search: $('#search').value, minDays: Number($('#min-age').value), sort: state.sort, now: state.data.exportedAt,
    });
  }

  const doneKey = (username) => state.sectionId + '/' + username;

  function toggleDone(username) {
    const key = doneKey(username);
    if (state.done[key]) delete state.done[key];
    else state.done[key] = Math.max(Math.floor(Date.now() / 1000), state.data.exportedAt + 1);
    if (!state.isDemo) Store.set('done:' + state.data.account, state.done);
    return !!state.done[key];
  }

  function toggleHidden(username) {
    const wasHidden = state.hidden.has(username);
    if (wasHidden) state.hidden.delete(username); else state.hidden.add(username);
    if (!state.isDemo) Store.set('hidden:' + state.data.account, [...state.hidden]);
    showToast(wasHidden ? username + ' listelere geri döndü.' : username + ' gizlendi. “Gizlediklerin” bölümünden geri alabilirsin.');
    render();
  }

  /* ---------- çizim ---------- */

  function selectSection(id) {
    state.sectionId = id;
    state.sort = currentSection().sort;
    state.limit = PAGE_SIZE;
    $('#search').value = '';
    $('#min-age').value = '0';
    $('#sort').value = state.sort;
    render();
  }

  function renderSummary() {
    const followingCount = state.data.following.length;
    const count = getSectionList('notFollowingBack').length;
    const ratio = followingCount ? count / followingCount : 0;
    $('#summary-count').textContent = formatNumber(count);
    $('#summary-text').textContent = count
      ? 'kişi seni geri takip etmiyor. Takip ettiğin ' + formatNumber(followingCount) + ' hesaba göre oran %' + Math.max(1, Math.round(ratio * 100)) + '.'
      : 'kişi seni geri takip etmiyor. Takip ettiğin ' + formatNumber(followingCount) + ' hesapta borçlu yok.';
    $('#ratio').style.setProperty('--ratio', ratio);
    $('#follower-count').textContent = formatNumber(state.data.followers.length);
    $('#following-count').textContent = formatNumber(followingCount);
    $('#pending-count').textContent = formatNumber(getSectionList('pending').length);
  }

  function createRow([username, timestamp], number) {
    const section = currentSection();
    const isHiddenSection = section.id === 'hidden';
    const isDone = !isHiddenSection && !!state.done[doneKey(username)];
    const name = state.isDemo
      ? createElement('span', { class: 'username' }, username)
      : createElement('a', { class: 'username', href: 'https://www.instagram.com/' + username + '/', target: '_blank', rel: 'noopener noreferrer' }, username);
    let meta = 'Tarih bilinmiyor';
    if (timestamp) {
      const days = Math.max(0, Math.floor((state.data.exportedAt - timestamp) / Analysis.DAY));
      meta = section.dateLabel + ': ' + formatDate(timestamp) + (section.showWaiting ? ', ' + formatWaiting(days) : '');
    }

    const actions = createElement('div', { class: 'row-actions' });
    const row = createElement('li', { class: isDone ? 'done' : null },
      createElement('span', { class: 'row-number', 'aria-hidden': 'true' }, String(number)),
      createElement('div', { class: 'person' }, name, createElement('span', { class: 'meta' }, meta)),
      actions);
    if (!isHiddenSection) {
      actions.append(createElement('button', {
        type: 'button', 'aria-pressed': String(isDone), 'aria-label': 'Hallettim: ' + username,
        onclick: (event) => {
          const nowDone = toggleDone(username);
          row.classList.toggle('done', nowDone);
          event.currentTarget.setAttribute('aria-pressed', String(nowDone));
        },
      }, 'Hallettim'));
    }
    const hideLabel = isHiddenSection ? 'Geri al' : 'Gizle';
    actions.append(createElement('button', { type: 'button', 'aria-label': hideLabel + ': ' + username, onclick: () => toggleHidden(username) }, hideLabel));
    return row;
  }

  function getEmptyText() {
    const section = currentSection();
    if (section.needsPrevious && !state.previous) {
      return 'Karşılaştırmak için iki dosya gerekiyor. Bu dosya kaydedildi; bir süre sonra yeni bir dosya yüklediğinde değişiklikler burada görünecek.';
    }
    if ((getSectionList(section.id) || []).length) return 'Bu aramaya ya da süreye uyan kimse yok.';
    return section.emptyText || 'Bu listede kimse yok.';
  }

  function renderList() {
    const entries = getVisibleEntries();
    const shown = entries.slice(0, state.limit);
    $('#list').replaceChildren(...shown.map((entry, i) => createRow(entry, i + 1)));
    $('#empty').hidden = entries.length > 0;
    if (!entries.length) $('#empty').textContent = getEmptyText();
    const remaining = entries.length - shown.length;
    $('#show-more').hidden = remaining <= 0;
    $('#show-more').textContent = formatNumber(Math.min(PAGE_SIZE, remaining)) + ' kişi daha göster (' + formatNumber(remaining) + ' kaldı)';
    $('#copy').disabled = $('#download-csv').disabled = !entries.length;
  }

  function render() {
    renderSummary();
    const section = currentSection();
    const nav = $('#sections');
    const scrollLeft = nav.scrollLeft;
    nav.replaceChildren(...SECTIONS.map((s) => {
      const list = getSectionList(s.id);
      return createElement('button', {
        type: 'button', 'data-section': s.id, 'aria-current': s.id === state.sectionId ? 'true' : null,
        onclick: () => { selectSection(s.id); $('[data-section="' + s.id + '"]').focus({ preventScroll: true }); },
      }, createElement('span', {}, s.title), createElement('span', { class: 'count' }, list ? formatNumber(list.length) : '–'));
    }));
    // Dar ekranda seçili sekme görünür kalsın.
    const active = nav.querySelector('[aria-current]');
    nav.scrollLeft = scrollLeft;
    nav.scrollLeft += active.getBoundingClientRect().left - nav.getBoundingClientRect().left - 16;
    $('#section-title').textContent = section.title;
    $('#section-description').textContent = section.description +
      (section.needsPrevious && state.previous ? ' Karşılaştırılan dosya: ' + formatDate(state.previous.exportedAt) + '.' : '');
    renderList();
  }

  /* ---------- dışa aktarma ---------- */

  function downloadCsv() {
    const section = currentSection();
    const rows = getVisibleEntries().map(([username, timestamp]) =>
      [username, timestamp ? new Date(timestamp * 1000).toLocaleDateString('tr-TR') : '', 'https://www.instagram.com/' + username + '/'].join(';'));
    // BOM ve noktalı virgül: Türkçe Excel doğrudan açsın.
    const text = '\uFEFF' + ['Kullanıcı adı;' + section.dateLabel + ';Profil', ...rows].join('\r\n');
    const fileName = section.title.toLocaleLowerCase('tr-TR').replace(/\s+/g, '-') + '.csv';
    const link = createElement('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), download: fileName });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  async function copyUsernames() {
    const usernames = getVisibleEntries().map((e) => e[0]);
    try {
      await navigator.clipboard.writeText(usernames.join('\n'));
      showToast(formatNumber(usernames.length) + ' kullanıcı adı kopyalandı.');
    } catch {
      showToast('Tarayıcı kopyalamaya izin vermedi. CSV olarak indirebilirsin.');
    }
  }

  /* ---------- olaylar ---------- */

  const refreshList = () => { state.limit = PAGE_SIZE; renderList(); };
  $('#file-input').addEventListener('change', (e) => handleFiles(e.target.files));
  document.querySelectorAll('[data-pick-file]').forEach((b) => b.addEventListener('click', () => $('#file-input').click()));
  $('#open-demo').addEventListener('click', () => { const demo = createDemoData(); openLedger(demo.data, demo.previous, true); });
  $('#search').addEventListener('input', refreshList);
  $('#min-age').addEventListener('change', refreshList);
  $('#sort').addEventListener('change', (e) => { state.sort = e.target.value; refreshList(); });
  $('#show-more').addEventListener('click', () => { state.limit += PAGE_SIZE; renderList(); });
  $('#download-csv').addEventListener('click', downloadCsv);
  $('#copy').addEventListener('click', copyUsernames);
  $('#clear-data').addEventListener('click', () => {
    if (!confirm('Bu tarayıcıdaki tüm listeler, gizlediklerin ve işaretlerin silinsin mi? Bu geri alınamaz.')) return;
    Store.clearAll();
    location.reload();
  });

  addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
  addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('dragging'); handleFiles(e.dataTransfer.files); });

  const latest = Store.get('latest', null);
  if (latest) openLedger(latest, Store.getPrevious(latest), false);
})();
