const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const ROMAN_MAP = {
  I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10,
  XI: 11, XII: 12, XIII: 13, XIV: 14, XV: 15, XVI: 16, XVII: 17, XVIII: 18, XIX: 19, XX: 20,
  XXI: 21, XXII: 22, XXIII: 23, XXIV: 24, XXV: 25, XXVI: 26, XXVII: 27, XXVIII: 28, XXIX: 29, XXX: 30
};

// Palette "Master Impaginato" (Istologia & Diritto Internazionale)
const PALETTE = {
  font: 'Segoe UI',
  docTitle: '0F172A',      // Deep Midnight Slate
  docSubtitle: '1E40AF',   // Royal Blue
  headerRule: '1E40AF',    // 3.5px solid Royal Blue
  bannerBg: '1E40AF',      // Royal Cobalt Banner Fill
  bannerTitle: 'FFFFFF',   // Pure White
  bannerSub: 'E0E7FF',     // Soft Ice-White
  subBannerBg: 'DBEAFE',   // Soft Cobalt Tint (for A) LIMITI...)
  subBannerBar: '1E40AF',
  subBannerText: '1E3A8A',
  h2Text: '1E40AF',        // Royal Blue H2
  h2LeftBar: '2563EB',     // Cobalt Vertical Pill
  h2BottomRule: 'CBD5E1',  // Light Slate Divider
  h3Text: '0F172A',        // Deep Slate H3
  h3Num: '1E40AF',         // Royal Blue Number Prefix
  bodyText: '000000',      // Nero puro per il corpo del testo
  bodyBold: '000000',      // Nero puro anche per i grassetti del corpo
  accentBold: '1E3A8A',    // Royal Navy Accent Bold
  bulletColor: '2563EB',   // Cobalt Bullet Marker
  tocBg: 'EFF6FF',         // Soft Ice-Blue TOC Card
  tocBar: '2563EB',        // Thick Left Cobalt Bar
  tocDivider: 'BFDBFE',    // Subtle Chapter Divider in TOC
  tocL1: '1E40AF',
  tocL2: '1E3A8A',
  tocL3: '334155',
  tocNote: '475569',
  calloutKeyBg: 'EFF6FF',
  calloutKeyBar: '2563EB',
  calloutKeyText: '1E3A8A',
  calloutKeyBold: '1E40AF',
  calloutNoteBg: 'F0FDF4',
  calloutNoteBar: '16A34A',
  calloutNoteText: '14532D',
  calloutNoteBold: '15803D',
  calloutImpBg: 'FEFCE8',
  calloutImpBar: 'EAB308',
  calloutImpText: '713F12',
  calloutImpBold: 'A16207',
  tableHeaderBg: '1E40AF',
  tableHeaderText: 'FFFFFF',
  tableAltBg: 'F8FAFC',
  tableBorder: 'CBD5E1',
  footerText: '64748B'
};

function escapeXml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function unescapeXml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

/**
 * Extracts all top-level <w:p> ranges (start/end char offsets in xml) inside <w:body>,
 * plus top-level <w:tbl> ranges. Avoids nested <w:p> inside tables/textboxes when indexing top-level paragraphs,
 * OR matches //w:p order. Note: PowerShell SelectNodes("//w:p") selects ALL <w:p> in document order!
 * So we scan ALL <w:p> elements in document order (handling nesting cleanly) to stay 100% index-compatible.
 */
function findContainerRanges(xml) {
  const containers = [];
  const re = /<w:(tbl|txbxContent)\b[\s\S]*?<\/w:\1>/g;
  let m;
  while ((m = re.exec(xml)) !== null) {
    containers.push({ start: m.index, end: m.index + m[0].length });
  }
  return containers;
}

function findAllParagraphRanges(xml) {
  const containers = findContainerRanges(xml);
  const ranges = [];
  const stack = [];
  const tokenRe = /<w:p(?=[ >\/])[^>]*>|<\/w:p>/g;
  let m;
  while ((m = tokenRe.exec(xml)) !== null) {
    const tok = m[0];
    if (tok.startsWith('</w:p>')) {
      if (stack.length > 0) {
        const start = stack.pop();
        if (stack.length === 0) {
          const end = m.index + tok.length;
          const inContainer = containers.some(c => start >= c.start && end <= c.end);
          ranges.push({ start, end, inContainer });
        }
      }
    } else if (tok.endsWith('/>')) {
      if (stack.length === 0) {
        const start = m.index;
        const end = m.index + tok.length;
        const inContainer = containers.some(c => start >= c.start && end <= c.end);
        ranges.push({ start, end, inContainer });
      }
    } else {
      stack.push(m.index);
    }
  }
  return ranges;
}

function getParagraphPlainText(pXml) {
  const tMatches = pXml.match(/<w:t(?=[ >])[^>]*>([\s\S]*?)<\/w:t>/g);
  if (!tMatches) return '';
  let out = '';
  for (const tm of tMatches) {
    const inner = tm.replace(/^<w:t[^>]*>/, '').replace(/<\/w:t>$/, '');
    out += unescapeXml(inner);
  }
  return out;
}

function hasComplexInlineContent(pXml) {
  return /<w:(drawing|pict|object|fldSimple|instrText|fldChar|footnoteReference|endnoteReference)\b|<m:oMath/.test(pXml);
}

function extractPPr(pXml) {
  const m = pXml.match(/<w:pPr(?=[ >])[^>]*>[\s\S]*?<\/w:pPr>|<w:pPr\s*\/>/);
  return m ? m[0] : '';
}

function extractShadingFill(pPrXml) {
  if (!pPrXml) return null;
  const m = pPrXml.match(/<w:shd\b[^>]*\bw:fill="([^"]+)"/i);
  if (!m) return null;
  const v = m[1].toUpperCase();
  return (v === 'AUTO' || v === 'FFFFFF') ? null : v;
}

function extractNumPr(pPrXml) {
  if (!pPrXml) return '';
  const m = pPrXml.match(/<w:numPr>[\s\S]*?<\/w:numPr>/);
  if (!m) return '';
  if (/<w:numId\s+w:val="0"\s*\/>/.test(m[0])) return '';
  return m[0];
}

function extractSectPr(pPrXml) {
  if (!pPrXml) return '';
  const m = pPrXml.match(/<w:sectPr[\s\S]*?<\/w:sectPr>/);
  return m ? m[0] : '';
}

function extractBookmarks(pXml) {
  const starts = pXml.match(/<w:bookmarkStart\b[^>]*\/>/g) || [];
  const ends = pXml.match(/<w:bookmarkEnd\b[^>]*\/>/g) || [];
  return { starts, ends };
}

/**
 * Builds <w:rPr> in strict ECMA-376 CT_RPr order:
 * rFonts -> b -> bCs -> i -> iCs -> color -> sz -> szCs -> u -> vertAlign
 */
function buildRPr({
  font = PALETTE.font,
  bold = false,
  italic = false,
  color = PALETTE.bodyText,
  sz = '20',
  underline = false,
  vertAlign = null
} = {}) {
  let xml = '<w:rPr>';
  if (font) {
    xml += `<w:rFonts w:ascii="${font}" w:eastAsia="${font}" w:hAnsi="${font}" w:cs="${font}"/>`;
  }
  if (bold) xml += '<w:b/><w:bCs/>';
  if (italic) xml += '<w:i/><w:iCs/>';
  if (color) xml += `<w:color w:val="${color}"/>`;
  if (sz) xml += `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`;
  if (underline) xml += '<w:u w:val="single"/>';
  if (vertAlign) xml += `<w:vertAlign w:val="${vertAlign}"/>`;
  xml += '</w:rPr>';
  return xml;
}

function buildRun(text, opts = {}) {
  if (!text) return '';
  const escaped = escapeXml(text);
  const preserve = /^\s|\s$|\s{2,}/.test(text) ? ' xml:space="preserve"' : '';
  return `<w:r>${buildRPr(opts)}<w:t${preserve}>${escaped}</w:t></w:r>`;
}

/**
 * Builds <w:pPr> in strict ECMA-376 CT_PPr order:
 * pStyle -> keepNext -> keepLines -> pageBreakBefore -> widowControl -> numPr -> pBdr -> shd -> spacing -> ind -> jc -> outlineLvl -> sectPr
 */
