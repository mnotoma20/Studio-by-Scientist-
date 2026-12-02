// Reads ProPresenter song files and turns them into Studio songs: { title, author, sections: [{ type, lyrics }] }.
//   .pro6        ProPresenter 6  (XML, lyrics as base64 RTF)
//   .pro         ProPresenter 7  (protobuf, lyrics as RTF)
//   .proBundle   ProPresenter 7  (zip holding a .pro plus media)
// Lyrics only: media, timers and transitions are ignored. Parsing is deliberately forgiving: if the
// expected structure is not found it falls back to "every lyric block in file order".
const path = require('path');

// ---------------------------------------------------------------- RTF -> plain text
function rtfToText(rtf) {
  let out = '';
  const skipGroups = new Set(['fonttbl', 'colortbl', 'stylesheet', 'expandedcolortbl', 'info', 'listtable', 'listoverridetable', 'pict', 'generator']);
  const stack = []; // each entry: { skip: bool, uc: number }
  let skip = false;
  let uc = 1;
  let i = 0;
  const n = rtf.length;
  let pendingSkipChars = 0;
  while (i < n) {
    const c = rtf[i];
    if (c === '{') {
      stack.push({ skip, uc });
      i++;
      // {\*\something ...} destinations and known junk groups are skipped entirely
      if (rtf[i] === '\\' && rtf[i + 1] === '*') skip = true;
      else if (rtf[i] === '\\') {
        const m = /^\\([a-zA-Z]+)/.exec(rtf.slice(i, i + 24));
        if (m && skipGroups.has(m[1])) skip = true;
      }
    } else if (c === '}') {
      const s = stack.pop();
      if (s) { skip = s.skip; uc = s.uc; }
      i++;
    } else if (c === '\\') {
      const next = rtf[i + 1];
      if (next === '\\' || next === '{' || next === '}') { if (!skip) out += next; i += 2; }
      else if (next === '\n' || next === '\r') { if (!skip) out += '\n'; i += 2; if (next === '\r' && rtf[i] === '\n') i++; }
      else if (next === '~') { if (!skip) out += ' '; i += 2; }
      else if (next === '_') { if (!skip) out += '-'; i += 2; }
      else if (next === '-' || next === ':' || next === '|') { i += 2; }
      else if (next === "'") {
        const hex = rtf.slice(i + 2, i + 4);
        if (pendingSkipChars > 0) pendingSkipChars--;
        else if (!skip && /^[0-9a-fA-F]{2}$/.test(hex)) out += Buffer.from(hex, 'hex').toString('latin1');
        i += 4;
      } else {
        const m = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i, i + 40));
        if (!m) { i++; continue; }
        const word = m[1];
        const arg = m[2] !== undefined ? parseInt(m[2], 10) : null;
        i += m[0].length;
        if (word === 'par' || word === 'line' || word === 'sect' || word === 'page') { if (!skip) out += '\n'; }
        else if (word === 'tab') { if (!skip) out += '\t'; }
        else if (word === 'emdash') { if (!skip) out += '—'; }
        else if (word === 'endash') { if (!skip) out += '–'; }
        else if (word === 'lquote') { if (!skip) out += '‘'; }
        else if (word === 'rquote') { if (!skip) out += '’'; }
        else if (word === 'ldblquote') { if (!skip) out += '“'; }
        else if (word === 'rdblquote') { if (!skip) out += '”'; }
        else if (word === 'uc' && arg !== null) uc = arg;
        else if (word === 'u' && arg !== null) {
          if (!skip) out += String.fromCharCode(arg < 0 ? arg + 65536 : arg);
          pendingSkipChars = uc; // the ANSI fallback that follows is dropped
          // the fallback is a single char, or \'xx; consume plain chars here
          while (pendingSkipChars > 0 && i < n && rtf[i] !== '\\' && rtf[i] !== '{' && rtf[i] !== '}') { i++; pendingSkipChars--; }
        }
      }
    } else {
      if (pendingSkipChars > 0) { pendingSkipChars--; i++; continue; }
      if (!skip && c !== '\n' && c !== '\r') out += c;
      i++;
    }
  }
  return out
    .replace(/ /g, ' ')
    .split('\n').map(l => l.replace(/[ \t]+$/g, '').replace(/^[ \t]+/g, '')).join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function looksLikeRtf(s) { return typeof s === 'string' && s.trimStart().startsWith('{\\rtf'); }

