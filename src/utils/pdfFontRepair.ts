/**
 * Repairs corrupted /ToUnicode CMaps in Identity-H PDFs (common in FastReport.NET,
 * Stimulsoft, Crystal Reports, and some accounting software exports) by reading
 * the embedded TrueType FontFile2's valid `cmap` + `GSUB` tables directly and
 * appending a spec-compliant PDF incremental update before pdf.js extracts text.
 *
 * Healthy PDFs whose /ToUnicode already matches their embedded font are returned
 * untouched with zero modification.
 */

const LATIN1_DECODER = new TextDecoder('latin1');

function bytesToLatin1(bytes: Uint8Array): string {
  // Chunked conversion avoids call-stack overflows on large PDFs
  const CHUNK = 0x8000;
  if (bytes.length <= CHUNK) return LATIN1_DECODER.decode(bytes);
  return LATIN1_DECODER.decode(bytes);
}

function latin1ToBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0xff;
  }
  return out;
}

function readU16BE(data: Uint8Array, off: number): number {
  return (data[off] << 8) | data[off + 1];
}

function readS16BE(data: Uint8Array, off: number): number {
  const v = (data[off] << 8) | data[off + 1];
  return v >= 0x8000 ? v - 0x10000 : v;
}

function readU32BE(data: Uint8Array, off: number): number {
  return (
    ((data[off] << 24) >>> 0) +
    (data[off + 1] << 16) +
    (data[off + 2] << 8) +
    data[off + 3]
  );
}

async function inflateDeflateBytes(compressed: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;

  const tryFormat = async (fmt: 'deflate' | 'deflate-raw'): Promise<Uint8Array | null> => {
    try {
      const ds = new DecompressionStream(fmt);
      const copy = new Uint8Array(compressed.byteLength);
      copy.set(compressed);
      const stream = new Blob([copy]).stream().pipeThrough(ds);
      const buf = await new Response(stream).arrayBuffer();
      return new Uint8Array(buf);
    } catch {
      return null;
    }
  };

  return (await tryFormat('deflate')) ?? (await tryFormat('deflate-raw'));
}

interface PdfObjectSpan {
  dict: string;
  bodyStart: number;
  bodyEnd: number;
}

function findPdfObjectMap(latin: string): Map<number, PdfObjectSpan> {
  const map = new Map<number, PdfObjectSpan>();
  const objHeaderRe = /(?:^|[\r\n])(\d+)\s+0\s+obj\b/g;
  let match: RegExpExecArray | null;

  while ((match = objHeaderRe.exec(latin)) !== null) {
    const id = Number.parseInt(match[1], 10);
    const bodyStart = match.index + match[0].length;
    const endIdx = latin.indexOf('endobj', bodyStart);
    if (endIdx === -1) continue;

    // Only keep dict header portion for quick lookup (skip massive stream payload)
    const streamIdx = latin.indexOf('stream', bodyStart);
    const dictEnd = streamIdx !== -1 && streamIdx < endIdx ? streamIdx : endIdx;
    const dict = latin.slice(bodyStart, dictEnd);

    // Later definitions override earlier ones (supports already-updated PDFs)
    map.set(id, { dict, bodyStart, bodyEnd: endIdx });
    objHeaderRe.lastIndex = endIdx + 6;
  }

  return map;
}

