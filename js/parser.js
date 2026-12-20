/* Instagram dışa aktarma dosyalarını (ZIP, JSON, HTML) okur. Ağ isteği yapmaz. */
(function (root) {
  'use strict';

  const FILE_TYPES = [
    ['followers', /^followers(_\d+)?\.(json|html)$/i],
    ['following', /^following(_\d+)?\.(json|html)$/i],
    ['pending', /^pending_follow_requests(_\d+)?\.(json|html)$/i],
    ['received', /^follow_requests_(.*_)?received(_\d+)?\.(json|html)$/i],
    ['unfollowed', /^recently_unfollowed_(profiles|accounts)(_\d+)?\.(json|html)$/i],
  ];
  const USERNAME = /^[a-z0-9._]{1,30}$/i;

  function getFileType(path) {
    const name = path.split(/[\\/]/).pop();
    const match = FILE_TYPES.find(([, pattern]) => pattern.test(name));
    return match ? match[0] : null;
  }

  function usernameFromUrl(href) {
    const m = /^https?:\/\/(?:www\.)?instagram\.com\/(?:_u\/)?([a-z0-9._]{1,30})\/?(?:[?#].*)?$/i.exec(href || '');
    return m ? m[1] : null;
  }

  /* [kullanıcı adı, zaman] döner; kişi kaydı ama adı yoksa null, kişi kaydı değilse undefined. */
  function parseEntry(node) {
    if (Array.isArray(node.string_list_data)) {
      const item = node.string_list_data[0] || {};
      const username = usernameFromUrl(item.href) || [item.value, node.title].find((x) => USERNAME.test(x || ''));
      return username ? [username.toLowerCase(), Number(item.timestamp) || 0] : null;
    }
    if (Array.isArray(node.label_values)) {
      let username = null;
      for (const l of node.label_values) username = username || usernameFromUrl(l.href) || usernameFromUrl(l.value);
      if (!username) {
        const l = node.label_values.find((x) => /^(username|kullanıcı adı)$/i.test(x.label || ''));
        if (l && USERNAME.test(l.value || '')) username = l.value;
      }
      const timed = node.label_values.find((x) => x.timestamp_value);
      const timestamp = Number(node.timestamp) || Number(timed && timed.timestamp_value) || 0;
      return username ? [username.toLowerCase(), timestamp] : null;
    }
    return undefined;
  }

  function parseJson(text) {
    const entries = [];
    (function walk(node) {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== 'object') return;
      const entry = parseEntry(node);
      if (entry) entries.push(entry);
      else if (entry === undefined) Object.values(node).forEach(walk);
    })(JSON.parse(text.replace(/^\uFEFF/, '')));
    return entries;
  }

  const MONTHS = ['jan|oca', 'feb|şub', 'mar', 'apr|nis', 'may', 'jun|haz', 'jul|tem', 'aug|ağu', 'sep|eyl', 'oct|eki', 'nov|kas', 'dec|ara']
    .map((names) => new RegExp('(?:^|[^a-zçğıöşü])(?:' + names + ')', 'i'));

  function parseDate(text) {
    const year = /\b(20\d\d)\b/.exec(text);
    const day = /\b(\d{1,2})\b(?!:)/.exec(text);
    const month = MONTHS.findIndex((pattern) => pattern.test(text));
    if (!year || !day || month < 0) return 0;
    return Math.floor(new Date(Number(year[1]), month, Number(day[1]), 12).getTime() / 1000);
  }

  function parseHtml(text) {
    const entries = [];
    const link = /<a\b[^>]*\bhref="([^"]+)"[^>]*>[\s\S]*?<\/a>((?:\s|<\/?(?:div|td|tr|p|br)\b[^>]*>)*)([^<]{0,60})/gi;
    for (const m of text.matchAll(link)) {
      const username = usernameFromUrl(m[1]);
      if (username) entries.push([username.toLowerCase(), parseDate(m[3])]);
    }
    return entries;
  }

  /* ZIP'in yalnızca gereken dosyalarını açar; gerisini belleğe almaz. */
  async function* readZip(blob) {
    const read = async (start, length) => new DataView(await blob.slice(start, start + length).arrayBuffer());
    const tail = await read(Math.max(0, blob.size - 65557), 65557);
    let end = tail.byteLength - 22;
    while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw new Error('ZIP dosyası eksik ya da bozuk. Instagram’dan yeniden indirip dene.');
    const directorySize = tail.getUint32(end + 12, true);
    const directoryOffset = tail.getUint32(end + 16, true);
    if (directoryOffset === 0xffffffff) {
      throw new Error('Bu ZIP çok büyük. Dışa aktarırken yalnızca “Takipçiler ve takip edilenler” bilgisini seç.');
    }
    const directory = await read(directoryOffset, directorySize);
    for (let i = 0; i + 46 <= directory.byteLength && directory.getUint32(i, true) === 0x02014b50;) {
      const method = directory.getUint16(i + 10, true);
      const compressedSize = directory.getUint32(i + 20, true);
      const nameLength = directory.getUint16(i + 28, true);
      const extraLength = directory.getUint16(i + 30, true);
      const commentLength = directory.getUint16(i + 32, true);
      const headerOffset = directory.getUint32(i + 42, true);
      const path = new TextDecoder().decode(new Uint8Array(directory.buffer, i + 46, nameLength));
      i += 46 + nameLength + extraLength + commentLength;
      if (!getFileType(path)) continue;
      if (method !== 0 && method !== 8) throw new Error('ZIP desteklenmeyen bir yöntemle sıkıştırılmış.');
      const header = await read(headerOffset, 30);
      const start = headerOffset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
      const chunk = blob.slice(start, start + compressedSize);
      const stream = method === 8 ? chunk.stream().pipeThrough(new DecompressionStream('deflate-raw')) : chunk.stream();
      yield [path, await new Response(stream).text()];
    }
  }

  /* files: File[] -> { account, exportedAt (sn), followers: [[kullanıcı adı, zaman]], ... } */
  async function readFiles(files) {
    const maps = {};
    let account = '';
    let exportedAt = 0;

    const add = (path, text) => {
      const type = getFileType(path);
      if (!type) return;
      let entries;
      try {
        entries = /\.html$/i.test(path) ? parseHtml(text) : parseJson(text);
      } catch {
        throw new Error(path.split('/').pop() + ' okunamadı. Dosya yarım inmiş olabilir, yeniden indirip dene.');
      }
      const map = (maps[type] = maps[type] || new Map());
      for (const [username, timestamp] of entries) map.set(username, Math.max(timestamp, map.get(username) || 0));
    };

    for (const file of files) {
      const m = /^instagram-([a-z0-9._]+)-(\d{4})-(\d{2})-(\d{2})/i.exec(file.name);
      if (m) {
        const fileAccount = m[1].toLowerCase();
        if (account && account !== fileAccount) throw new Error('Dosyalar iki ayrı hesaba ait. Her seferinde tek hesabın dosyalarını yükle.');
        account = fileAccount;
        exportedAt = Math.max(exportedAt, new Date(+m[2], m[3] - 1, +m[4], 23, 59).getTime() / 1000);
      }
      if (/\.zip$/i.test(file.name)) {
        for await (const [path, text] of readZip(file)) add(path, text);
      } else {
        add(file.name, await file.text());
      }
    }

    const missing = [];
    if (!maps.followers) missing.push('takipçiler (followers_1)');
    if (!maps.following) missing.push('takip edilenler (following)');
    if (missing.length) {
      throw new Error('Yüklediğin dosyalarda şu liste yok: ' + missing.join(' ve ') +
        '. ZIP’i açmadan yükle ya da dışa aktarırken “Takipçiler ve takip edilenler” bilgisini seçtiğini kontrol et.');
    }
    if (!exportedAt) exportedAt = Math.max(...files.map((f) => f.lastModified || 0)) / 1000;

    const data = { account, exportedAt: Math.floor(exportedAt) };
    for (const [type] of FILE_TYPES) data[type] = maps[type] ? [...maps[type]] : null;
    return data;
  }

  root.Parser = { getFileType, parseJson, parseHtml, readZip, readFiles };
})(globalThis);