function buildPPr({
  keepNext = false,
  keepLines = false,
  pageBreakBefore = false,
  numPrXml = '',
  borders = null, // { top, left, bottom, right } each { val, sz, space, color }
  shdFill = null,
  before = '0',
  after = '105',
  line = '276',
  lineRule = 'auto',
  indLeft = null,
  indRight = null,
  indHanging = null,
  jc = 'both',
  outlineLvl = null,
  sectPrXml = ''
} = {}) {
  let xml = '<w:pPr>';
  if (keepNext) xml += '<w:keepNext/>';
  if (keepLines) xml += '<w:keepLines/>';
  if (pageBreakBefore) xml += '<w:pageBreakBefore/>';
  xml += '<w:widowControl/>';
  if (numPrXml) xml += numPrXml;

  if (borders && (borders.top || borders.left || borders.bottom || borders.right)) {
    xml += '<w:pBdr>';
    for (const side of ['top', 'left', 'bottom', 'right']) {
      const b = borders[side];
      if (b) {
        xml += `<w:${side} w:val="${b.val || 'single'}" w:sz="${b.sz || '6'}" w:space="${b.space || '6'}" w:color="${b.color || 'CBD5E1'}"/>`;
      }
    }
    xml += '</w:pBdr>';
  }

  if (shdFill) {
    xml += `<w:shd w:val="clear" w:color="auto" w:fill="${shdFill}"/>`;
  }

  xml += `<w:spacing w:before="${before}" w:after="${after}" w:line="${line}" w:lineRule="${lineRule}"/>`;

  if (indLeft !== null || indRight !== null || indHanging !== null) {
    let attrs = '';
    if (indLeft !== null) attrs += ` w:left="${indLeft}"`;
    if (indRight !== null) attrs += ` w:right="${indRight}"`;
    if (indHanging !== null) attrs += ` w:hanging="${indHanging}"`;
    xml += `<w:ind${attrs}/>`;
  }

  if (jc) {
    xml += `<w:jc w:val="${jc}"/>`;
  }

  if (outlineLvl !== null && outlineLvl !== undefined) {
    xml += `<w:outlineLvl w:val="${outlineLvl}"/>`;
  }

  if (sectPrXml) {
    xml += sectPrXml;
  }

  xml += '</w:pPr>';
  return xml;
}

/**
 * Parses markdown inline (**bold**, *italic*, ***bold-italic***) into OpenXML <w:r> runs,
 * plus optional leading sub-number ("1.1 ") or bullet ("• ") styling.
 */
function buildMarkdownRuns(rawText, {
  font = PALETTE.font,
  baseColor = PALETTE.bodyText,
  boldColor = PALETTE.bodyBold,
  sz = '20',
  baseBold = false,
  baseItalic = false,
  highlightLeadingSubNum = false,
  bulletPrefix = null
} = {}) {
  let text = String(rawText || '').replace(/\r\n/g, ' ').replace(/\n/g, ' ');
  if (!text.trim()) return '';

  let prefixXml = '';

  if (bulletPrefix) {
    prefixXml += buildRun(bulletPrefix, {
      font,
      bold: true,
      color: PALETTE.bulletColor,
      sz
    });
  } else if (highlightLeadingSubNum) {
    const cleanCheck = text.replace(/^\*+/, '');
    const mNum = cleanCheck.match(/^(\d{1,2}\.\d{1,2}(?:\.\d{1,2})?(?:\s*-?\s*bis|\s*-?\s*ter)?\.?)\s+/i);
    if (mNum) {
      // Strip matching prefix even if wrapped in **1.1** or **1.1 ...**
      const bareNum = mNum[1];
      const wrappedRe = new RegExp(`^\\*\\*${bareNum.replace(/\./g, '\\.')}\\*\\*\\s+`);
      const plainRe = new RegExp(`^${bareNum.replace(/\./g, '\\.')}\\s+`);
      if (wrappedRe.test(text)) {
        text = text.replace(wrappedRe, '');
        prefixXml += buildRun(bareNum + ' ', { font, bold: true, color: PALETTE.h3Num, sz });
      } else if (plainRe.test(text)) {
        text = text.replace(plainRe, '');
        prefixXml += buildRun(bareNum + ' ', { font, bold: true, color: PALETTE.h3Num, sz });
      }
    }
  }

  // Split by ***...***, **...**, *...*
  const tokenRegex = /(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*\s][^*]*?\*)/g;
  const parts = text.split(tokenRegex);
  let xml = prefixXml;

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('***') && part.endsWith('***') && part.length > 6) {
      const inner = part.slice(3, -3).replace(/\*/g, '');
      xml += buildRun(inner, { font, bold: true, italic: true, color: boldColor, sz });
    } else if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      const inner = part.slice(2, -2);
      const subParts = inner.split(/(\*[^*]+\*)/g);
      for (const sp of subParts) {
        if (!sp) continue;
        if (sp.startsWith('*') && sp.endsWith('*') && sp.length > 2) {
          xml += buildRun(sp.slice(1, -1).replace(/\*/g, ''), { font, bold: true, italic: true, color: boldColor, sz });
        } else {
          xml += buildRun(sp.replace(/\*/g, ''), { font, bold: true, italic: baseItalic, color: boldColor, sz });
        }
      }
    } else if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      xml += buildRun(part.slice(1, -1).replace(/\*/g, ''), { font, bold: baseBold, italic: true, color: baseBold ? boldColor : baseColor, sz });
    } else {
      // Clean any stray unclosed ** markers
      const cleaned = part.replace(/\*\*/g, '');
      if (cleaned) {
        xml += buildRun(cleaned, { font, bold: baseBold, italic: baseItalic, color: baseBold ? boldColor : baseColor, sz });
      }
    }
  }

  return xml;
}

/**
 * Extracts existing inline formatting from a <w:p> into markdown-like text (**bold**, *italic*)
 * so we preserve 100% of existing bolds and italics even on paragraphs not sent to AI!
 */
function paragraphRunsToMarkdown(pXml) {
  const runMatches = pXml.match(/<w:r(?=[ >])[^>]*>[\s\S]*?<\/w:r>/g);
  if (!runMatches) return getParagraphPlainText(pXml);

  const segments = [];
  for (const rXml of runMatches) {
    const tMatches = rXml.match(/<w:t(?=[ >])[^>]*>([\s\S]*?)<\/w:t>/g);
    let txt = '';
    if (tMatches) {
      txt = tMatches.map(tm => unescapeXml(tm.replace(/^<w:t[^>]*>/, '').replace(/<\/w:t>$/, ''))).join('');
    }
    if (/<w:tab\b/.test(rXml)) txt += ' ';
    if (!txt) continue;

    const rPrMatch = rXml.match(/<w:rPr>[\s\S]*?<\/w:rPr>/);
    const rPr = rPrMatch ? rPrMatch[0] : '';
    const isBold = /<w:b(?:\s*\/>|\s+w:val="(?:true|1)"\s*\/>|>)/.test(rPr) && !/<w:b\s+w:val="(?:false|0)"/.test(rPr);
    const isItalic = /<w:i(?:\s*\/>|\s+w:val="(?:true|1)"\s*\/>|>)/.test(rPr) && !/<w:i\s+w:val="(?:false|0)"/.test(rPr);

    if (segments.length > 0 && segments[segments.length - 1].b === isBold && segments[segments.length - 1].i === isItalic) {
      segments[segments.length - 1].t += txt;
    } else {
      segments.push({ t: txt, b: isBold, i: isItalic });
    }
  }

  // If the ENTIRE paragraph is bold (like an old heading), don't wrap the whole thing in ** if caller handles heading bold
  const nonWs = segments.filter(s => s.t.trim().length > 0);
  const allBold = nonWs.length > 0 && nonWs.every(s => s.b);

  let out = '';
  for (const seg of segments) {
    const m = seg.t.match(/^(\s*)([\s\S]*?)(\s*)$/);
    const lead = m ? m[1] : '';
    const core = m ? m[2] : seg.t;
    const trail = m ? m[3] : '';
    if (!core) {
      out += seg.t;
      continue;
    }
    const useB = seg.b && !allBold;
    const useI = seg.i;
    if (useB && useI) out += `${lead}***${core}***${trail}`;
    else if (useB) out += `${lead}**${core}**${trail}`;
    else if (useI) out += `${lead}*${core}*${trail}`;
    else out += seg.t;
  }
  return out;
}

/**
 * Dynamically detects TOC start and Body start for ANY .docx document!
 */
