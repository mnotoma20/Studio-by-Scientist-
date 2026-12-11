// Reads a whole Bible from an XML file into the app's own shape:
//   [[bookName, [[verse text, ...] per chapter]], ...]   (66 books, KJV book names and order)
// Understands the three formats Bible XML files are usually shared in:
//   Zefania  <XMLBIBLE><BIBLEBOOK bnumber bname><CHAPTER cnumber><VERS vnumber>
//   Beblia   <bible><testament><book number><chapter number><verse number>
//   short    <bible><b n="Genesis"><c n="1"><v n="1">
// Verses are placed by their own number (verses[n-1]), so a translation that leaves a verse out
// (e.g. Matthew 17:21 in the NIV) keeps every other verse at the right address; the gap is ''.
const fs = require('fs');

const BOOKS = ['Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges', 'Ruth',
  '1 Samuel', '2 Samuel', '1 Kings', '2 Kings', '1 Chronicles', '2 Chronicles', 'Ezra', 'Nehemiah', 'Esther',
  'Job', 'Psalms', 'Proverbs', 'Ecclesiastes', 'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations',
  'Ezekiel', 'Daniel', 'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk', 'Zephaniah',
  'Haggai', 'Zechariah', 'Malachi', 'Matthew', 'Mark', 'Luke', 'John', 'Acts', 'Romans', '1 Corinthians',
  '2 Corinthians', 'Galatians', 'Ephesians', 'Philippians', 'Colossians', '1 Thessalonians', '2 Thessalonians',
  '1 Timothy', '2 Timothy', 'Titus', 'Philemon', 'Hebrews', 'James', '1 Peter', '2 Peter', '1 John', '2 John',
  '3 John', 'Jude', 'Revelation'];

const BOOK_INDEX = new Map(BOOKS.map((b, i) => [b.toLowerCase().replace(/\s+/g, ''), i]));
const EXTRA_NAMES = {
  psalm: 18, song: 21, songofsongs: 21, songsofsolomon: 21, canticles: 21, qoheleth: 20,
  revelations: 65, revelationofjohn: 65, therevelation: 65, apocalypse: 65,
};

// "1 Samuel", "I Samuel", "1Samuel", "First Samuel", "Psalm" -> 0..65, or -1
function bookIndexFromName(name) {
  let key = String(name || '').toLowerCase()
    .replace(/^(first|i)\s+/, '1').replace(/^(second|ii)\s+/, '2').replace(/^(third|iii)\s+/, '3')
    .replace(/[^a-z0-9]/g, '');
  if (BOOK_INDEX.has(key)) return BOOK_INDEX.get(key);
  if (key in EXTRA_NAMES) return EXTRA_NAMES[key];
  return -1;
}

