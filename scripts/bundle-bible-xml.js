#!/usr/bin/env node
// Turns a public-domain Bible XML file into assets/bible/<code>.json.gz, the shape the app ships.
//   node scripts/bundle-bible-xml.js <file.xml> <code>
// Only for text the app may legally redistribute (public domain or an open licence); record the
// source in assets/bible/SOURCES.txt and add the code to BUNDLED in src/localBible.js.
// Anything under copyright goes in through the app's own "Add a Bible" import instead, which keeps
// it on the church's computer.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { parseBibleFile } = require('../src/bibleXml');

// Known gaps in the source files, filled with the translation's published text.
const PATCHES = {
  // eBible's WEB XML has "--" for this verse
  web: { 'Revelation 22:21': 'The grace of the Lord Jesus Christ be with all the saints. Amen.' },
};

const [file, code] = process.argv.slice(2);
if (!file || !code) { console.error('usage: bundle-bible-xml.js <file.xml> <code>'); process.exit(1); }

const { books, verseCount, missingBooks } = parseBibleFile(file);
if (missingBooks.length) { console.error(`missing books: ${missingBooks.join(', ')}`); process.exit(1); }

for (const [ref, text] of Object.entries(PATCHES[code] || {})) {
  const [, book, ch, v] = ref.match(/^(.+) (\d+):(\d+)$/);
  books.find(([name]) => name === book)[1][ch - 1][v - 1] = text;
}

const out = path.join(__dirname, '..', 'assets', 'bible', `${code}.json.gz`);
fs.writeFileSync(out, zlib.gzipSync(JSON.stringify(books), { level: 9 }));
console.log(`${code}: ${verseCount} verses -> ${path.relative(process.cwd(), out)} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