function detectDocumentRegions(paragraphs) {
  let tocStartIndex = -1;
  let bodyStartIndex = 0;

  // 1. Look for TOC header ("INDICE", "SOMMARIO", "INDICE SOMMARIO...") within first 80 paragraphs
  for (let i = 0; i < Math.min(80, paragraphs.length); i++) {
    const t = paragraphs[i].plain.trim();
    if (/^(INDICE(\s+GENERALE|\s+SOMMARIO(\s+INTERATTIVO)?)?|SOMMARIO)(\s*$|\s*Clicca su\b)/i.test(t)) {
      tocStartIndex = i;
      break;
    }
  }

  if (tocStartIndex !== -1) {
    // Find last hyperlink in TOC region (if hyperlinks exist)
    let lastHlIdx = -1;
    for (let i = tocStartIndex + 1; i < paragraphs.length; i++) {
      if (/<w:hyperlink\b/.test(paragraphs[i].xml)) {
        lastHlIdx = i;
      } else if (lastHlIdx !== -1 && (i - lastHlIdx) > 60) {
        // Look ahead stopped finding links for a long stretch (e.g. partial TOC with unlinked trailing chapters);
        // So we must ALSO check where the body headings restart!
      }
    }

    // Reliable body start detection after TOC:
    // In a TOC, Chapter I / Cap. 1 / Parte Prima / Introduzione appears near tocStartIndex + 1..5,
    // and then AFTER all TOC items, Chapter I / Cap. 1 / Cap. I / Introduzione / Parte Prima appears AGAIN as the start of the body!
    let seenFirstCapInToc = false;
    let foundBodyStart = -1;
    for (let i = tocStartIndex + 1; i < paragraphs.length; i++) {
      const t = paragraphs[i].plain.trim();
      if (!t) continue;
      const isStartMarker =
        /^(CAP\.?\s*(1|I)\b|CAPITOLO\s*(1|I|PRIMO)\b|PARTE\s*(1|I|PRIMA)\b|INTRODUZIONE$)/i.test(t) &&
        !/\d{2,}\s*$/.test(t); // TOC lines often end with page numbers, body headings don't

      if (isStartMarker) {
        if (i <= tocStartIndex + 8 && !seenFirstCapInToc) {
          seenFirstCapInToc = true;
          continue;
        }
        if (i > tocStartIndex + 8) {
          // Check if preceded by "SEZIONE I" right above it
          if (i > tocStartIndex + 9) {
            const prevT = paragraphs[i - 1].plain.trim();
            if (/^SEZIONE\s+(1|I|PRIMA)\b/i.test(prevT)) {
              foundBodyStart = i - 1;
              break;
            }
          }
          foundBodyStart = i;
          break;
        }
      }
    }

    if (foundBodyStart !== -1) {
      bodyStartIndex = foundBodyStart;
    } else if (lastHlIdx !== -1) {
      bodyStartIndex = lastHlIdx + 1;
    } else {
      bodyStartIndex = tocStartIndex + 1;
    }
  } else {
    // Document has NO TOC: find cover title lines at the very top (first 1-3 short non-empty lines)
    const nonEmptyTop = [];
    for (let i = 0; i < Math.min(25, paragraphs.length); i++) {
      const t = paragraphs[i].plain.trim();
      if (t) nonEmptyTop.push({ idx: i, text: t });
      if (nonEmptyTop.length >= 3) break;
    }
    if (nonEmptyTop.length > 0 && nonEmptyTop[0].text.length < 100 && !/^(CAP|1\.|INTRODUZIONE)/i.test(nonEmptyTop[0].text)) {
      bodyStartIndex = nonEmptyTop[0].idx + 1;
      if (nonEmptyTop.length >= 2 && nonEmptyTop[1].idx <= nonEmptyTop[0].idx + 3 && nonEmptyTop[1].text.length < 90 && !/^(CAP|PARTE|SEZIONE|INTRODUZIONE|\d+\.)/i.test(nonEmptyTop[1].text)) {
        bodyStartIndex = nonEmptyTop[1].idx + 1;
      }
    } else {
      bodyStartIndex = 0;
    }
  }

  return { tocStartIndex, bodyStartIndex };
}

/**
 * Classifies a body paragraph into the Master Impaginato visual system,
 * combining AI-assigned styleType (if provided) + structural detection + preserved callout state.
 */
function classifyBodyParagraph(paragraphs, i, bodyStartIndex, aiStyleMap) {
  const p = paragraphs[i];
  const t = p.plain.trim();
  if (!t) return { kind: 'empty' };

  const aiStyle = aiStyleMap.get(i);
  const prevShd = extractShadingFill(extractPPr(p.xml));
  const numPr = extractNumPr(extractPPr(p.xml));

  // 1. Check multi-line Chapter / Section Banner patterns first
  const isChapterOrPartLine =
    (/^(CAP\.|CAPITOLO|PARTE|SEZIONE)\s+([IVXLCDM0-9]+|PRIMA|SECONDA|TERZA|QUARTA|QUINTA|SESTA|SETTIMA|OTTAVA|UNICA)\b/i.test(t) && t.length < 160) ||
    /^INTRODUZIONE$/i.test(t);

  if (isChapterOrPartLine || aiStyle === 'level1_banner') {
    return { kind: 'banner_primary' };
  }

  // Check if previous non-empty paragraph (within 1-2 lines) was a bare CAP. / CAPITOLO / SEZIONE / PARTE label,
  // making THIS short uppercase/title line its subtitle inside the SAME Royal Blue Hero Banner!
  for (let back = 1; back <= 2; back++) {
    if (i - back < bodyStartIndex) break;
    const prevT = paragraphs[i - back].plain.trim();
    if (!prevT) continue;
    const prevIsBareLabel = /^(CAP\.|CAPITOLO|PARTE|SEZIONE)\s+([IVXLCDM0-9]+|PRIMA|SECONDA|TERZA|QUARTA|QUINTA|SESTA|SETTIMA|OTTAVA)\s*$/i.test(prevT);
    if (prevIsBareLabel && t.length < 150 && !/^\d+\./.test(t)) {
      return { kind: 'banner_subtitle' };
    }
    break;
  }

  // 2. Macro lettered sub-part divider: "A) LIMITI TEMPORALI", "B) LIMITI SPAZIALI"
  if (/^[A-Z]\)\s+[A-ZÀÈÉÌÒÙ\s,'’-]{4,90}$/.test(t)) {
    return { kind: 'subpart_banner' };
  }

  // 3. Main numbered section heading (H2): "1. Teorie della pena...", "3. (Segue): (b) le pene detentive"
  const isH2Pattern =
    /^\d{1,3}\.\s+\S/.test(t) &&
    !/^\d+\.\d+/.test(t) &&
    t.length < 185 &&
    !numPr &&
    // Exclude multi-sentence body paragraphs unless it's "(Segue):" or legal citation "art. 2 co. 5 c.p."
    (!/\.\s+[A-ZÀÈÉÌÒÙ]/.test(t.replace(/^\d{1,3}\.\s+/, '').replace(/\b(art|artt|co|c\.p|c\.p\.p|cost|d\.lgs|l|sez|lett|n)\./gi, '$1'))) ;

  if (isH2Pattern || aiStyle === 'level2_banner' || aiStyle === 'level2_heading') {
    return { kind: 'h2' };
  }

  // 4. Sub-section heading (H3): "2.2 La secolarizzazione...", "3.1.1 Ambito applicativo", "DA APPUNTI:", "DA MANUALE:"
  const isDaTag = /^DA\s+(APPUNTI|MANUALE)\s*:?\s*$/i.test(t);
  const isSubNumHeading =
    /^\d{1,2}\.\d{1,2}(?:\.\d{1,2})?(?:\s*-?\s*bis|\s*-?\s*ter)?\.?\s+\S/i.test(t) &&
    t.length < 145 &&
    !numPr &&
    !/[.!?;]\s*$/.test(t) &&
    !/:\s+\S/.test(t);

  if (isDaTag || isSubNumHeading || aiStyle === 'level3_subheading') {
    return { kind: 'h3' };
  }

  // 5. Callout Boxes (AI-selected OR preserved from existing styled callouts in the document!)
  if (aiStyle === 'callout_note') return { kind: 'callout_note' };
  if (aiStyle === 'callout_important' || aiStyle === 'callout_warning') return { kind: 'callout_important' };
  if (aiStyle === 'callout_box' || aiStyle === 'callout_key') return { kind: 'callout_key' };

  // Preserve existing callouts from previous restylings (F4F9FD, EFF6FF, F0F4F8, F0FDF4, FEFCE8)
  if (prevShd) {
    if (prevShd === 'F0FDF4') return { kind: 'callout_note' };
    if (prevShd === 'FEFCE8') return { kind: 'callout_important' };
    if (['F4F9FD', 'EFF6FF', 'F0F4F8'].includes(prevShd)) return { kind: 'callout_key' };
  }

  // 6. Pseudo-bullet or dash list ("- ...", "– ...", "• ...", "◦ ...", "▪ ...")
  if (/^[-–•◦▪]\s+\S/.test(t) && !numPr) {
    const marker = t[0] === '◦' ? '◦  ' : '•  ';
    return { kind: 'pseudo_bullet', marker };
  }

  // 7. Standard paragraph (or native Word <w:numPr> list item)
  return { kind: 'body' };
}

/**
 * Rebuilds a single <w:p> element while preserving bookmarks and sectPr.
 */
function rebuildParagraphXml(origPXml, pPrOpts, runsXml) {
  const origPPr = extractPPr(origPXml);
  const sectPr = extractSectPr(origPPr);
  const { starts, ends } = extractBookmarks(origPXml);

  const pPrXml = buildPPr({ ...pPrOpts, sectPrXml: sectPr });
  return `<w:p>${pPrXml}${starts.join('')}${runsXml}${ends.join('')}</w:p>`;
}

/**
 * Styles a TOC <w:p> while preserving <w:hyperlink> anchors and bookmarks!
 */