// Most of these files say ISO-8859-1 or UTF-8 in the header, and some lie; whichever decoding
// produces no replacement characters wins.
function decode(buf) {
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) buf = buf.subarray(3);
  const utf8 = buf.toString('utf8');
  if (!utf8.includes('�')) return utf8;
  return buf.toString('latin1');
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function cleanText(s) {
  return s
    // Footnotes and cross-references go; a study note (the Amplified's bracketed expansions) is
    // part of the translation's own text, so only its tags go.
    .replace(/<(note|footnote|rf|ref|crossref|f|x)\b([^>]*)>([\s\S]*?)<\/\1>/gi, (m, tag, attrs, inner) => (/studynote/i.test(attrs) ? ` ${inner} ` : ''))
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
      if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
      return NAMED[e.toLowerCase()] ?? m;
    })
    .replace(/\[\d+\]/g, '')                      // leftover footnote markers: "shepherd;[1] I have"
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:!?’”)\]])/g, '$1')
    .replace(/([(\[“‘])\s+/g, '$1')
    .trim()
    .replace(/^[-–—]+$/, '');                     // "--" placeholder for a verse the file doesn't have
}

function attr(tag, ...names) {
  for (const n of names) {
    const m = tag.match(new RegExp(`\\b${n}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
    if (m) return m[2] ?? m[3];
  }
  return null;
}

// Each format names the same three levels differently.
const FORMATS = [
  { book: 'BIBLEBOOK', chapter: 'CHAPTER', verse: 'VERS', bookName: ['bname', 'bsname'], bookNum: ['bnumber'], num: ['cnumber', 'vnumber'] },
  { book: 'book', chapter: 'chapter', verse: 'verse', bookName: ['name'], bookNum: ['number'], num: ['number'] },
  { book: 'b', chapter: 'c', verse: 'v', bookName: ['n', 'name'], bookNum: ['number'], num: ['n', 'number'] },
];

function detectFormat(xml) {
  if (/<BIBLEBOOK\b/i.test(xml)) return FORMATS[0];
  if (/<book\b/i.test(xml) && /<verse\b/i.test(xml)) return FORMATS[1];
  if (/<b\b[^>]*\bn\s*=/i.test(xml) && /<v\b/i.test(xml)) return FORMATS[2];
  return null;
}

function title(xml) {
  const root = (xml.match(/<(XMLBIBLE|bible)\b[^>]*>/i) || [''])[0];
  return attr(root, 'biblename', 'translation', 'title') || '';
}

// -> { title, books: [[name, chapters]] (only books found, KJV order), verseCount, missingBooks: [...] }
function parseBibleXml(input) {
  const xml = Buffer.isBuffer(input) ? decode(input) : String(input);
  const fmt = detectFormat(xml);
  if (!fmt) throw new Error("This file isn't a Bible format the app knows (Zefania, Beblia or OSIS-style XML).");

  const found = new Array(66).fill(null);
  const bookRe = new RegExp(`<${fmt.book}\\b([^>]*)>([\\s\\S]*?)</${fmt.book}>`, 'gi');
  const chapRe = new RegExp(`<${fmt.chapter}\\b([^>]*)>([\\s\\S]*?)</${fmt.chapter}>`, 'gi');
  const verseRe = new RegExp(`<${fmt.verse}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${fmt.verse}>)`, 'gi');
  let verseCount = 0, m;

  // Which of the 66 books each <book> block is. The name is the most reliable signal (some files
  // number books oddly, e.g. bnumber="10:" on Genesis), so every named block is placed first; a
  // block with no usable name then takes its number if that slot is still free, else its position
  // in the file -- one Amplified file has a broken Genesis tag (bname=">") numbered 10, which by
  // number alone would land in Judges.
  const blocks = [];
  while ((m = bookRe.exec(xml))) {
    const tag = `<x ${m[1]}>`;
    const rawNum = String(attr(tag, ...fmt.bookNum) || '').trim();
    blocks.push({ body: m[2], idx: bookIndexFromName(attr(tag, ...fmt.bookName)), num: /^\d+$/.test(rawNum) ? +rawNum : 0 });
  }
  const taken = new Set(blocks.map((b) => b.idx).filter((i) => i >= 0));
  blocks.forEach((b, order) => {
    if (b.idx >= 0) return;
    if (b.num >= 1 && b.num <= 66 && !taken.has(b.num - 1)) b.idx = b.num - 1;
    else if (order < 66 && !taken.has(order)) b.idx = order;
    if (b.idx >= 0) taken.add(b.idx);
  });

  for (const { body, idx } of blocks) {
    if (idx < 0 || found[idx]) continue;
    const chapters = [];
    let c, cOrder = 0;
    chapRe.lastIndex = 0;
    while ((c = chapRe.exec(body))) {
      const cn = parseInt(attr(`<x ${c[1]}>`, ...fmt.num), 10) || cOrder + 1;
      cOrder = cn;
      const verses = [];
      let v, vOrder = 0;
      verseRe.lastIndex = 0;
      while ((v = verseRe.exec(c[2]))) {
        const vn = parseInt(attr(`<x ${v[1]}>`, ...fmt.num), 10) || vOrder + 1;
        vOrder = vn;
        const text = cleanText(v[2] || '');
        if (!text) continue;
        verses[vn - 1] = verses[vn - 1] ? `${verses[vn - 1]} ${text}` : text;
        verseCount++;
      }
      if (verses.length) chapters[cn - 1] = Array.from(verses, (t) => t || '');
    }
    if (chapters.length) found[idx] = Array.from(chapters, (ch) => ch || []);
  }

  const books = [];
  const missingBooks = [];
  found.forEach((chapters, i) => (chapters ? books.push([BOOKS[i], chapters]) : missingBooks.push(BOOKS[i])));
  if (!books.length) throw new Error('No Bible verses were found in this file.');
  return { title: title(xml), books, verseCount, missingBooks };
}

function parseBibleFile(filePath) {
  return parseBibleXml(fs.readFileSync(filePath));
}

module.exports = { parseBibleXml, parseBibleFile, BOOKS };
