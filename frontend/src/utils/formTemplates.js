// Helpers for filling the team's official Excel forms. The forms in src/assets/templates are the
// source of truth for layout, so every report is made by opening the real template and filling cells.
import ExcelJS from 'exceljs';
import JSZip from 'jszip';

import tplDaily from '../assets/templates/daily-occupancy.xlsx?url';
import tplSummary from '../assets/templates/camp-summary.xlsx?url';
import tplRelocation from '../assets/templates/relocation.xlsx?url';
import tplMisconductReport from '../assets/templates/misconduct-report.xlsx?url';
import tplMisconductLog from '../assets/templates/misconduct-log.xlsx?url';
import tplMaintenance from '../assets/templates/maintenance-log.xlsx?url';
import tplMaterial from '../assets/templates/material-issuance.xlsx?url';

export const TEMPLATES = {
  daily: tplDaily,
  summary: tplSummary,
  relocation: tplRelocation,
  misconductReport: tplMisconductReport,
  misconductLog: tplMisconductLog,
  maintenance: tplMaintenance,
  material: tplMaterial
};

// Printed form footer (Issue / revision no, issue date, Material form no). Kept in the database and
// pushed in here by the app, so every export prints the current values.
let formFooter = { issueNo: 'Issue 2.0', issueDate: '13-Apr-2025', formNo: 'MSP 150/ Form 04' };
export const setFormFooter = (f) => { if (f) formFooter = { ...formFooter, ...f }; };
export const getFormFooter = () => formFooter;

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export async function loadTemplate(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not load the report template');
  const buffer = await res.arrayBuffer();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  ws.conditionalFormattings = [];
  return { wb, ws, buffer };
}

// ExcelJS writes print areas like $A1:$J29; Excel and LibreOffice expect $A$1:$J$29.
async function fixPrintAreas(zip) {
  const f = zip.file('xl/workbook.xml');
  if (!f) return;
  const xml = await f.async('string');
  const fixed = xml.replace(/(<definedName[^>]*name="_xlnm\.Print_Area"[^>]*>)([^<]*)(<\/definedName>)/g,
    (m, a, ref, c) => a + ref.replace(/\$?([A-Z]+)\$?(\d+)/g, '$$$1$$$2') + c);
  if (fixed !== xml) zip.file('xl/workbook.xml', fixed);
}