function styleTocParagraph(origPXml, plainText, isHeader) {
  const origPPr = extractPPr(origPXml);
  const sectPr = extractSectPr(origPPr);
  const { starts, ends } = extractBookmarks(origPXml);
  const trimmed = plainText.trim();

  const tocBordersBase = {
    top: { val: 'single', sz: '4', space: '2', color: PALETTE.tocBg },
    left: { val: 'single', sz: '28', space: '12', color: PALETTE.tocBar },
    bottom: { val: 'single', sz: '4', space: '2', color: PALETTE.tocBg },
    right: { val: 'single', sz: '6', space: '8', color: PALETTE.tocBg }
  };

  if (!trimmed) {
    const pPr = buildPPr({
      borders: tocBordersBase,
      shdFill: PALETTE.tocBg,
      before: '0',
      after: '0',
      line: '60',
      lineRule: 'exact',
      indLeft: '140',
      indRight: '140',
      jc: 'left',
      sectPrXml: sectPr
    });
    return `<w:p>${pPr}${starts.join('')}${ends.join('')}</w:p>`;
  }

  if (isHeader) {
    const cleanHead = trimmed.replace(/\s*Clicca su[\s\S]*$/i, '').trim();
    const label = /^INDICE$/i.test(cleanHead) ? 'INDICE SOMMARIO INTERATTIVO' : cleanHead.toUpperCase();
    const pPr = buildPPr({
      keepNext: true,
      borders: {
        ...tocBordersBase,
        top: { val: 'single', sz: '12', space: '6', color: PALETTE.tocBg },
        bottom: { val: 'single', sz: '6', space: '6', color: PALETTE.tocDivider }
      },
      shdFill: PALETTE.tocBg,
      before: '80',
      after: '60',
      line: '276',
      indLeft: '140',
      indRight: '140',
      jc: 'left',
      sectPrXml: sectPr
    });
    const titleRun = buildRun(label, { font: PALETTE.font, bold: true, color: PALETTE.tocL1, sz: '22' });
    const brRun = `<w:r>${buildRPr({ font: PALETTE.font, italic: true, color: PALETTE.tocNote, sz: '17' })}<w:br/><w:t>Clicca su qualsiasi parte o paragrafo (Ctrl + Clic) per saltare direttamente alla sezione corrispondente.</w:t></w:r>`;
    return `<w:p>${pPr}${starts.join('')}${titleRun}${brRun}${ends.join('')}</w:p>`;
  }

  // Determine TOC hierarchy level (L1: Sezione/Capitolo/Parte/Introduzione; L2: A) Limiti or 1. ...; L3: 1.1 ...)
  const isL1 = /^(SEZIONE|CAPITOLO|CAP\.|PARTE|INTRODUZIONE)\b/i.test(trimmed);
  const isLetterSub = /^[A-Z]\)\s+/.test(trimmed);
  const isL3 = /^\d+\.\d+/.test(trimmed);

  let indLeft = '280';
  let sz = '18';
  let bold = false;
  let color = PALETTE.tocL2;
  let before = '18';
  let after = '18';
  let borders = tocBordersBase;

  if (isL1) {
    indLeft = '140';
    sz = '19';
    bold = true;
    color = PALETTE.tocL1;
    before = '85';
    after = '30';
    borders = {
      ...tocBordersBase,
      top: { val: 'single', sz: '6', space: '4', color: PALETTE.tocDivider }
    };
  } else if (isLetterSub) {
    indLeft = '200';
    sz = '18';
    bold = true;
    color = PALETTE.tocL1;
    before = '50';
    after = '20';
  } else if (isL3) {
    indLeft = '440';
    sz = '17';
    bold = false;
    color = PALETTE.tocL3;
    before = '10';
    after = '12';
  }

  const pPr = buildPPr({
    borders,
    shdFill: PALETTE.tocBg,
    before,
    after,
    line: '276',
    indLeft,
    indRight: '140',
    jc: 'left',
    sectPrXml: sectPr
  });

  // Preserve hyperlink if present!
  const hlMatch = origPXml.match(/<w:hyperlink\b([^>]*)>([\s\S]*?)<\/w:hyperlink>/);
  const displayText = isL1 ? trimmed.toUpperCase() : trimmed;
  const styledRun = buildRun(displayText, {
    font: PALETTE.font,
    bold,
    color,
    sz,
    underline: false
  });

  if (hlMatch) {
    const hlAttrs = hlMatch[1];
    return `<w:p>${pPr}${starts.join('')}<w:hyperlink${hlAttrs}>${styledRun}</w:hyperlink>${ends.join('')}</w:p>`;
  }

  return `<w:p>${pPr}${starts.join('')}${styledRun}${ends.join('')}</w:p>`;
}

/**
 * Styles any <w:tbl> in document.xml to match Istologia / Genetica / Internazionale Master tables
 */
function styleTablesInXml(xml) {
  if (!/<w:tbl[\s>]/.test(xml)) return xml;
  return xml.replace(/<w:tbl\b[\s\S]*?<\/w:tbl>/g, (tblXml) => {
    let rowIdx = 0;
    return tblXml.replace(/<w:tr\b[\s\S]*?<\/w:tr>/g, (trXml) => {
      const isHeader = rowIdx === 0;
      const bg = isHeader ? PALETTE.tableHeaderBg : (rowIdx % 2 === 0 ? PALETTE.tableAltBg : 'FFFFFF');
      const txtColor = isHeader ? PALETTE.tableHeaderText : PALETTE.bodyText;
      rowIdx++;

      return trXml.replace(/<w:tc\b[\s\S]*?<\/w:tc>/g, (tcXml) => {
        // Inject cell borders & shading in <w:tcPr>
        const cellBorders =
          `<w:tcBorders>` +
          `<w:top w:val="single" w:sz="4" w:space="0" w:color="${PALETTE.tableBorder}"/>` +
          `<w:left w:val="single" w:sz="4" w:space="0" w:color="${PALETTE.tableBorder}"/>` +
          `<w:bottom w:val="single" w:sz="4" w:space="0" w:color="${PALETTE.tableBorder}"/>` +
          `<w:right w:val="single" w:sz="4" w:space="0" w:color="${PALETTE.tableBorder}"/>` +
          `</w:tcBorders>` +
          `<w:shd w:val="clear" w:color="auto" w:fill="${bg}"/>`;

        let updatedTc = tcXml;
        if (/<w:tcPr>[\s\S]*?<\/w:tcPr>/.test(updatedTc)) {
          updatedTc = updatedTc.replace(/<w:tcPr>([\s\S]*?)<\/w:tcPr>/, (m, inner) => {
            const cleaned = inner
              .replace(/<w:tcBorders>[\s\S]*?<\/w:tcBorders>/g, '')
              .replace(/<w:shd\b[^>]*\/>/g, '');
            return `<w:tcPr>${cleaned}${cellBorders}</w:tcPr>`;
          });
        }

        // Ensure 1.15 line spacing (w:line="276" w:lineRule="auto") on paragraphs inside table cells
        updatedTc = updatedTc.replace(/<w:spacing\b([^>]*?)\/>/g, (full, attrs) => {
          if (/w:lineRule="(?:exact|atLeast)"/.test(attrs)) return full;
          let a = attrs.replace(/\bw:line="\d+"/g, '').replace(/\bw:lineRule="[^"]*"/g, '').trim();
          return `<w:spacing ${a ? a + ' ' : ''}w:line="276" w:lineRule="auto"/>`;
        });

        // Update run fonts/colors inside table cell
        updatedTc = updatedTc.replace(/<w:r(?=[ >])[^>]*>([\s\S]*?)<\/w:r>/g, (rMatch) => {
          if (hasComplexInlineContent(rMatch)) return rMatch;
          const rTxt = getParagraphPlainText(rMatch);
          if (!rTxt) return rMatch;
          const isB = isHeader || /<w:b(?:\s*\/>|>)/.test(rMatch);
          const isI = /<w:i(?:\s*\/>|>)/.test(rMatch);
          return buildRun(rTxt, {
            font: PALETTE.font,
            bold: isB,
            italic: isI,
            color: txtColor,
            sz: '18'
          });
        });

        return updatedTc;
      });
    });
  });
}

/**
 * Synchronizes ALL TOC entries (Chapters, Sections, Parts, and numbered headings 1..N, 1.1..N)
 * with body headings across the ENTIRE document (Roman I..XXX & Arabic 1..30!).
 */