// ---------------------------------------------------------------- section helpers
function sectionType(name) {
  const n = String(name || '').toLowerCase();
  if (n.includes('pre') && n.includes('chorus')) return 'verse';
  if (n.includes('chorus') || n.includes('refrain') || n.includes('hook')) return 'chorus';
  if (n.includes('bridge')) return 'bridge';
  if (n.includes('intro')) return 'intro';
  if (n.includes('outro') || n.includes('ending') || n.includes('tag') || n.includes('end')) return 'outro';
  return 'verse';
}

function cleanTitle(s, fallback) {
  const t = String(s || '').replace(/\.(pro6?|proBundle|pro7)$/i, '').trim();
  return t || fallback || 'Imported song';
}

// ---------------------------------------------------------------- .pro6 (XML)
function xmlAttr(tag, name) {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
  return m ? m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>') : '';
}

function parsePro6(xml, filename) {
  const head = (/<RVPresentationDocument\b[^>]*>/.exec(xml) || [''])[0];
  const title = cleanTitle(xmlAttr(head, 'CCLISongTitle'), '') || cleanTitle(path.basename(filename || ''), 'Imported song');
  const author = xmlAttr(head, 'CCLIAuthor') || xmlAttr(head, 'CCLIArtistCredits') || xmlAttr(head, 'author') || '';
  const sections = [];
  const groups = xml.split(/<RVSlideGrouping\b/).slice(1);
  for (const g of groups) {
    const gName = xmlAttr('<x ' + g.slice(0, g.indexOf('>') + 1), 'name');
    const slides = g.split(/<RVDisplaySlide\b/).slice(1);
    for (const sl of slides) {
      const texts = [];
      const re = /rvXMLIvarName="RTFData"[^>]*>([^<]+)</g;
      let m;
      while ((m = re.exec(sl))) {
        const rtf = Buffer.from(m[1].trim(), 'base64').toString('utf8');
        const t = looksLikeRtf(rtf) ? rtfToText(rtf) : '';
        if (t) texts.push(t);
      }
      if (texts.length) sections.push({ type: sectionType(gName), lyrics: texts.join('\n') });
    }
  }
  return { title, author, sections };
}

// ---------------------------------------------------------------- .pro (protobuf)
// Minimal protobuf wire reader. Returns [{ field, wire, value }] where value is a Buffer (wire 2),
// a number/BigInt (wire 0/1/5).
function readFields(buf) {
  const fields = [];
  let p = 0;
  const readVarint = () => {
    let result = 0, shift = 0;
    for (;;) {
      if (p >= buf.length) throw new Error('eof');
      const b = buf[p++];
      result += (b & 0x7f) * Math.pow(2, shift);
      if (!(b & 0x80)) break;
      shift += 7;
      if (shift > 63) throw new Error('varint');
    }
    return result;
  };
  while (p < buf.length) {
    const key = readVarint();
    const field = Math.floor(key / 8), wire = key % 8;
    if (field === 0) throw new Error('field0');
    if (wire === 0) fields.push({ field, wire, value: readVarint() });
    else if (wire === 1) { if (p + 8 > buf.length) throw new Error('eof'); fields.push({ field, wire, value: buf.slice(p, p + 8) }); p += 8; }
    else if (wire === 5) { if (p + 4 > buf.length) throw new Error('eof'); fields.push({ field, wire, value: buf.slice(p, p + 4) }); p += 4; }
    else if (wire === 2) {
      const len = readVarint();
      if (p + len > buf.length) throw new Error('eof');
      fields.push({ field, wire, value: buf.slice(p, p + len) }); p += len;
    } else throw new Error('wire' + wire);
  }
  return fields;
}

function tryFields(buf) { try { return readFields(buf); } catch (_) { return null; } }

function isPrintableText(buf) {
  if (!buf.length) return false;
  const s = buf.toString('utf8');
  if (s.includes('�')) return false;
  return !/[\u0000-\u0008\u000E-\u001F]/.test(s);
}

