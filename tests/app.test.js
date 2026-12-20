// Çalıştır: node --test tests/app.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
require('../js/parser.js');
require('../js/analysis.js');
const { Parser, Analysis } = globalThis;

const follower = (name, t) => ({ title: '', media_list_data: [], string_list_data: [{ href: 'https://www.instagram.com/' + name, value: name, timestamp: t }] });
const followed = (name, t) => ({ title: name, string_list_data: [{ href: 'https://www.instagram.com/_u/' + name, timestamp: t }] });

function createZip(files) {
  const locals = [], directory = [];
  let offset = 0;
  for (const [path, text, method] of files) {
    const name = Buffer.from(path), raw = Buffer.from(text);
    const body = method ? zlib.deflateRawSync(raw) : raw;
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(method, 10);
    c.writeUInt32LE(body.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(offset, 42);
    locals.push(l, name, body); directory.push(c, name); offset += 30 + name.length + body.length;
  }
  const d = Buffer.concat(directory), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt32LE(d.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, d, end]);
}
const DIR = 'connections/followers_and_following/';

test('dosya adlarını tanır, benzerlerini karıştırmaz', () => {
  assert.equal(Parser.getFileType(DIR + 'followers_12.json'), 'followers');
  assert.equal(Parser.getFileType(DIR + 'following.html'), 'following');
  assert.equal(Parser.getFileType(DIR + "follow_requests_you've_received.json"), 'received');
  assert.equal(Parser.getFileType(DIR + 'follow_requests_received.json'), 'received');
  assert.equal(Parser.getFileType(DIR + 'following_hashtags.json'), null);
  assert.equal(Parser.getFileType(DIR + 'recent_follow_requests.json'), null);
});

test('üç JSON biçimini de okur', () => {
  assert.deepEqual(Parser.parseJson(JSON.stringify([follower('Ali.V', 5)])), [['ali.v', 5]]);
  assert.deepEqual(Parser.parseJson(JSON.stringify({ relationships_following: [followed('veli', 6)] })), [['veli', 6]]);
  assert.deepEqual(Parser.parseJson(JSON.stringify([{ timestamp: 7, label_values: [{ label: 'Name', value: 'Ayşe' }, { label: 'Username', value: 'ayse' }] }])), [['ayse', 7]]);
});

test('HTML biçimini ve tarihleri okur', () => {
  const entries = Parser.parseHtml('<div><a target="_blank" href="https://www.instagram.com/ali">ali</a></div><div>Jan 05, 2025 3:12 pm</div><a href="https://www.instagram.com/_u/veli">x</a><div>Ağu 21, 2024 10:00</div>');
  assert.deepEqual(entries.map((e) => e[0]), ['ali', 'veli']);
  const dates = entries.map((e) => new Date(e[1] * 1000)).map((x) => [x.getFullYear(), x.getMonth(), x.getDate()]);
  assert.deepEqual(dates, [[2025, 0, 5], [2024, 7, 21]]);
});

test('ZIP: bölünmüş takipçi dosyalarını birleştirir, hesap ve tarihi bulur', async () => {
  const zip = createZip([
    [DIR + 'followers_1.json', JSON.stringify([follower('a', 1)]), 8],
    [DIR + 'followers_2.json', JSON.stringify([follower('b', 2)]), 0],
    [DIR + 'following.json', JSON.stringify({ relationships_following: [followed('a', 3), followed('c', 4)] }), 8],
    [DIR + 'pending_follow_requests.json', JSON.stringify({ relationships_follow_requests_sent: [follower('d', 5)] }), 8],
    ['media/x.jpg', 'xx', 0],
  ]);
  const data = await Parser.readFiles([new File([zip], 'instagram-test.hesap_1-2026-12-01-AbC.zip')]);
  assert.equal(data.account, 'test.hesap_1');
  assert.equal(new Date(data.exportedAt * 1000).getDate(), 1);
  const result = Analysis.analyze(data, null);
  assert.deepEqual(result.notFollowingBack, [['c', 4]]);
  assert.deepEqual(result.pending, [['d', 5]]);
  assert.deepEqual(result.notFollowedByMe, [['b', 2]]);
  assert.equal(result.lost, null);
});

test('anlaşılır hatalar verir', async () => {
  await assert.rejects(Parser.readFiles([new File(['bozuk'], 'x.zip')]), /bozuk/);
  await assert.rejects(Parser.readFiles([new File(['[]'], 'followers_1.json')]), /takip edilenler/);
  await assert.rejects(Parser.readFiles([new File(['[{'], 'followers_1.json')]), /okunamadı/);
});

test('önceki dosyayla karşılaştırır, kabul edilen isteği bekleyen saymaz', () => {
  const data = { followers: [['a', 1], ['b', 2]], following: [['a', 1]], pending: [['a', 1], ['z', 1]] };
  const result = Analysis.analyze(data, { followers: [['a', 1], ['e', 9]] });
  assert.deepEqual(result.lost, [['e', 9]]);
  assert.deepEqual(result.gained, [['b', 2]]);
  assert.deepEqual(result.pending, [['z', 1]]);
});

test('süzme ve sıralama', () => {
  const list = [['b', 0], ['a', 90 * Analysis.DAY], ['ab', 10 * Analysis.DAY]], now = 100 * Analysis.DAY;
  const names = (options) => Analysis.filterAndSort(list, { now, ...options }).map((e) => e[0]);
  assert.deepEqual(names({ sort: 'oldest' }), ['ab', 'a', 'b']);
  assert.deepEqual(names({ sort: 'newest' }), ['a', 'ab', 'b']);
  assert.deepEqual(names({ minDays: 30 }), ['ab']);
  assert.deepEqual(names({ search: '@B', sort: 'name' }), ['ab', 'b']);
});

test('kısa tarih aralığını fark eder', () => {
  const data = (oldest) => ({ exportedAt: 2000 * Analysis.DAY, followers: [['a', oldest * Analysis.DAY]], following: [['b', 1990 * Analysis.DAY]] });
  assert.equal(Analysis.looksPartial(data(1700)), true);
  assert.equal(Analysis.looksPartial(data(500)), false);
});