function syncAllTocHyperlinks(xml) {
  const ranges = findAllParagraphRanges(xml);
  const paragraphs = ranges.map((r, idx) => {
    const pXml = xml.slice(r.start, r.end);
    return { idx, start: r.start, end: r.end, xml: pXml, plain: getParagraphPlainText(pXml) };
  });

  const { tocStartIndex, bodyStartIndex } = detectDocumentRegions(paragraphs);
  if (tocStartIndex === -1 || bodyStartIndex <= tocStartIndex + 1) {
    return { xml, linkedCount: 0 };
  }

  // Find max existing w:id for bookmarks
  let maxBmId = 100;
  const bmIdMatches = xml.match(/<w:bookmarkStart\b[^>]*\bw:id="(\d+)"/g) || [];
  for (const bm of bmIdMatches) {
    const m = bm.match(/w:id="(\d+)"/);
    if (m) maxBmId = Math.max(maxBmId, parseInt(m[1], 10));
  }

  function parseChapterNum(str) {
    const m = str.match(/(?:CAP\.?|CAPITOLO)\s*([IVXLCDM]+|\d+)\b/i);
    if (!m) return null;
    const raw = m[1].toUpperCase();
    if (ROMAN_MAP[raw]) return String(ROMAN_MAP[raw]);
    if (/^\d+$/.test(raw)) return raw;
    return raw.toLowerCase();
  }

  function parseSezioneNum(str) {
    const m = str.match(/^SEZIONE\s*([IVXLCDM]+|\d+)\b/i);
    if (!m) return null;
    const raw = m[1].toUpperCase();
    if (ROMAN_MAP[raw]) return String(ROMAN_MAP[raw]);
    return raw;
  }

  // Index all body headings by chapter + number
  let curBodyChap = '1';
  const bodyHeadings = [];
  for (let j = bodyStartIndex; j < paragraphs.length; j++) {
    const bText = paragraphs[j].plain.trim();
    if (!bText || bText.length > 220) continue;

    const sez = parseSezioneNum(bText);
    if (sez) {
      bodyHeadings.push({
        idx: j,
        chap: curBodyChap,
        sez,
        isSezBanner: true,
        isChapBanner: false,
        letterSub: null,
        num: null,
        text: bText
      });
      continue;
    }

    const chap = parseChapterNum(bText);
    if (chap) {
      curBodyChap = chap;
      bodyHeadings.push({
        idx: j,
        chap: curBodyChap,
        isChapBanner: true,
        isSezBanner: false,
        letterSub: null,
        num: null,
        text: bText
      });
      continue;
    }

    const letMatch = bText.match(/^([A-Z])\)\s+(.+)/);
    if (letMatch && bText.length < 100) {
      bodyHeadings.push({
        idx: j,
        chap: curBodyChap,
        isChapBanner: false,
        isSezBanner: false,
        letterSub: letMatch[1].toUpperCase(),
        num: null,
        text: bText
      });
      continue;
    }

    const numMatch = bText.match(/^(\d+(?:\.\d+)*)\.?\s+(.+)/);
    if (numMatch) {
      const num = numMatch[1];
      bodyHeadings.push({
        idx: j,
        chap: curBodyChap,
        isChapBanner: false,
        isSezBanner: false,
        letterSub: null,
        num,
        text: bText
      });
    }
  }

  const replacements = new Map();
  let curTocChap = '1';
  let linkedCount = 0;

  for (let i = tocStartIndex + 1; i < bodyStartIndex; i++) {
    const tocP = paragraphs[i];
    const tText = tocP.plain.trim();
    if (!tText) continue;

    const sez = parseSezioneNum(tText);
    if (sez) {
      if (!/<w:hyperlink\b/.test(tocP.xml)) {
        const target = bodyHeadings.find(h => h.isSezBanner && h.sez === sez);
        if (target) ensureBookmarkAndLink(tocP, target, `bm_master_sez_${sez}`);
      }
      continue;
    }

    const chap = parseChapterNum(tText);
    if (chap) {
      curTocChap = chap;
      if (!/<w:hyperlink\b/.test(tocP.xml)) {
        const target = bodyHeadings.find(h => h.isChapBanner && h.chap === curTocChap);
        if (target) {
          ensureBookmarkAndLink(tocP, target, `bm_master_cap_${curTocChap}`);
        }
      }
      continue;
    }

    if (/<w:hyperlink\b/.test(tocP.xml)) continue;

    const letM = tText.match(/^([A-Z])\)\s+(.+)/);
    if (letM) {
      const ltr = letM[1].toUpperCase();
      const target = bodyHeadings.find(h => h.chap === curTocChap && h.letterSub === ltr);
      if (target) {
        ensureBookmarkAndLink(tocP, target, `bm_master_cap${curTocChap}_part_${ltr}`);
      }
      continue;
    }

    const m = tText.match(/^(\d+(?:\.\d+)*)\.?\s+(.+)/);
    if (!m) continue;
    const num = m[1];
    const cleanTitle = m[2].replace(/\d+\s*$/, '').trim();
    const kw = cleanTitle.toLowerCase().split(/[^a-zàèéìòù0-9]+/).filter(w => w.length >= 4);
    if (kw.length === 0) continue;

    let candidates = bodyHeadings.filter(h => !h.isChapBanner && !h.isSezBanner && !h.letterSub && h.chap === curTocChap && h.num === num);
    if (candidates.length === 0) {
      candidates = bodyHeadings.filter(h => !h.isChapBanner && !h.isSezBanner && !h.letterSub && h.num === num);
    }

    let matchedTarget = null;
    for (const cand of candidates) {
      const hits = kw.filter(w => cand.text.toLowerCase().includes(w)).length;
      if (hits >= Math.min(2, kw.length)) {
        matchedTarget = cand;
        break;
      }
    }

    if (matchedTarget) {
      const anchor = `bm_cap${matchedTarget.chap}_${num.replace(/\./g, '_')}`;
      ensureBookmarkAndLink(tocP, matchedTarget, anchor);
    }
  }

  function ensureBookmarkAndLink(tocP, targetHeading, anchorName) {
    let bodyXml = replacements.has(targetHeading.idx) ? replacements.get(targetHeading.idx) : paragraphs[targetHeading.idx].xml;
    if (!bodyXml.includes(`w:name="${anchorName}"`)) {
      maxBmId++;
      const bmStart = `<w:bookmarkStart w:id="${maxBmId}" w:name="${anchorName}"/>`;
      const bmEnd = `<w:bookmarkEnd w:id="${maxBmId}"/>`;
      const firstRunIdx = bodyXml.search(/<w:r(?=[ >])/);
      if (firstRunIdx !== -1) {
        bodyXml = bodyXml.slice(0, firstRunIdx) + bmStart + bmEnd + bodyXml.slice(firstRunIdx);
      } else {
        bodyXml = bodyXml.replace(/<\/w:p>$/, `${bmStart}${bmEnd}</w:p>`);
      }
      replacements.set(targetHeading.idx, bodyXml);
    }

    let tXml = replacements.has(tocP.idx) ? replacements.get(tocP.idx) : tocP.xml;
    const firstR = tXml.search(/<w:r(?=[ >])/);
    const lastREnd = tXml.lastIndexOf('</w:r>');
    if (firstR !== -1 && lastREnd !== -1) {
      const closePos = lastREnd + '</w:r>'.length;
      const runsBlock = tXml.slice(firstR, closePos);
      tXml = tXml.slice(0, firstR) + `<w:hyperlink w:anchor="${anchorName}" w:history="1">${runsBlock}</w:hyperlink>` + tXml.slice(closePos);
      replacements.set(tocP.idx, tXml);
      linkedCount++;
    }
  }

  if (replacements.size === 0) {
    return { xml, linkedCount: 0 };
  }

  let outXml = '';
  let cursor = 0;
  for (const p of paragraphs) {
    outXml += xml.slice(cursor, p.start);
    outXml += replacements.has(p.idx) ? replacements.get(p.idx) : p.xml;
    cursor = p.end;
  }
  outXml += xml.slice(cursor);

  return { xml: outXml, linkedCount };
}

/**
 * Ensures styles.xml, numbering.xml, page margins, and the clean Master Impaginato footer ("Titolo • Pagina X di Y")
 * are applied inside the unpacked .docx folder.
 */