// Every RTF lyric block found anywhere inside `buf`, in file order.
function collectRtf(buf, depth = 0, out = []) {
  if (depth > 14) return out;
  const fields = tryFields(buf);
  if (!fields) return out;
  for (const f of fields) {
    if (f.wire !== 2) continue;
    const s = f.value.toString('utf8');
    if (looksLikeRtf(s)) { const t = rtfToText(s); if (t) out.push(t); continue; }
    collectRtf(f.value, depth + 1, out);
  }
  return out;
}

function firstString(buf) {
  const fields = tryFields(buf) || [];
  for (const f of fields) if (f.wire === 2 && isPrintableText(f.value)) return f.value.toString('utf8');
  return '';
}

function parsePro7(buf, filename) {
  const top = tryFields(buf);
  if (!top) throw new Error('Not a ProPresenter 7 file');
  const nameField = top.find(f => f.field === 3 && f.wire === 2 && isPrintableText(f.value));
  const title = cleanTitle(nameField ? nameField.value.toString('utf8') : '', cleanTitle(path.basename(filename || ''), 'Imported song'));

  // Cues (slides): field 13. Map cue uuid -> its lyric text.
  const cueText = new Map();
  const cueOrder = [];
  for (const f of top) {
    if (f.field !== 13 || f.wire !== 2) continue;
    const cf = tryFields(f.value) || [];
    const uuidMsg = cf.find(x => x.field === 1 && x.wire === 2);
    const uuid = uuidMsg ? firstString(uuidMsg.value) : '';
    const texts = collectRtf(f.value);
    const entry = { uuid, text: texts.join('\n') };
    cueOrder.push(entry);
    if (uuid) cueText.set(uuid, entry);
  }

  // Cue groups (verse / chorus...): field 12 -> { group{ name }, repeated cue uuids }.
  const sections = [];
  const used = new Set();
  for (const f of top) {
    if (f.field !== 12 || f.wire !== 2) continue;
    const gf = tryFields(f.value) || [];
    const groupMsg = gf.find(x => x.field === 1 && x.wire === 2);
    let gName = '';
    if (groupMsg) {
      const inner = tryFields(groupMsg.value) || [];
      const nm = inner.find(x => x.field === 1 && x.wire === 2 && isPrintableText(x.value));
      gName = nm ? nm.value.toString('utf8') : '';
    }
    for (const x of gf.filter(y => y.field === 2 && y.wire === 2)) {
      const uuid = firstString(x.value);
      const cue = cueText.get(uuid);
      if (cue && cue.text && !used.has(cue)) { used.add(cue); sections.push({ type: sectionType(gName), lyrics: cue.text }); }
    }
  }
  // Fallback: anything not reached through a group, or no groups at all.
  for (const cue of cueOrder) if (cue.text && !used.has(cue)) sections.push({ type: 'verse', lyrics: cue.text });
  if (!sections.length) for (const t of collectRtf(buf)) sections.push({ type: 'verse', lyrics: t });
  return { title, author: '', sections };
}

// ---------------------------------------------------------------- entry point
async function parseProPresenterFile(buf, filename) {
  // zip (.proBundle): holds one or more .pro / .pro6 files
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    const JSZip = require('jszip');
    const zip = await JSZip.loadAsync(buf);
    const names = Object.keys(zip.files).filter(n => /\.pro6?$/i.test(n) && !zip.files[n].dir);
    if (!names.length) throw new Error('No song found inside this bundle');
    const songs = [];
    for (const n of names) songs.push(...await parseProPresenterFile(await zip.files[n].async('nodebuffer'), n));
    return songs;
  }
  const head = buf.slice(0, 400).toString('utf8');
  let song;
  if (head.includes('<?xml') || head.includes('<RVPresentationDocument')) song = parsePro6(buf.toString('utf8'), filename);
  else song = parsePro7(buf, filename);
  if (!song.sections.length) throw new Error('No lyrics found in this file');
  return [song];
}

module.exports = { parseProPresenterFile, rtfToText, parsePro6, parsePro7, readFields };
