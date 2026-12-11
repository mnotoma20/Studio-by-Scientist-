// Bible text that works with no internet, from two places:
//  - bundled: public-domain / openly licensed text that ships inside the app. KJV is
//    assets/kjv.json (also used by the live matcher); the rest are assets/bible/<code>.json.gz.
//  - imported: Bibles a church adds from its own XML files (Settings > Bibles). They are saved
//    only on that computer, in <userData>/bibles/<code>.json.gz, listed in index.json there; they
//    never ship with the app, which is what lets a church use a translation it holds a licence for.
// Everything is in the same [[bookName, [[verse text, ...], ...chapters]], ...] shape. Results use
// the same shapes bible-api.com returns, so callers don't care which source answered.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const BUNDLED = new Set(['kjv', 'asv', 'bsb', 'darby', 'ylt', 'web', 'bbe', 'acv',
  // other languages (public domain / openly licensed, see assets/bible/SOURCES.txt)
  'rv1909', 'lsg', 'bpm', 'yor', 'ibo', 'hau']);
const loaded = new Map();   // code -> Map(lowercased book name -> { name, chapters })

let userDir = null;
let imported = [];          // [{ code, label, title, verseCount, books, file, importedAt }]

function setUserDir(dir) {
  userDir = dir;
  try { imported = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')); }
  catch { imported = []; }
}

function importedEntry(code) { return imported.find((b) => b.code === code) || null; }

function has(code) {
  code = String(code || '').toLowerCase();
  return BUNDLED.has(code) || !!importedEntry(code);
}

function isImported(code) { return !!importedEntry(String(code || '').toLowerCase()); }

function load(code = 'kjv') {
  code = String(code).toLowerCase();
  if (loaded.has(code)) return loaded.get(code);
  const assets = path.join(__dirname, '..', 'assets');
  let file;
  // importBibleFiles never takes a bundled code, so the two can't collide
  if (BUNDLED.has(code)) file = code === 'kjv' ? path.join(assets, 'kjv.json') : path.join(assets, 'bible', `${code}.json.gz`);
  else if (importedEntry(code) && userDir) file = path.join(userDir, `${code}.json.gz`);
  else return null;
  let raw;
  try {
    raw = file.endsWith('.gz') ? zlib.gunzipSync(fs.readFileSync(file)).toString('utf8') : fs.readFileSync(file, 'utf8');
  } catch { return null; }
  const books = new Map(JSON.parse(raw).map(([name, chapters]) => [name.toLowerCase(), { name, chapters }]));
  loaded.set(code, books);
  return books;
}

const ALIASES = {
  psalm: 'psalms', 'song of songs': 'song of solomon', 'songs of solomon': 'song of solomon',
  revelations: 'revelation', 'revelation of john': 'revelation',
};

function findBook(name, code) {
  const key = String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const all = load(code);
  return (all && all.get(ALIASES[key] || key)) || null;
}

// A verse the translation leaves out (stored as '') is skipped, so "Matthew 17:20-22" in the NIV
// shows 20 and 22 rather than an empty slide.
function verseObjects(book, chapter, from, to) {
  const verses = book.chapters[chapter - 1];
  if (!verses || !verses.length) return null;
  const last = Math.min(to, verses.length);
  if (from < 1 || from > last) return null;
  const out = [];
  for (let v = from; v <= last; v++) if (verses[v - 1]) out.push({ book_name: book.name, chapter, verse: v, text: verses[v - 1] });
  return out.length ? out : null;
}

// Whole chapter: [{ book_name, chapter, verse, text }] or null
function getChapter(bookName, chapter, code = 'kjv') {
  const book = findBook(bookName, code);
  if (!book) return null;
  return verseObjects(book, Number(chapter), 1, Infinity);
}

// "John 3:16", "John 3:16-18", "Psalm 23" -> { reference, text, verses } or null
function lookup(reference, code = 'kjv') {
  const m = String(reference || '').trim().match(/^(.+?)\s+(\d+)(?::(\d+)(?:\s*[-–]\s*(\d+))?)?\s*$/);
  if (!m) return null;
  const book = findBook(m[1], code);
  if (!book) return null;
  const chapter = parseInt(m[2], 10);
  const from = m[3] ? parseInt(m[3], 10) : 1;
  const to = m[3] ? (m[4] ? parseInt(m[4], 10) : from) : Infinity;
  const verses = verseObjects(book, chapter, from, to);
  if (!verses) return null;
  const first = verses[0].verse, last = verses[verses.length - 1].verse;
  const range = !m[3] ? '' : (first === last ? `:${first}` : `:${first}-${last}`);
  return {
    reference: `${book.name} ${chapter}${range}`,
    text: verses.map((v) => v.text).join(' '),
    verses,
  };
}

// ---- Importing a church's own Bible files ---------------------------------------------------

// "Bible_English_NIV.xml" -> "NIV", "ESVGSB_clnnnn.xml" -> "ESV",
// "SF_2009-01-20_ENG_ASV_(AMERICAN STANDARD VERSION).xml" -> "ASV", "EnglishCSBBible.xml" -> "CSB"
function labelFromFileName(fileName) {
  let s = path.basename(fileName).replace(/\.[^.]+$/, '')
    .replace(/^SF_[\d-]+_[A-Z]{3}_/i, '')
    .replace(/_?\(.*\)$/, '')
    .replace(/^Bible_English_/i, '')
    .replace(/_cln+$/i, '')
    .replace(/^English(?=[A-Z])/, '')
    .replace(/(?<=[A-Z])Bible$/, '')
    .replace(/-EN$/i, '')
    .replace(/^ESVGSB$/i, 'ESV')
    .replace(/_/g, ' ')
    .trim();
  return s || 'Bible';
}

function codeFromLabel(label) {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'bible';
}

function writeIndex() {
  fs.writeFileSync(path.join(userDir, 'index.json'), JSON.stringify(imported, null, 2));
}

// Reads each XML file and saves it as an imported Bible. Re-importing the same translation
// replaces it; a file of a Bible the app already ships (KJV.xml, WEB...) is skipped.
// Yields between files so a big batch doesn't freeze the windows.
// -> { added: [entry], skipped: ['KJV', ...], errors: ['file: why'] }
const gzip = require('util').promisify(zlib.gzip);
async function importBibleFiles(filePaths) {
  if (!userDir) throw new Error('Bible storage is not ready yet');
  fs.mkdirSync(userDir, { recursive: true });
  const { parseBibleFile } = require('./bibleXml');
  const added = [], skipped = [], errors = [];
  for (const fp of filePaths) {
    const name = path.basename(fp);
    await new Promise((r) => setImmediate(r));
    try {
      const label = labelFromFileName(name);
      const code = codeFromLabel(label);
      if (BUNDLED.has(code)) { skipped.push(label); continue; }
      const parsed = parseBibleFile(fp);
      if (parsed.verseCount < 500) throw new Error(`only ${parsed.verseCount} verses found`);
      fs.writeFileSync(path.join(userDir, `${code}.json.gz`), await gzip(JSON.stringify(parsed.books)));
      const entry = {
        code, label, title: parsed.title, file: name,
        verseCount: parsed.verseCount, books: parsed.books.length, importedAt: new Date().toISOString(),
      };
      imported = imported.filter((b) => b.code !== code).concat(entry);
      loaded.delete(code);
      added.push(entry);
    } catch (e) {
      errors.push(`${name}: ${e.message}`);
    }
  }
  imported.sort((a, b) => a.label.localeCompare(b.label));
  writeIndex();
  return { added, skipped, errors };
}

function removeImported(code) {
  if (!userDir || !importedEntry(code)) return false;
  imported = imported.filter((b) => b.code !== code);
  loaded.delete(code);
  try { fs.unlinkSync(path.join(userDir, `${code}.json.gz`)); } catch {}
  writeIndex();
  return true;
}

function renameImported(code, label) {
  const entry = importedEntry(code);
  label = String(label || '').trim().slice(0, 40);
  if (!entry || !label) return false;
  entry.label = label;
  writeIndex();
  return true;
}

function listImported() { return imported.map((b) => ({ ...b })); }

module.exports = {
  getChapter, lookup, has, isImported,
  setUserDir, importBibleFiles, removeImported, renameImported, listImported, labelFromFileName,
};