// ExcelJS drops the logo that the templates keep in the page header (a legacy VML drawing).
// Put it back into the saved file exactly as the template had it.
async function restoreHeaderImage(templateBuffer, outBuffer) {
  const oz0 = await JSZip.loadAsync(outBuffer);
  await fixPrintAreas(oz0);
  outBuffer = await oz0.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
  const tz = await JSZip.loadAsync(templateBuffer);
  const firstSheet = (zip) => Object.keys(zip.files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  const tSheetPath = firstSheet(tz);
  if (!tSheetPath) return outBuffer;
  const tSheetName = tSheetPath.split('/').pop();
  const tSheet = tz.file(tSheetPath);
  const tRels = tz.file(`xl/worksheets/_rels/${tSheetName}.rels`);
  if (!tSheet || !tRels) return outBuffer;
  const tSheetXml = await tSheet.async('string');
  const hf = tSheetXml.match(/<legacyDrawingHF\s+r:id="([^"]+)"/);
  if (!hf) return outBuffer;
  const tRelsXml = await tRels.async('string');
  const relTag = (tRelsXml.match(/<Relationship\b[^>]*>/g) || []).find(t => t.includes(`Id="${hf[1]}"`));
  const vmlTarget = relTag && (relTag.match(/Target="([^"]+)"/) || [])[1];
  if (!vmlTarget) return outBuffer;
  const vmlPath = 'xl/' + vmlTarget.replace(/^\.\.\//, '');
  const vmlFile = tz.file(vmlPath);
  if (!vmlFile) return outBuffer;
  const vmlName = vmlPath.split('/').pop();
  const vmlRelsFile = tz.file(`xl/drawings/_rels/${vmlName}.rels`);
  if (!vmlRelsFile) return outBuffer;
  let vmlRels = await vmlRelsFile.async('string');
  const imgTarget = (vmlRels.match(/Target="([^"]+)"/) || [])[1];
  const imgFile = imgTarget && tz.file('xl/' + imgTarget.replace(/^\.\.\//, ''));
  if (!imgFile) return outBuffer;
  const ext = imgTarget.split('.').pop().toLowerCase();

  const oz = await JSZip.loadAsync(outBuffer);
  oz.file('xl/drawings/hfDrawing1.vml', await vmlFile.async('string'));
  oz.file('xl/media/hfImage1.' + ext, await imgFile.async('uint8array'));
  vmlRels = vmlRels.replace(/Target="[^"]+"/, `Target="../media/hfImage1.${ext}"`);
  oz.file('xl/drawings/_rels/hfDrawing1.vml.rels', vmlRels);

  const relType = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing';
  const newRel = `<Relationship Id="rIdHF1" Type="${relType}" Target="../drawings/hfDrawing1.vml"/>`;
  const oSheetPath = firstSheet(oz);
  const oRelsPath = `xl/worksheets/_rels/${oSheetPath.split('/').pop()}.rels`;
  const oRelsFile = oz.file(oRelsPath);
  if (oRelsFile) {
    const x = await oRelsFile.async('string');
    oz.file(oRelsPath, x.replace('</Relationships>', newRel + '</Relationships>'));
  } else {
    oz.file(oRelsPath,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${newRel}</Relationships>`);
  }

  let sheetXml = await oz.file(oSheetPath).async('string');
  const tag = '<legacyDrawingHF r:id="rIdHF1"/>';
  const after = sheetXml.search(/<(picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b/);
  sheetXml = after >= 0 ? sheetXml.slice(0, after) + tag + sheetXml.slice(after) : sheetXml.replace('</worksheet>', tag + '</worksheet>');
  oz.file(oSheetPath, sheetXml);

  let types = await oz.file('[Content_Types].xml').async('string');
  const addDefault = (extension, contentType) => {
    if (!new RegExp(`<Default[^>]*Extension="${extension}"`, 'i').test(types)) {
      types = types.replace(/(<Types[^>]*>)/, `$1<Default Extension="${extension}" ContentType="${contentType}"/>`);
    }
  };
  addDefault('vml', 'application/vnd.openxmlformats-officedocument.vmlDrawing');
  addDefault(ext, ext === 'png' ? 'image/png' : 'image/jpeg');
  oz.file('[Content_Types].xml', types);

  return oz.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
}

export async function saveFromTemplate(wb, templateBuffer, filename) {
  const raw = await wb.xlsx.writeBuffer();
  const fixed = await restoreHeaderImage(templateBuffer, raw);
  const blob = new Blob([fixed], { type: XLSX_TYPE });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

// Footer: left = "Issue / revision no / date" (and, for the Material form, the right = form no).
export function applyFooter(ws, { withFormNo = false } = {}) {
  const hf = ws.headerFooter;
  if (!hf || !hf.oddFooter) return;
  const f = formFooter;
  const left = `${f.issueNo}/ ${f.issueDate}`;
  const safe = (t) => (/^\d/.test(t) ? ` ${t}` : t);
  let footer = hf.oddFooter.replace(/(&L(?:&"[^"]*")?(?:&\d+)?)[^&]*(?=&C)/, (m, p1) => p1 + safe(left));
  if (withFormNo) footer = footer.replace(/(&R(?:&"[^"]*")?(?:&\d+)?)[^&]*$/, (m, p1) => p1 + safe(f.formNo));
  hf.oddFooter = footer;
}

// Header: fill "Doc. Ref. No.:" and "Date:" that the templates print at the top right.
export function applyHeaderRefDate(ws, docRef, dateText, { refOnOwnLine = false } = {}) {
  const hf = ws.headerFooter;
  if (!hf || !hf.oddHeader) return;
  let h = hf.oddHeader;
  if (docRef) {
    // keep the template's line breaks; the value goes on the same line, or on the line below when the title is close
    h = refOnOwnLine
      ? h.replace(/(Doc\. Ref\. No\.:?)[ \t]*\n/, (m, a) => `${a}\n${docRef}\n`)
      : h.replace(/(Doc\. Ref\. No\.:?)[ \t]*/, (m, a) => `${a} ${docRef}`);
  }
  if (dateText) h = h.replace(/(\nDate:)[ \t]*/, (m, a) => `${a} ${dateText}`);
  hf.oddHeader = h;
}

export const todayIso = () => new Date().toISOString().split('T')[0];

// Set a value but keep the template's formatting; optionally force alignment when the template left it blank.
export function put(ws, address, value, align) {
  const cell = ws.getCell(address);
  cell.value = value === undefined || value === null ? '' : value;
  if (align) {
    cell.alignment = { ...(cell.alignment || {}), horizontal: align, indent: 0, vertical: (cell.alignment && cell.alignment.vertical) || 'middle' };
  }
  return cell;
}

const colLetter = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const colIndex = (s) => s.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0);
const parseRange = (r) => {
  const m = r.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/);
  return { c1: colIndex(m[1]), r1: +m[2], c2: colIndex(m[3] || m[1]), r2: +(m[4] || m[2]) };
};

const cloneStyle = (style) => JSON.parse(JSON.stringify(style || {}));

// Copy one row's look (cell styles, merges, height) onto another row, without values.
export function cloneRowLook(ws, srcRow, dstRow, lastCol) {
  const src = ws.getRow(srcRow), dst = ws.getRow(dstRow);
  if (src.height) dst.height = src.height;
  for (let c = 1; c <= lastCol; c++) {
    const s = src.getCell(c), d = dst.getCell(c);
    d.style = cloneStyle(s.style);
  }
  (ws.model.merges || []).forEach(m => {
    const r = parseRange(m);
    if (r.r1 === srcRow && r.r2 === srcRow && r.c1 !== r.c2) ws.mergeCells(dstRow, r.c1, dstRow, r.c2);
  });
}

// Add `extra` rows under a list. The template's last row carries the table's thick bottom edge, so the
// edge moves to the new last row and the old last row takes the normal row look.
export function extendTableRows(ws, lastRow, extra, lastCol) {
  // the template's last row is set in bold; make it read like the rows above it
  for (let c = 1; c <= lastCol; c++) {
    const above = ws.getRow(lastRow - 1).getCell(c).font;
    if (above) ws.getRow(lastRow).getCell(c).font = cloneStyle(above);
  }
  if (extra <= 0) return;
  const grab = (r) => ({
    height: ws.getRow(r).height,
    styles: Array.from({ length: lastCol }, (_, c) => cloneStyle(ws.getRow(r).getCell(c + 1).style))
  });
  const apply = (r, look) => {
    if (look.height) ws.getRow(r).height = look.height;
    look.styles.forEach((st, c) => { ws.getRow(r).getCell(c + 1).style = cloneStyle(st); });
  };
  const lastLook = grab(lastRow), bodyLook = grab(lastRow - 1);
  const merges = (ws.model.merges || []).map(parseRange).filter(r => r.r1 === lastRow && r.r2 === lastRow && r.c1 !== r.c2);
  apply(lastRow, bodyLook);
  for (let i = 1; i <= extra; i++) {
    const dst = lastRow + i;
    apply(dst, i === extra ? lastLook : bodyLook);
    merges.forEach(m => ws.mergeCells(dst, m.c1, dst, m.c2));
  }
}

// Move everything from `fromRow` to the end of the sheet down by `by` rows (values, looks, merges, heights).
// Used to make room when a list is longer than the rows the template provides.
export function shiftRowsDown(ws, fromRow, toRow, by, lastCol) {
  if (by <= 0) return;
  const merges = (ws.model.merges || []).map(parseRange).filter(r => r.r1 >= fromRow && r.r2 <= toRow);
  merges.forEach(r => ws.unMergeCells(r.r1, r.c1, r.r2, r.c2));
  for (let r = toRow; r >= fromRow; r--) {
    const s = ws.getRow(r), d = ws.getRow(r + by);
    d.height = s.height;
    for (let c = 1; c <= lastCol; c++) {
      const sc = s.getCell(c), dc = d.getCell(c);
      dc.value = sc.value;
      dc.style = cloneStyle(sc.style);
      sc.value = null;
    }
  }
  merges.forEach(r => ws.mergeCells(r.r1 + by, r.c1, r.r2 + by, r.c2));
}

export const setPrintArea = (ws, range) => { ws.pageSetup.printArea = range; };
export { colLetter };