function applyDocumentWideAssets(unpackedDir, docTitle) {
  const wordDir = path.join(unpackedDir, 'word');

  // 1. Update styles.xml default font to Segoe UI and default line spacing to 1.15 (w:line="276" w:lineRule="auto")
  const stylesPath = path.join(wordDir, 'styles.xml');
  if (fs.existsSync(stylesPath)) {
    let stylesXml = fs.readFileSync(stylesPath, 'utf8');
    stylesXml = stylesXml.replace(
      /<w:rFonts\b[^>]*\/>/g,
      `<w:rFonts w:ascii="${PALETTE.font}" w:eastAsia="${PALETTE.font}" w:hAnsi="${PALETTE.font}" w:cs="${PALETTE.font}"/>`
    );
    stylesXml = stylesXml.replace(/<w:spacing\b([^>]*?)\/>/g, (full, attrs) => {
      if (/w:lineRule="(?:exact|atLeast)"/.test(attrs)) return full;
      let a = attrs.replace(/\bw:line="\d+"/g, '').replace(/\bw:lineRule="[^"]*"/g, '').trim();
      return `<w:spacing ${a ? a + ' ' : ''}w:line="276" w:lineRule="auto"/>`;
    });
    // Colore predefinito del testo: nero (docDefaults + stile Normale)
    stylesXml = stylesXml.replace(/<w:rPrDefault>([\s\S]*?)<\/w:rPrDefault>/, (full, inner) => {
      let rPrInner = inner;
      if (/<w:color\b[^>]*\/>/.test(rPrInner)) {
        rPrInner = rPrInner.replace(/<w:color\b[^>]*\/>/, '<w:color w:val="000000"/>');
      } else if (/<w:rFonts\b[^>]*\/>/.test(rPrInner)) {
        rPrInner = rPrInner.replace(/(<w:rFonts\b[^>]*\/>)/, '$1<w:color w:val="000000"/>');
      }
      return `<w:rPrDefault>${rPrInner}</w:rPrDefault>`;
    });
    stylesXml = stylesXml.replace(
      /(<w:style\b[^>]*w:styleId="Normal(?:e)?"[^>]*>[\s\S]*?<\/w:style>)/,
      (styleBlock) => styleBlock.replace(/<w:color\b[^>]*\/>/g, '<w:color w:val="000000"/>')
    );
    fs.writeFileSync(stylesPath, stylesXml, 'utf8');
  }

  // 2. Update numbering.xml bullet/number colors to Royal Blue (#2563EB / #1E40AF) & Segoe UI
  const numPath = path.join(wordDir, 'numbering.xml');
  if (fs.existsSync(numPath)) {
    let numXml = fs.readFileSync(numPath, 'utf8');
    numXml = numXml.replace(
      /<w:color\s+w:val="[^"]+"\s*\/>/g,
      `<w:color w:val="${PALETTE.bulletColor}"/>`
    );
    fs.writeFileSync(numPath, numXml, 'utf8');
  }

  // 3. Create Master Impaginato Footer ("Titolo • Pagina X di Y") and wire into sectPr
  const footerFileName = 'footer_eve_master.xml';
  const footerPath = path.join(wordDir, footerFileName);
  const cleanLabel = escapeXml(docTitle || 'Dispensa Universitaria');

  const footerXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:ftr xmlns:w="${W_NS}" xmlns:r="${R_NS}">` +
      `<w:p>` +
        `<w:pPr>` +
          `<w:pBdr><w:top w:val="single" w:sz="4" w:space="6" w:color="E2E8F0"/></w:pBdr>` +
          `<w:spacing w:before="80" w:after="0" w:line="240" w:lineRule="auto"/>` +
          `<w:jc w:val="center"/>` +
        `</w:pPr>` +
        buildRun(`${cleanLabel}  •  Pagina `, { font: PALETTE.font, color: PALETTE.footerText, sz: '17' }) +
        `<w:fldSimple w:instr=" PAGE "><w:r>${buildRPr({ font: PALETTE.font, bold: true, color: PALETTE.footerText, sz: '17' })}<w:t>1</w:t></w:r></w:fldSimple>` +
        buildRun(' di ', { font: PALETTE.font, color: PALETTE.footerText, sz: '17' }) +
        `<w:fldSimple w:instr=" NUMPAGES "><w:r>${buildRPr({ font: PALETTE.font, bold: true, color: PALETTE.footerText, sz: '17' })}<w:t>1</w:t></w:r></w:fldSimple>` +
      `</w:p>` +
    `</w:ftr>`;
  fs.writeFileSync(footerPath, footerXml, 'utf8');

  // Wire relationship in word/_rels/document.xml.rels
  const relsPath = path.join(wordDir, '_rels', 'document.xml.rels');
  let footerRelId = 'rIdEveMasterFooter';
  if (fs.existsSync(relsPath)) {
    let relsXml = fs.readFileSync(relsPath, 'utf8');
    const existingRel = relsXml.match(/<Relationship\b[^>]*Target="footer_eve_master\.xml"[^>]*\/>/);
    if (existingRel) {
      const idM = existingRel[0].match(/Id="([^"]+)"/);
      if (idM) footerRelId = idM[1];
    } else {
      const newRel = `<Relationship Id="${footerRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="${footerFileName}"/>`;
      relsXml = relsXml.replace(/<\/Relationships>/, `${newRel}</Relationships>`);
      fs.writeFileSync(relsPath, relsXml, 'utf8');
    }
  }

  // Wire Content_Types in [Content_Types].xml
  const ctPath = path.join(unpackedDir, '[Content_Types].xml');
  if (fs.existsSync(ctPath)) {
    let ctXml = fs.readFileSync(ctPath, 'utf8');
    if (!ctXml.includes(`/word/${footerFileName}`)) {
      const override = `<Override PartName="/word/${footerFileName}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>`;
      ctXml = ctXml.replace(/<\/Types>/, `${override}</Types>`);
      fs.writeFileSync(ctPath, ctXml, 'utf8');
    }
  }

  return footerRelId;
}

/**
 * Extracts body paragraphs for AI differential review (works dynamically on ANY .docx!).
 */