async function extractPdfStreamBytes(
  rawBytes: Uint8Array,
  latin: string,
  span: PdfObjectSpan
): Promise<Uint8Array | null> {
  const streamKeywordIdx = latin.indexOf('stream', span.bodyStart);
  if (streamKeywordIdx === -1 || streamKeywordIdx >= span.bodyEnd) return null;

  let dataStart = streamKeywordIdx + 6;
  if (rawBytes[dataStart] === 0x0d && rawBytes[dataStart + 1] === 0x0a) {
    dataStart += 2;
  } else if (rawBytes[dataStart] === 0x0a || rawBytes[dataStart] === 0x0d) {
    dataStart += 1;
  }

  const endStreamIdx = latin.lastIndexOf('endstream', span.bodyEnd);
  if (endStreamIdx === -1 || endStreamIdx < dataStart) return null;

  let dataEnd = endStreamIdx;
  if (dataEnd > dataStart && rawBytes[dataEnd - 1] === 0x0a) dataEnd--;
  if (dataEnd > dataStart && rawBytes[dataEnd - 1] === 0x0d) dataEnd--;

  const slice = rawBytes.subarray(dataStart, dataEnd);
  if (/\/FlateDecode\b/.test(span.dict)) {
    // Reject multi-filter streams we don't decode
    if (/\/Filter\s*\[/.test(span.dict)) return null;
    return await inflateDeflateBytes(slice);
  }
  if (/\/Filter\b/.test(span.dict)) return null;
  return slice;
}

function parseToUnicodeCmap(bytes: Uint8Array): Map<number, string> {
  const text = bytesToLatin1(bytes);
  const map = new Map<number, string>();

  const bfcharRe = /beginbfchar([\s\S]*?)endbfchar/g;
  let blockMatch: RegExpExecArray | null;
  while ((blockMatch = bfcharRe.exec(text)) !== null) {
    const entryRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let entry: RegExpExecArray | null;
    while ((entry = entryRe.exec(blockMatch[1])) !== null) {
      const gid = Number.parseInt(entry[1], 16);
      const hex = entry[2];
      if (Number.isNaN(gid) || hex.length < 4 || hex.length % 4 !== 0) continue;
      let str = '';
      for (let i = 0; i < hex.length; i += 4) {
        str += String.fromCharCode(Number.parseInt(hex.slice(i, i + 4), 16));
      }
      map.set(gid, str);
    }
  }

  const bfrangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((blockMatch = bfrangeRe.exec(text)) !== null) {
    const lineRe =
      /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    let entry: RegExpExecArray | null;
    while ((entry = lineRe.exec(blockMatch[1])) !== null) {
      const start = Number.parseInt(entry[1], 16);
      const end = Number.parseInt(entry[2], 16);
      const dstStart = Number.parseInt(entry[3], 16);
      if (end < start || end - start > 5000) continue;
      for (let g = start; g <= end; g++) {
        map.set(g, String.fromCharCode(dstStart + (g - start)));
      }
    }
  }

  return map;
}

function normalizeCharForCmap(cp: number): string {
  const ch = String.fromCharCode(cp);
  // Keep multi-character presentation-form ligatures (such as U+FEFB..U+FEFC لا)
  // as a SINGLE presentation-form codepoint so pdf.js does not reverse their
  // constituent letters during visual-to-logical RTL reversal.
  const nfkc = ch.normalize('NFKC');
  if (cp >= 0xfb50 && cp <= 0xfeff && nfkc.length > 1) {
    return ch;
  }
  return nfkc
    .replace(/\u06BE|\u06C1/g, '\u0647') // Heh Doachashmee / Goal -> Persian Heh
    .replace(/\u064A|\u0649/g, '\u06CC') // Arabic Yeh / Alef Maksura -> Persian Yeh
    .replace(/\u0643/g, '\u06A9'); // Arabic Kaf -> Persian Kaf
}

function parseTrueTypeGidToUnicode(ttf: Uint8Array): Map<number, string> | null {
  if (ttf.length < 16) return null;
  const sig = readU32BE(ttf, 0);
  // Only standard TrueType / OpenType sfnt binaries
  if (sig !== 0x00010000 && sig !== 0x4f54544f && sig !== 0x74727565) {
    return null;
  }

  const numTables = readU16BE(ttf, 4);
  if (12 + numTables * 16 > ttf.length) return null;

  const tables = new Map<string, { off: number; len: number }>();
  for (let i = 0; i < numTables; i++) {
    const off = 12 + i * 16;
    const tag = String.fromCharCode(
      ttf[off],
      ttf[off + 1],
      ttf[off + 2],
      ttf[off + 3]
    );
    const tableOff = readU32BE(ttf, off + 8);
    const tableLen = readU32BE(ttf, off + 12);
    if (tableOff + tableLen <= ttf.length) {
      tables.set(tag, { off: tableOff, len: tableLen });
    }
  }

  const cmapTable = tables.get('cmap');
  if (!cmapTable || cmapTable.len < 4) return null;

  const gidToCp = new Map<number, number>();
  const cOff = cmapTable.off;
  const numSubtables = readU16BE(ttf, cOff + 2);

  for (let s = 0; s < numSubtables; s++) {
    const recOff = cOff + 4 + s * 8;
    if (recOff + 8 > ttf.length) break;
    const platformId = readU16BE(ttf, recOff);
    const encodingId = readU16BE(ttf, recOff + 2);
    const subOff = cOff + readU32BE(ttf, recOff + 4);
    if (subOff + 14 > ttf.length) continue;

    const isUnicode =
      (platformId === 3 && (encodingId === 1 || encodingId === 10)) ||
      platformId === 0;
    if (!isUnicode) continue;

    const format = readU16BE(ttf, subOff);
    if (format === 4) {
      const segCount = readU16BE(ttf, subOff + 6) / 2;
      const endCountOff = subOff + 14;
      const startCountOff = endCountOff + segCount * 2 + 2;
      const idDeltaOff = startCountOff + segCount * 2;
      const idRangeOff = idDeltaOff + segCount * 2;
      if (idRangeOff + segCount * 2 > ttf.length) continue;

      for (let k = 0; k < segCount; k++) {
        const endCode = readU16BE(ttf, endCountOff + k * 2);
        const startCode = readU16BE(ttf, startCountOff + k * 2);
        const idDelta = readS16BE(ttf, idDeltaOff + k * 2);
        const rangeOffset = readU16BE(ttf, idRangeOff + k * 2);
        if (startCode === 0xffff) break;

        for (let cp = startCode; cp <= endCode; cp++) {
          let gid: number;
          if (rangeOffset === 0) {
            gid = (cp + idDelta) & 0xffff;
          } else {
            const addr = idRangeOff + k * 2 + rangeOffset + (cp - startCode) * 2;
            if (addr + 2 > ttf.length) break;
            gid = readU16BE(ttf, addr);
            if (gid !== 0) gid = (gid + idDelta) & 0xffff;
          }
          if (gid === 0) continue;

          const prev = gidToCp.get(gid);
          const isPres = cp >= 0xfb50 && cp <= 0xfeff;
          const prevIsPres = prev !== undefined && prev >= 0xfb50 && prev <= 0xfeff;
          // Prefer canonical Unicode over presentation form if both map to the same GID
          if (prev === undefined || (prevIsPres && !isPres)) {
            gidToCp.set(gid, cp);
          }
        }
      }
    }
  }

  if (gidToCp.size === 0) return null;

  const gidToStr = new Map<number, string>();
  for (const [gid, cp] of gidToCp) {
    gidToStr.set(gid, normalizeCharForCmap(cp));
  }

  // Invert GSUB SingleSubst (type 1) & LigatureSubst (type 4) so shaped
  // contextual Arabic/Persian glyph IDs map back to their real Unicode text.
  const gsubTable = tables.get('GSUB');
  if (gsubTable && gsubTable.len >= 10) {
    const gOff = gsubTable.off;
    const lookupListOff = gOff + readU16BE(ttf, gOff + 8);
    if (lookupListOff + 2 <= ttf.length) {
      const lookupCount = readU16BE(ttf, lookupListOff);

      const readCoverage = (covOff: number): number[] => {
        if (covOff + 4 > ttf.length) return [];
        const fmt = readU16BE(ttf, covOff);
        const out: number[] = [];
        if (fmt === 1) {
          const cnt = readU16BE(ttf, covOff + 2);
          for (let i = 0; i < cnt && covOff + 4 + i * 2 + 2 <= ttf.length; i++) {
            out.push(readU16BE(ttf, covOff + 4 + i * 2));
          }
        } else if (fmt === 2) {
          const cnt = readU16BE(ttf, covOff + 2);
          for (let i = 0; i < cnt && covOff + 4 + i * 6 + 6 <= ttf.length; i++) {
            const s = readU16BE(ttf, covOff + 4 + i * 6);
            const e = readU16BE(ttf, covOff + 6 + i * 6);
            if (e >= s && e - s < 2000) {
              for (let g = s; g <= e; g++) out.push(g);
            }
          }
        }
        return out;
      };

      for (let pass = 0; pass < 3; pass++) {
        let added = 0;
        for (let l = 0; l < lookupCount; l++) {
          const lRefOff = lookupListOff + 2 + l * 2;
          if (lRefOff + 2 > ttf.length) break;
          const lOff = lookupListOff + readU16BE(ttf, lRefOff);
          if (lOff + 6 > ttf.length) continue;
          const lType = readU16BE(ttf, lOff);
          const subCount = readU16BE(ttf, lOff + 4);

          for (let si = 0; si < subCount; si++) {
            const sRefOff = lOff + 6 + si * 2;
            if (sRefOff + 2 > ttf.length) break;
            let sOff = lOff + readU16BE(ttf, sRefOff);
            if (sOff + 8 > ttf.length) continue;
            let type = lType;

            if (type === 7) {
              type = readU16BE(ttf, sOff + 2);
              sOff += readU32BE(ttf, sOff + 4);
              if (sOff + 6 > ttf.length) continue;
            }

            if (type === 1) {
              const fmt = readU16BE(ttf, sOff);
              const cov = readCoverage(sOff + readU16BE(ttf, sOff + 2));
              if (fmt === 1) {
                const delta = readS16BE(ttf, sOff + 4);
                for (const inG of cov) {
                  const outG = (inG + delta) & 0xffff;
                  const srcStr = gidToStr.get(inG);
                  if (srcStr && !gidToStr.has(outG)) {
                    gidToStr.set(outG, srcStr);
                    added++;
                  }
                }
              } else if (fmt === 2) {
                const cnt = readU16BE(ttf, sOff + 4);
                for (let i = 0; i < cnt && i < cov.length; i++) {
                  const gAddr = sOff + 6 + i * 2;
                  if (gAddr + 2 > ttf.length) break;
                  const outG = readU16BE(ttf, gAddr);
                  const srcStr = gidToStr.get(cov[i]);
                  if (srcStr && !gidToStr.has(outG)) {
                    gidToStr.set(outG, srcStr);
                    added++;
                  }
                }
              }
            } else if (type === 4) {
              const cov = readCoverage(sOff + readU16BE(ttf, sOff + 2));
              const setCnt = readU16BE(ttf, sOff + 4);
              for (let i = 0; i < setCnt && i < cov.length; i++) {
                const firstStr = gidToStr.get(cov[i]);
                if (!firstStr) continue;
                const setRefOff = sOff + 6 + i * 2;
                if (setRefOff + 2 > ttf.length) break;
                const setOff = sOff + readU16BE(ttf, setRefOff);
                if (setOff + 2 > ttf.length) continue;
                const ligCnt = readU16BE(ttf, setOff);

                for (let j = 0; j < ligCnt; j++) {
                  const ligRefOff = setOff + 2 + j * 2;
                  if (ligRefOff + 2 > ttf.length) break;
                  const ligOff = setOff + readU16BE(ttf, ligRefOff);
                  if (ligOff + 4 > ttf.length) continue;
                  const ligG = readU16BE(ttf, ligOff);
                  const compCnt = readU16BE(ttf, ligOff + 2);
                  let str = firstStr;
                  let ok = true;
                  for (let c = 1; c < compCnt; c++) {
                    const compAddr = ligOff + 4 + (c - 1) * 2;
                    if (compAddr + 2 > ttf.length) {
                      ok = false;
                      break;
                    }
                    const cs = gidToStr.get(readU16BE(ttf, compAddr));
                    if (!cs) {
                      ok = false;
                      break;
                    }
                    str += cs;
                  }
                  if (ok && !gidToStr.has(ligG)) {
                    gidToStr.set(ligG, str);
                    added++;
                  }
                }
              }
            }
          }
        }
        if (added === 0) break;
      }
    }
  }

  return gidToStr;
}

function isAsciiDigitOrLetter(s: string): boolean {
  return s.length === 1 && /^[A-Za-z0-9]$/.test(s);
}

function compareNorm(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/\u06BE|\u06C1/g, '\u0647')
    .replace(/\u064A|\u0649/g, '\u06CC')
    .replace(/\u0643/g, '\u06A9');
}