function extractBodyParagraphsFromDocx(docPath, workDir) {
  const tmpCopy = path.join(workDir, `tmp_extract_${Date.now()}.docx`);
  const tmpDir = path.join(workDir, `tmp_extract_dir_${Date.now()}`);
  fs.copyFileSync(docPath, tmpCopy);
  try {
    execFileSync('powershell.exe', [
      '-NoProfile',
      '-Command',
      `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory("${tmpCopy}", "${tmpDir}")`
    ]);
    const docXmlPath = path.join(tmpDir, 'word', 'document.xml');
    const xml = fs.readFileSync(docXmlPath, 'utf8');
    const ranges = findAllParagraphRanges(xml);
    const paragraphs = ranges.map((r, idx) => {
      const pXml = xml.slice(r.start, r.end);
      return { idx, inContainer: r.inContainer, xml: pXml, plain: getParagraphPlainText(pXml) };
    });
    const { tocStartIndex, bodyStartIndex } = detectDocumentRegions(paragraphs);

    const extracted = [];
    for (let i = bodyStartIndex; i < paragraphs.length; i++) {
      const p = paragraphs[i];
      if (!p.inContainer && p.plain.trim().length > 0 && !hasComplexInlineContent(p.xml)) {
        extracted.push({
          index: i,
          text: p.plain
        });
      }
    }
    return { paragraphs: extracted, tocStartIndex, bodyStartIndex, totalParagraphs: paragraphs.length };
  } finally {
    try { if (fs.existsSync(tmpCopy)) fs.unlinkSync(tmpCopy); } catch (e) {}
    try { if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
}

/**
 * Applies AI text corrections + full "Master Impaginato" (Istologia / Diritto Internazionale) layout
 * across the entire .docx file, preserving 100% of text, bookmarks, links, footnotes, and images!
 */
function applyCorrectionsAndMasterLayout(docPath, corrections = [], workDir) {
  const tmpCopy = path.join(workDir, `tmp_style_in_${Date.now()}.docx`);
  const tmpOutZip = path.join(workDir, `tmp_style_out_${Date.now()}.docx`);
  const tmpDir = path.join(workDir, `tmp_style_dir_${Date.now()}`);

  fs.copyFileSync(docPath, tmpCopy);

  try {
    execFileSync('powershell.exe', [
      '-NoProfile',
      '-Command',
      `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory("${tmpCopy}", "${tmpDir}")`
    ]);

    const docBaseTitle = path.basename(docPath).replace(/\.docx?$/i, '').replace(/\s*\(Ripristinato automaticamente\)/i, '').trim();
    const footerRelId = applyDocumentWideAssets(tmpDir, docBaseTitle);

    const docXmlPath = path.join(tmpDir, 'word', 'document.xml');
    let xml = fs.readFileSync(docXmlPath, 'utf8');

    const ranges = findAllParagraphRanges(xml);
    const paragraphs = ranges.map((r, idx) => {
      const pXml = xml.slice(r.start, r.end);
      return {
        idx,
        start: r.start,
        end: r.end,
        inContainer: r.inContainer,
        xml: pXml,
        plain: getParagraphPlainText(pXml)
      };
    });

    const { tocStartIndex, bodyStartIndex } = detectDocumentRegions(paragraphs);

    // Map AI corrections & AI styleType by paragraph index
    const aiCorrMap = new Map();
    const aiStyleMap = new Map();
    for (const c of (corrections || [])) {
      if (c && typeof c.index === 'number') {
        if (c.corrected && String(c.corrected).trim()) {
          aiCorrMap.set(c.index, String(c.corrected));
        }
        if (c.styleType) {
          aiStyleMap.set(c.index, String(c.styleType).toLowerCase().trim());
        }
      }
    }

    // Identify Cover / Header title paragraphs before TOC (or before bodyStartIndex)
    const headerEnd = tocStartIndex !== -1 ? tocStartIndex : bodyStartIndex;
    const coverNonEmptyIndices = [];
    for (let i = 0; i < headerEnd; i++) {
      if (paragraphs[i].plain.trim().length > 0 && !hasComplexInlineContent(paragraphs[i].xml)) {
        coverNonEmptyIndices.push(i);
      }
    }

    // Pre-classify all body paragraphs so we can handle multi-line Chapter/Section banner groups cleanly
    const classifications = new Array(paragraphs.length).fill(null);
    for (let i = bodyStartIndex; i < paragraphs.length; i++) {
      if (paragraphs[i].inContainer) continue;
      classifications[i] = classifyBodyParagraph(paragraphs, i, bodyStartIndex, aiStyleMap);
    }

    // Collapse empty paragraphs sandwiched right inside a SEZIONE + CAPITOLO banner pair so they fuse into one card!
    for (let i = bodyStartIndex + 1; i < paragraphs.length - 1; i++) {
      if (classifications[i] && classifications[i].kind === 'empty') {
        const prevK = classifications[i - 1] && classifications[i - 1].kind;
        const nextK = classifications[i + 1] && classifications[i + 1].kind;
        if ((prevK === 'banner_primary' || prevK === 'banner_subtitle') && nextK === 'banner_primary') {
          classifications[i] = { kind: 'banner_spacer' };
        }
      }
    }

    const updatedParagraphXml = new Map();
    const stats = { banners: 0, h2: 0, h3: 0, callouts: 0, bullets: 0, body: 0, toc: 0 };

    // A) Style Cover / Header Block (.doc-header)
    for (let i = 0; i < headerEnd; i++) {
      const p = paragraphs[i];
      if (hasComplexInlineContent(p.xml)) continue;

      if (!p.plain.trim()) {
        // Collapse blank lines above/around header so Page 1 starts cleanly near top without shifting indices
        updatedParagraphXml.set(i, rebuildParagraphXml(p.xml, {
          before: '0',
          after: '0',
          line: '20',
          lineRule: 'exact',
          jc: 'left'
        }, ''));
        continue;
      }

      const posInCover = coverNonEmptyIndices.indexOf(i);
      const isLastCoverLine = posInCover === coverNonEmptyIndices.length - 1;
      const bottomHeaderRule = isLastCoverLine
        ? { bottom: { val: 'single', sz: '24', space: '10', color: PALETTE.headerRule } }
        : null;

      if (posInCover === 0) {
        // Main Title (.doc-title: 20pt Bold #0F172A Uppercase)
        const runs = buildRun(p.plain.trim().toUpperCase(), {
          font: PALETTE.font,
          bold: true,
          color: PALETTE.docTitle,
          sz: '40'
        });
        updatedParagraphXml.set(i, rebuildParagraphXml(p.xml, {
          keepNext: !isLastCoverLine,
          borders: bottomHeaderRule,
          before: '40',
          after: isLastCoverLine ? '220' : '60',
          line: '276',
          jc: 'left'
        }, runs));
      } else {
        // Subtitle / Authors (.doc-subtitle: 11pt Bold #1E40AF + thick bottom rule on last subtitle line)
        const runs = buildRun(p.plain.trim(), {
          font: PALETTE.font,
          bold: true,
          color: PALETTE.docSubtitle,
          sz: '22'
        });
        updatedParagraphXml.set(i, rebuildParagraphXml(p.xml, {
          borders: bottomHeaderRule,
          before: '0',
          after: isLastCoverLine ? '220' : '50',
          line: '276',
          jc: 'left'
        }, runs));
      }
    }

    // B) Style TOC Card (.toc-box)
    if (tocStartIndex !== -1) {
      for (let i = tocStartIndex; i < bodyStartIndex; i++) {
        const p = paragraphs[i];
        if (hasComplexInlineContent(p.xml)) continue;
        updatedParagraphXml.set(i, styleTocParagraph(p.xml, p.plain, i === tocStartIndex));
        if (p.plain.trim()) stats.toc++;
      }
    }

    // C) Style Body Paragraphs (.section-banner, h2, h3, .callout, bullets, body)
    let seenFirstBodyBanner = false;
    const heroBannerBorders = {
      top: { val: 'single', sz: '16', space: '8', color: PALETTE.bannerBg },
      left: { val: 'single', sz: '18', space: '12', color: PALETTE.bannerBg },
      bottom: { val: 'single', sz: '16', space: '8', color: PALETTE.bannerBg },
      right: { val: 'single', sz: '18', space: '12', color: PALETTE.bannerBg }
    };

    for (let i = bodyStartIndex; i < paragraphs.length; i++) {
      const p = paragraphs[i];
      if (p.inContainer || hasComplexInlineContent(p.xml)) continue;

      const cls = classifications[i] || { kind: 'body' };
      const origPPr = extractPPr(p.xml);
      const numPr = extractNumPr(origPPr);

      // Determine markdown source text (AI-corrected if present, else existing runs converted to markdown)
      const mdSource = aiCorrMap.has(i) ? aiCorrMap.get(i) : paragraphRunsToMarkdown(p.xml);
      const plainClean = mdSource.replace(/\*\*/g, '').replace(/\*/g, '').trim();

      if (cls.kind === 'empty') {
        updatedParagraphXml.set(i, rebuildParagraphXml(p.xml, {
          before: '0',
          after: '40',
          line: '120',
          lineRule: 'exact',
          jc: 'left'
        }, ''));
        continue;
      }

      if (cls.kind === 'banner_spacer') {
        updatedParagraphXml.set(i, rebuildParagraphXml(p.xml, {
          keepNext: true,
          borders: heroBannerBorders,
          shdFill: PALETTE.bannerBg,
          before: '0',
          after: '0',
          line: '60',
          lineRule: 'exact',
          indLeft: '80',
          indRight: '80',
          jc: 'left'
        }, ''));
        continue;
      }

      if (cls.kind === 'banner_primary') {
        // Check if immediately preceded by another banner line (e.g. SEZIONE VII -> LE SANZIONI PENALI -> CAPITOLO XIII)
        const prevKind = i > bodyStartIndex && classifications[i - 1] ? classifications[i - 1].kind : null;
        const isContinuationBanner = ['banner_primary', 'banner_subtitle', 'banner_spacer'].includes(prevKind);
        // Start on a new page if TOC preceded body OR if it's a new Chapter/Part/Sezione later in the document (and not continuation)
        const shouldBreakPage = !isContinuationBanner && (tocStartIndex !== -1 || seenFirstBodyBanner);
        seenFirstBodyBanner = true;

        const runs = buildRun(plainClean.toUpperCase(), {
          font: PALETTE.font,
          bold: true,
          color: PALETTE.bannerTitle,
          sz: '28'
        });

        updatedParagraphXml.set(i, rebuildParagraphXml(p.xml, {
          keepNext: true,
          keepLines: true,
          pageBreakBefore: shouldBreakPage,
          borders: heroBannerBorders,
          shdFill: PALETTE.bannerBg,
          before: isContinuationBanner ? '40' : '240',
          after: '60',
          line: '276',
          indLeft: '80',
          indRight: '80',
          jc: 'left',
          outlineLvl: '0'
        }, runs));
        stats.banners++;
        continue;
      }

      if (cls.kind === 'banner_subtitle') {
        const runs = buildRun(plainClean.toUpperCase(), {
          font: PALETTE.font,
          bold: true,
          color: PALETTE.bannerSub,
          sz: '21'
        });
        updatedParagraphXml.set(i, rebuildParagraphXml(p.xml, {
          keepNext: true,
          keepLines: true,
          borders: heroBannerBorders,
          shdFill: PALETTE.bannerBg,
          before: '20',
          after: '160',
          line: '276',
          indLeft: '80',
          indRight: '80',
          jc: 'left'
        }, runs));
        continue;
      }

      if (cls.kind === 'subpart_banner') {
        const runs = buildRun(plainClean.toUpperCase(), {
          font: PALETTE.font,
          bold: true,
          color: PALETTE.subBannerText,
          sz: '22'
        });
        updatedParagraphXml.set(i, rebuildParagraphXml(p.xml, {
          keepNext: true,
          keepLines: true,
          borders: {
            top: { val: 'single', sz: '6', space: '6', color: PALETTE.subBannerBg },
            left: { val: 'single', sz: '36', space: '10', color: PALETTE.subBannerBar },
            bottom: { val: 'single', sz: '6', space: '6', color: PALETTE.subBannerBg },
            right: { val: 'single', sz: '6', space: '8', color: PALETTE.subBannerBg }
          },
          shdFill: PALETTE.subBannerBg,
          before: '220',
          after: '110',
          line: '276',
          indLeft: '80',
          indRight: '80',
          jc: 'left',
          outlineLvl: '1'
        }, runs));
        stats.banners++;
        continue;
      }

      if (cls.kind === 'h2') {
        // Exact Istologia / Diritto Internazionale H2: thick #2563EB left vertical pill + #CBD5E1 bottom rule + #1E40AF 12pt Bold
        const runs = buildRun(plainClean, {
          font: PALETTE.font,
          bold: true,
          color: PALETTE.h2Text,
          sz: '24'
        });
        updatedParagraphXml.set(i, rebuildParagraphXml(p.xml, {
          keepNext: true,
          keepLines: true,
          borders: {
            left: { val: 'single', sz: '36', space: '8', color: PALETTE.h2LeftBar },
            bottom: { val: 'single', sz: '8', space: '4', color: PALETTE.h2BottomRule }
          },
          before: '220',
          after: '100',
          line: '276',
          jc: 'left',
          outlineLvl: '1'
        }, runs));
        stats.h2++;
        continue;
      }

      if (cls.kind === 'h3') {
        // H3 Subheading: leading number ("2.2", "3.1.1") in #1E40AF Bold + title in #0F172A Bold 10.5pt
        let runs = '';
        const mSub = plainClean.match(/^(\d{1,2}\.\d{1,2}(?:\.\d{1,2})?(?:\s*-?\s*bis|\s*-?\s*ter)?\.?)\s+([\s\S]+)$/i);
        if (mSub) {
          runs += buildRun(mSub[1] + ' ', { font: PALETTE.font, bold: true, color: PALETTE.h3Num, sz: '21' });
          runs += buildRun(mSub[2], { font: PALETTE.font, bold: true, color: PALETTE.h3Text, sz: '21' });
        } else {
          runs += buildRun(plainClean, { font: PALETTE.font, bold: true, color: PALETTE.h3Num, sz: '21' });
        }
        updatedParagraphXml.set(i, rebuildParagraphXml(p.xml, {
          keepNext: true,
          keepLines: true,
          before: '150',
          after: '55',
          line: '276',
          jc: 'left',
          outlineLvl: '2'
        }, runs));
        stats.h3++;
        continue;
      }

      if (cls.kind === 'callout_key' || cls.kind === 'callout_note' || cls.kind === 'callout_important') {
        const theme = cls.kind === 'callout_note'
          ? { bg: PALETTE.calloutNoteBg, bar: PALETTE.calloutNoteBar, text: PALETTE.calloutNoteText, bold: PALETTE.calloutNoteBold }
          : (cls.kind === 'callout_important'
            ? { bg: PALETTE.calloutImpBg, bar: PALETTE.calloutImpBar, text: PALETTE.calloutImpText, bold: PALETTE.calloutImpBold }
            : { bg: PALETTE.calloutKeyBg, bar: PALETTE.calloutKeyBar, text: PALETTE.calloutKeyText, bold: PALETTE.calloutKeyBold });

        const runs = buildMarkdownRuns(mdSource, {
          font: PALETTE.font,
          baseColor: theme.text,
          boldColor: theme.bold,
          sz: '19',
          highlightLeadingSubNum: false
        });

        updatedParagraphXml.set(i, rebuildParagraphXml(p.xml, {
          keepLines: true,
          borders: {
            top: { val: 'single', sz: '6', space: '6', color: theme.bg },
            left: { val: 'single', sz: '24', space: '12', color: theme.bar },
            bottom: { val: 'single', sz: '6', space: '6', color: theme.bg },
            right: { val: 'single', sz: '8', space: '8', color: theme.bg }
          },
          shdFill: theme.bg,
          before: '80',
          after: '90',
          line: '276',
          indLeft: '160',
          indRight: '160',
          jc: 'both'
        }, runs));
        stats.callouts++;
        continue;
      }

      if (cls.kind === 'pseudo_bullet') {
        // Strip leading bullet/dash from markdown text, preserving any bolds after it
        const strippedMd = mdSource.replace(/^\s*[-–•◦▪]\s+/, '');
        // Auto-bold short lead-in label before ":" if not already bolded (e.g. "Funzione normativa: ...")
        const withLeadBold = autoBoldLeadInLabel(strippedMd);
        const runs = buildMarkdownRuns(withLeadBold, {
          font: PALETTE.font,
          baseColor: PALETTE.bodyText,
          boldColor: PALETTE.bodyBold,
          sz: '20',
          bulletPrefix: cls.marker
        });
        updatedParagraphXml.set(i, rebuildParagraphXml(p.xml, {
          before: '25',
          after: '55',
          line: '276',
          indLeft: '320',
          indHanging: '180',
          jc: 'both'
        }, runs));
        stats.bullets++;
        continue;
      }

      // Standard body paragraph or native <w:numPr> list item
      const formattedMd = numPr ? autoBoldLeadInLabel(mdSource) : mdSource;
      const runs = buildMarkdownRuns(formattedMd, {
        font: PALETTE.font,
        baseColor: PALETTE.bodyText,
        boldColor: PALETTE.bodyBold,
        sz: '20',
        highlightLeadingSubNum: !numPr
      });

      updatedParagraphXml.set(i, rebuildParagraphXml(p.xml, {
        numPrXml: numPr,
        before: numPr ? '25' : '0',
        after: numPr ? '55' : '105',
        line: '276',
        jc: 'both'
      }, runs));
      stats.body++;
    }

    // Splice all updated paragraphs back into document.xml
    let newXml = '';
    let cursor = 0;
    for (const p of paragraphs) {
      newXml += xml.slice(cursor, p.start);
      newXml += updatedParagraphXml.has(p.idx) ? updatedParagraphXml.get(p.idx) : p.xml;
      cursor = p.end;
    }
    newXml += xml.slice(cursor);

    // Style any <w:tbl> tables in the document
    newXml = styleTablesInXml(newXml);

    // Update final <w:sectPr> (margins + footer reference)
    newXml = updateFinalSectPr(newXml, footerRelId);

    // Sync all TOC hyperlinks across the entire document AND re-style any newly wrapped TOC links
    const syncRes = syncAllTocHyperlinks(newXml);
    newXml = syncRes.xml;
    if (syncRes.linkedCount > 0) {
      // Re-run clean TOC run styling on newly created hyperlinks so they match #1E3A8A without default underline
      const postRanges = findAllParagraphRanges(newXml);
      const postParas = postRanges.map((r, idx) => ({ idx, start: r.start, end: r.end, xml: newXml.slice(r.start, r.end), plain: getParagraphPlainText(newXml.slice(r.start, r.end)) }));
      const postReg = detectDocumentRegions(postParas);
      if (postReg.tocStartIndex !== -1) {
        let rebuilt = '';
        let pos = 0;
        for (let k = 0; k < postParas.length; k++) {
          rebuilt += newXml.slice(pos, postParas[k].start);
          if (k >= postReg.tocStartIndex && k < postReg.bodyStartIndex && !hasComplexInlineContent(postParas[k].xml)) {
            rebuilt += styleTocParagraph(postParas[k].xml, postParas[k].plain, k === postReg.tocStartIndex);
          } else {
            rebuilt += postParas[k].xml;
          }
          pos = postParas[k].end;
        }
        rebuilt += newXml.slice(pos);
        newXml = rebuilt;
      }
    }

    fs.writeFileSync(docXmlPath, newXml, 'utf8');

    // Repackage .docx cleanly using System.IO.Compression.ZipFile (guarantees forward-slash ZIP entry names per OPC spec!)
    const packPs = `
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
if (Test-Path -LiteralPath "${tmpOutZip}") { Remove-Item -LiteralPath "${tmpOutZip}" -Force }
$zip = [System.IO.Compression.ZipFile]::Open("${tmpOutZip}", [System.IO.Compression.ZipArchiveMode]::Create)
$base = (Get-Item -LiteralPath "${tmpDir}").FullName
Get-ChildItem -LiteralPath $base -Recurse -File | ForEach-Object {
  $rel = $_.FullName.Substring($base.Length + 1).Replace('\\', '/')
  [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $_.FullName, $rel, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
}
$zip.Dispose()
`;
    const packScriptPath = path.join(workDir, `pack_docx_${Date.now()}.ps1`);
    fs.writeFileSync(packScriptPath, packPs, 'utf8');
    try {
      execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', packScriptPath]);
    } finally {
      try { fs.unlinkSync(packScriptPath); } catch (e) {}
    }

    fs.copyFileSync(tmpOutZip, docPath);

    return {
      stats,
      newlyLinkedTocCount: syncRes.linkedCount,
      tocStartIndex,
      bodyStartIndex
    };
  } finally {
    try { if (fs.existsSync(tmpCopy)) fs.unlinkSync(tmpCopy); } catch (e) {}
    try { if (fs.existsSync(tmpOutZip)) fs.unlinkSync(tmpOutZip); } catch (e) {}
    try { if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  }
}

function autoBoldLeadInLabel(mdText) {
  if (!mdText || mdText.trim().startsWith('*')) return mdText;
  const m = mdText.match(/^([A-ZÀÈÉÌÒÙ][^:.\n]{1,42}:)(\s+[\s\S]+)$/);
  if (m) {
    return `**${m[1]}**${m[2]}`;
  }
  return mdText;
}

function updateFinalSectPr(xml, footerRelId) {
  const lastSectIdx = xml.lastIndexOf('<w:sectPr');
  if (lastSectIdx === -1) return xml;
  const endSectIdx = xml.indexOf('</w:sectPr>', lastSectIdx);
  if (endSectIdx === -1) return xml;

  let sectXml = xml.slice(lastSectIdx, endSectIdx + '</w:sectPr>'.length);

  // Update page margins to balanced Master Impaginato A4 geometry (18mm top/bottom, 17mm left/right)
  const newPgMar = '<w:pgMar w:top="1020" w:right="964" w:bottom="1020" w:left="964" w:header="567" w:footer="567" w:gutter="0"/>';
  if (/<w:pgMar\b[^>]*\/>/.test(sectXml)) {
    sectXml = sectXml.replace(/<w:pgMar\b[^>]*\/>/, newPgMar);
  }

  // Inject default footerReference if none exists (or update existing default footerReference)
  const footerRefTag = `<w:footerReference w:type="default" r:id="${footerRelId}"/>`;
  if (/<w:footerReference\s+w:type="default"[^>]*\/>/.test(sectXml)) {
    sectXml = sectXml.replace(/<w:footerReference\s+w:type="default"[^>]*\/>/, footerRefTag);
  } else {
    // In CT_SectPr, headerReference and footerReference come FIRST right after <w:sectPr...>
    sectXml = sectXml.replace(/(<w:sectPr[^>]*>)/, `$1${footerRefTag}`);
  }

  return xml.slice(0, lastSectIdx) + sectXml + xml.slice(endSectIdx + '</w:sectPr>'.length);
}

module.exports = {
  extractBodyParagraphsFromDocx,
  applyCorrectionsAndMasterLayout,
  PALETTE
};