function isToUnicodeCorrupted(
  tuMap: Map<number, string>,
  gidToStr: Map<number, string>
): boolean {
  let overlap = 0;
  let disagree = 0;
  let asciiDisagree = 0;

  for (const [gid, oldStr] of tuMap) {
    const newStr = gidToStr.get(gid);
    if (!newStr) continue;
    overlap++;

    const normOld = compareNorm(oldStr);
    const normNew = compareNorm(newStr);
    if (normOld !== normNew) {
      disagree++;
      if (isAsciiDigitOrLetter(normNew)) {
        asciiDisagree++;
      }
    }
  }

  if (overlap < 6) return false;
  return asciiDisagree >= 1 || disagree / overlap >= 0.15;
}

function buildToUnicodeCmapStream(
  gidToStr: Map<number, string>,
  gids: number[]
): string {
  const entries: string[] = [];
  for (const gid of gids) {
    const s = gidToStr.get(gid);
    if (!s) continue;
    let utf16Hex = '';
    for (let i = 0; i < s.length; i++) {
      utf16Hex += s.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
    }
    if (!utf16Hex) continue;
    entries.push(
      `<${gid.toString(16).toUpperCase().padStart(4, '0')}> <${utf16Hex}>`
    );
  }

  const chunks: string[] = [];
  for (let i = 0; i < entries.length; i += 100) {
    const slice = entries.slice(i, i + 100);
    chunks.push(`${slice.length} beginbfchar\n${slice.join('\n')}\nendbfchar`);
  }

  return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Repaired-ToUnicode def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
${chunks.join('\n')}
endcmap
CMapName currentdict /CMap defineresource pop
end
end
`;
}

/**
 * Inspects a PDF buffer and repairs any corrupted Identity-H /ToUnicode CMaps
 * using the embedded TrueType FontFile2 `cmap` + `GSUB` tables.
 *
 * Returns the original buffer reference if no repair is needed or possible.
 */
export async function repairBrokenPdfToUnicode(
  input: ArrayBuffer
): Promise<{ data: Uint8Array; repairedFontCount: number }> {
  const rawBytes = new Uint8Array(input);
  try {
    // Quick bail-out for PDFs that don't use Identity-H CID fonts
    const latin = bytesToLatin1(rawBytes);
    if (!latin.includes('/Identity-H') || !latin.includes('/FontFile2')) {
      return { data: rawBytes, repairedFontCount: 0 };
    }

    // Only apply incremental updates to classic xref-table PDFs
    const tail = latin.slice(-1024);
    const startXrefMatch = /startxref\s+(\d+)/.exec(tail);
    if (!startXrefMatch) {
      return { data: rawBytes, repairedFontCount: 0 };
    }
    const prevXrefOffset = Number.parseInt(startXrefMatch[1], 10);
    const xrefHeader = latin.slice(prevXrefOffset, prevXrefOffset + 10);
    if (!xrefHeader.startsWith('xref')) {
      return { data: rawBytes, repairedFontCount: 0 };
    }

    const sizeMatch = /\/Size\s+(\d+)/.exec(tail);
    const rootMatch = /\/Root\s+(\d+\s+\d+\s+R)/.exec(tail);
    if (!sizeMatch || !rootMatch) {
      return { data: rawBytes, repairedFontCount: 0 };
    }

    const objects = findPdfObjectMap(latin);
    const patches = new Map<number, string>();
    const checkedTuIds = new Set<number>();
    const ttfCache = new Map<number, Map<number, string> | null>();

    for (const span of objects.values()) {
      const d = span.dict;
      if (
        !/\/Subtype\s*\/Type0\b/.test(d) ||
        !/\/Encoding\s*\/Identity-H\b/.test(d)
      ) {
        continue;
      }

      const tuMatch = /\/ToUnicode\s+(\d+)\s+0\s+R/.exec(d);
      const descMatch = /\/DescendantFonts\s*\[\s*(\d+)\s+0\s+R/.exec(d);
      if (!tuMatch || !descMatch) continue;

      const tuId = Number.parseInt(tuMatch[1], 10);
      const descId = Number.parseInt(descMatch[1], 10);
      if (checkedTuIds.has(tuId)) continue;
      checkedTuIds.add(tuId);

      const descSpan = objects.get(descId);
      if (!descSpan) continue;
      const fdMatch = /\/FontDescriptor\s+(\d+)\s+0\s+R/.exec(descSpan.dict);
      if (!fdMatch) continue;

      const fdSpan = objects.get(Number.parseInt(fdMatch[1], 10));
      if (!fdSpan) continue;
      const ffMatch = /\/FontFile2\s+(\d+)\s+0\s+R/.exec(fdSpan.dict);
      if (!ffMatch) continue;
      const ffId = Number.parseInt(ffMatch[1], 10);

      const tuSpan = objects.get(tuId);
      const ffSpan = objects.get(ffId);
      if (!tuSpan || !ffSpan) continue;

      const tuBytes = await extractPdfStreamBytes(rawBytes, latin, tuSpan);
      if (!tuBytes) continue;
      const tuMap = parseToUnicodeCmap(tuBytes);
      if (tuMap.size === 0) continue;

      let gidToStr = ttfCache.get(ffId);
      if (gidToStr === undefined) {
        const ffBytes = await extractPdfStreamBytes(rawBytes, latin, ffSpan);
        gidToStr = ffBytes ? parseTrueTypeGidToUnicode(ffBytes) : null;
        ttfCache.set(ffId, gidToStr);
      }
      if (!gidToStr) continue;

      if (!isToUnicodeCorrupted(tuMap, gidToStr)) continue;

      const gids = Array.from(
        new Set<number>([...tuMap.keys(), ...gidToStr.keys()])
      ).sort((a, b) => a - b);

      patches.set(tuId, buildToUnicodeCmapStream(gidToStr, gids));
    }

    if (patches.size === 0) {
      return { data: rawBytes, repairedFontCount: 0 };
    }

    // Build a valid PDF incremental update overriding only the broken ToUnicode objects
    const chunks: Uint8Array[] = [rawBytes, latin1ToBytes('\n')];
    let offset = rawBytes.length + 1;
    const xrefEntries: Array<{ objId: number; offset: number }> = [];

    for (const [objId, cmapStr] of patches) {
      const objStr = `${objId} 0 obj\n<< /Length ${cmapStr.length} >>\nstream\n${cmapStr}endstream\nendobj\n`;
      const objBytes = latin1ToBytes(objStr);
      xrefEntries.push({ objId, offset });
      chunks.push(objBytes);
      offset += objBytes.length;
    }

    xrefEntries.sort((a, b) => a.objId - b.objId);
    const xrefOffset = offset;
    let xref = 'xref\n0 1\n0000000000 65535 f \n';
    for (const entry of xrefEntries) {
      xref += `${entry.objId} 1\n${String(entry.offset).padStart(10, '0')} 00000 n \n`;
    }
    const trailer = `trailer\n<< /Size ${sizeMatch[1]} /Root ${rootMatch[1]} /Prev ${prevXrefOffset} >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    chunks.push(latin1ToBytes(xref + trailer));

    const totalLen = chunks.reduce((sum, c) => sum + c.length, 0);
    const merged = new Uint8Array(totalLen);
    let pos = 0;
    for (const c of chunks) {
      merged.set(c, pos);
      pos += c.length;
    }

    return { data: merged, repairedFontCount: patches.size };
  } catch {
    return { data: rawBytes, repairedFontCount: 0 };
  }
}
