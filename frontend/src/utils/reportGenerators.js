import ExcelJS from 'exceljs';
import dhowLogoImg from '../assets/dhow-logo.png';
import {
  TEMPLATES, loadTemplate, saveFromTemplate, applyFooter, applyHeaderRefDate, put, todayIso,
  extendTableRows, shiftRowsDown, setPrintArea, setFormFooter, colLetter, getFormFooter
} from './formTemplates';
export { setFormFooter };
import { ACTIVITY_SECTIONS, SUMMARY_LINES } from './activityReport';

// Helper: Trigger browser download from ExcelJS workbook
async function downloadWorkbook(wb, filename) {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

// Helper: Embed Dhow Logo into ExcelJS workbook
async function addLogoToWorkbook(wb, ws, tl = { col: 1, row: 0 }, ext = { width: 110, height: 45 }) {
  try {
    const response = await fetch(dhowLogoImg);
    const arrayBuffer = await response.arrayBuffer();
    const logoId = wb.addImage({
      buffer: arrayBuffer,
      extension: 'png'
    });
    ws.addImage(logoId, { tl, ext });
  } catch (e) {
    console.warn('Could not embed logo image into Excel:', e);
  }
}

const thinBorder = {
  top: { style: 'thin', color: { argb: 'FF000000' } },
  left: { style: 'thin', color: { argb: 'FF000000' } },
  bottom: { style: 'thin', color: { argb: 'FF000000' } },
  right: { style: 'thin', color: { argb: 'FF000000' } }
};

const headerFill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF2F4F8' }
};

// ============================================================================
// PRINT ISOLATION ENGINE (Prints ONLY the Excel-styled Sheet or Preview Modal)
// ============================================================================
export function printFormattedElement(elementId, docTitle = 'Al-Dhow Official Report', isLandscape = false, options = {}) {
  const el = document.getElementById(elementId);
  if (!el) {
    window.print();
    return;
  }

  // fit: 'page' = shrink so the whole document sits on ONE A4 sheet (forms, reports)
  //      'flow' = keep full size and let long documents run onto more A4 pages (invoices)
  const fit = options.fit === 'flow' ? 'flow' : 'page';
  const MARGIN_MM = 8;
  const MM_TO_PX = 96 / 25.4;
  const pageW = (isLandscape ? 297 : 210) - MARGIN_MM * 2;
  const pageH = (isLandscape ? 210 : 297) - MARGIN_MM * 2;
  const printableW = Math.floor(pageW * MM_TO_PX);
  const printableH = Math.floor(pageH * MM_TO_PX) - 6; // small safety gap so nothing spills onto a blank page

  // Reuse the app's own stylesheets so the print matches the on-screen preview exactly.
  const styleTags = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
    .map(n => n.outerHTML)
    .join('\n');

  // Hidden iframe instead of a popup window: no popup blockers, and the app page is never printed by mistake.
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${printableW}px;height:${printableH}px;border:0;visibility:hidden;`;
  document.body.appendChild(frame);
  const cleanup = () => { setTimeout(() => { if (frame.parentNode) frame.parentNode.removeChild(frame); }, 500); };

  const doc = frame.contentDocument || frame.contentWindow.document;
  doc.open();
  doc.write(`<!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${docTitle}</title>
        ${styleTags}
        <style>
          @page { size: A4 ${isLandscape ? 'landscape' : 'portrait'}; margin: ${MARGIN_MM}mm; }
          html, body { margin: 0; padding: 0; background: #ffffff; color: #000000; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; box-sizing: border-box; }
          #${elementId} {
            width: ${printableW}px !important;
            max-width: none !important;
            margin: 0 !important;
            border: none !important;
            box-shadow: none !important;
            padding: 0 !important;
            overflow: visible !important;
            background: #ffffff;
          }
          table { border-collapse: collapse; }
          tr, td, th { page-break-inside: avoid; break-inside: avoid; }
          thead { display: table-header-group; }
          img { max-width: 100%; object-fit: contain; }
          .no-print, [data-no-print="true"] { display: none !important; }
          input, textarea { border: none !important; background: transparent !important; font-family: inherit; }
        </style>
      </head>
      <body>${el.outerHTML}</body>
    </html>`);
  doc.close();

  const run = () => {
    try {
      const target = doc.getElementById(elementId);
      if (target) {
        let zoom = 1;
        // 1) too wide for the sheet -> shrink to the width
        if (target.scrollWidth > printableW) zoom = printableW / target.scrollWidth;
        // 2) forms and reports -> also shrink until everything is on a single page
        if (fit === 'page') {
          const h = target.scrollHeight * zoom;
          if (h > printableH) zoom *= printableH / h;
        }
        zoom = Math.max(zoom, 0.45);
        if (zoom < 1) target.style.zoom = String(zoom);
      }
      const win = frame.contentWindow;
      win.focus();
      win.addEventListener('afterprint', cleanup);
      win.print();
      setTimeout(cleanup, 60000);
    } catch (err) {
      console.error('Print failed:', err);
      cleanup();
    }
  };

  // Wait until the stylesheets and images in the frame are ready before measuring.
  const waitForAssets = () => {
    const links = Array.from(doc.querySelectorAll('link[rel="stylesheet"]'));
    const pendingCss = links.some(l => !l.sheet);
    const pendingImgs = Array.from(doc.images).some(i => !i.complete);
    if (pendingCss || pendingImgs) { setTimeout(waitForAssets, 60); return; }
    setTimeout(run, 120);
  };
  waitForAssets();
}
// ============================================================================
// REPORTS BELOW ARE FILLED INTO THE TEAM'S OFFICIAL EXCEL FORMS (see formTemplates.js)
// ============================================================================

// ============================================================================
// 1. CAMP OCCUPANCY SUMMARY STATUS (Form 05)
// ============================================================================
export async function exportCampOccupancySummary(camps, occupants, leaveLogs, rtdLogs, meta = {}) {
  const { wb, ws, buffer } = await loadTemplate(TEMPLATES.summary);
  const FIRST = 5, TEMPLATE_ROWS = 33, LAST_COL = 10;
  const rows = camps.length;
  const extra = Math.max(0, rows - TEMPLATE_ROWS);
  if (extra > 0) shiftRowsDown(ws, FIRST + TEMPLATE_ROWS, 47, extra, LAST_COL);
  extendTableRows(ws, FIRST + TEMPLATE_ROWS - 1, extra, LAST_COL);
  const off = extra;

  const today = new Date();
  const todayCell = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  put(ws, 'H2', todayCell);

  camps.forEach((camp, i) => {
    const r = FIRST + i;
    let cap = 0;
    camp.floors.forEach(fl => fl.flats.forEach(ft => ft.rooms.forEach(rm => { cap += rm.capacity; })));
    const inCamp = occupants.filter(o => o.campNo === camp.campNo);
    const onJob = inCamp.filter(o => o.employeeStatus === 'On Job').length;
    const onLeave = inCamp.filter(o => o.employeeStatus === 'On Leave').length;
    const rtdCount = rtdLogs.filter(x => x.vacatedCampNo === camp.campNo).length;
    put(ws, `B${r}`, i + 1, 'center');
    put(ws, `C${r}`, `${camp.campNo} (${camp.campArea})`, 'left');
    put(ws, `D${r}`, cap, 'center');
    put(ws, `E${r}`, onJob + onLeave, 'center');
    put(ws, `F${r}`, onLeave, 'center');
    put(ws, `G${r}`, rtdCount, 'center');
    put(ws, `H${r}`, `${cap - (onJob + onLeave)} Beds Vacant`, 'left');
  });

  if (meta.inspectionType) put(ws, 'D' + (40 + off), meta.inspectionType);
  if (meta.conductedAt) put(ws, 'G' + (40 + off), meta.conductedAt);
  put(ws, 'D' + (41 + off), today.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }).replace(/ /g, '/'));
  if (meta.remarks) put(ws, 'B' + (44 + off), `Remarks: ${meta.remarks}`);
  if (meta.approverName) put(ws, 'B' + (47 + off), `Name: ${meta.approverName}`);

  if (extra > 0) setPrintArea(ws, `A1:J${48 + off}`);
  applyFooter(ws);
  if (meta.activity) await addActivitySheet(wb, meta.activity);
  await saveFromTemplate(wb, buffer, `Camp Occupancy Summary Status - ${todayIso()}.xlsx`);
}

// ============================================================================
// 2. DAILY OCCUPANCY REPORT (Form 03)
// ============================================================================
export async function exportDailyOccupancyReport(activeCamp, occupants, meta = {}) {
  const { wb, ws, buffer } = await loadTemplate(TEMPLATES.daily);
  const FIRST = 5, TEMPLATE_ROWS = 22, LAST_COL = 10;
  const list = occupants.filter(o => o.campNo === activeCamp?.campNo);
  const extra = Math.max(0, list.length - TEMPLATE_ROWS);
  if (extra > 0) shiftRowsDown(ws, FIRST + TEMPLATE_ROWS, 29, extra, LAST_COL);
  extendTableRows(ws, FIRST + TEMPLATE_ROWS - 1, extra, LAST_COL);
  if (extra > 0) setPrintArea(ws, `A1:J${29 + extra}`);

  put(ws, 'D1', activeCamp?.campNo || '');
  put(ws, 'H1', activeCamp?.campArea || '');

  list.forEach((occ, i) => {
    const r = FIRST + i;
    put(ws, `A${r}`, i + 1, 'center');
    put(ws, `B${r}`, occ.employeeId, 'center');
    put(ws, `C${r}`, occ.employeeName, 'left');
    put(ws, `D${r}`, occ.title, 'left');
    put(ws, `E${r}`, occ.costCenter, 'center');
    put(ws, `F${r}`, occ.roomNo, 'center');
    put(ws, `G${r}`, occ.employeeStatus, 'center');
    put(ws, `H${r}`, occ.entryDate ? String(occ.entryDate).slice(0, 10) : '', 'center');
    put(ws, `I${r}`, occ.exitDate ? String(occ.exitDate).slice(0, 10) : '-', 'center');
    if (meta.enteredBy) put(ws, `J${r}`, meta.enteredBy, 'center');
  });

  applyHeaderRefDate(ws, '', todayIso());
  applyFooter(ws);
  if (meta.activity) await addActivitySheet(wb, meta.activity);
  await saveFromTemplate(wb, buffer, `Daily Occupancy Report - ${activeCamp?.campNo || 'CAMP'} - ${todayIso()}.xlsx`);
}

// ============================================================================
// 3. MATERIAL ISSUANCE FORM (Form 04)
// ============================================================================
export async function exportMaterialIssuanceForm(occ, arrivalType = 'Local Residency Transfer', meta = {}) {
  const { wb, ws, buffer } = await loadTemplate(TEMPLATES.material);
  const docRefNo = meta.docRef || occ.afrEntryRef || occ.afrLogNo || '150-04';
  const matIssued = meta.materials || occ.materialsIssued || { mattress: true, pillow: true, bedsheet: true, blanket: true };
  const isOverseas = arrivalType === 'Overseas';
  const arrival = occ.entryDate ? String(occ.entryDate).slice(0, 10) : todayIso();
  if (meta.footer) setFormFooter(meta.footer);

  put(ws, 'U1', docRefNo);
  put(ws, 'U3', todayIso());
  put(ws, 'M8', isOverseas ? '✓' : '', 'center');
  put(ws, 'R8', !isOverseas ? '✓' : '', 'center');
  put(ws, 'V8', arrival, 'center');

  put(ws, 'B11', occ.costCenter || '', 'center');
  put(ws, 'C11', occ.employeeId || '', 'center');
  put(ws, 'E11', occ.employeeName || '', 'center');
  put(ws, 'G11', occ.nationality || '', 'center');
  put(ws, 'J11', [occ.passportNo, occ.civilId].filter(Boolean).join(' / '), 'center');
  put(ws, 'R11', `${occ.title || ''}${occ.roomGrade ? ` (${occ.roomGrade})` : ''}`, 'center');

  ['mattress', 'pillow', 'bedsheet', 'blanket'].forEach((key, idx) => {
    const r = 15 + idx;
    const issued = matIssued[key] !== false;
    put(ws, `G${r}`, issued ? 1 : '', 'center');
    put(ws, `H${r}`, issued ? '' : '✓', 'center');
  });
  put(ws, 'K15', `${docRefNo} (${todayIso()})`, 'center');
  put(ws, 'R15', occ.campNo || '', 'center');
  put(ws, 'W15', occ.roomNo || '', 'center');

  applyFooter(ws, { withFormNo: true });
  await saveFromTemplate(wb, buffer, `Material Issuance Form - ${occ.employeeId} - ${occ.employeeName}.xlsx`);
}

// ============================================================================
// 4. OCCUPANTS RELOCATION FORM (Form 06)
// ============================================================================
export async function exportOccupantsRelocationForm(relocationRecords, meta = {}) {
  const { wb, ws, buffer } = await loadTemplate(TEMPLATES.relocation);
  const FIRST = 3, TEMPLATE_ROWS = 26, LAST_COL = 15;
  const list = Array.isArray(relocationRecords) ? relocationRecords : [relocationRecords];
  const extra = Math.max(0, list.length - TEMPLATE_ROWS);
  if (extra > 0) shiftRowsDown(ws, FIRST + TEMPLATE_ROWS, 35, extra, LAST_COL);
  extendTableRows(ws, FIRST + TEMPLATE_ROWS - 1, extra, LAST_COL);
  if (extra > 0) setPrintArea(ws, `A1:O${35 + extra}`);

  list.forEach((rec, i) => {
    const r = FIRST + i;
    const refText = rec.docRef ? `[Ref: ${rec.docRef}] ` : '';
    put(ws, `B${r}`, i + 1, 'center');
    put(ws, `C${r}`, rec.employeeId, 'center');
    put(ws, `D${r}`, rec.employeeName, 'left');
    put(ws, `H${r}`, rec.title || 'Staff', 'center');
    put(ws, `J${r}`, rec.fromRoom || rec.oldRoomNo, 'center');
    put(ws, `K${r}`, rec.toRoom || rec.newRoomNo, 'center');
    put(ws, `L${r}`, rec.relocationDate || todayIso(), 'center');
    put(ws, `M${r}`, `${refText}${rec.reason || 'Camp Reallocation'}`, 'left');
    // the template's From / To / Remarks columns are narrow: wrap long text and give the row the height it needs
    const wrap = (addr) => { const c = ws.getCell(addr); c.alignment = { ...(c.alignment || {}), wrapText: true }; };
    ['D', 'H', 'J', 'K', 'M'].forEach(col => wrap(`${col}${r}`));
    const lines = Math.max(
      Math.ceil(String(rec.fromRoom || rec.oldRoomNo || '').length / 12),
      Math.ceil(String(rec.toRoom || rec.newRoomNo || '').length / 8),
      Math.ceil(`${refText}${rec.reason || 'Camp Reallocation'}`.length / 22), 1);
    if (lines > 1) ws.getRow(r).height = Math.min(lines, 5) * 14;
  });

  const docRef = list.length === 1 ? list[0].docRef : '';
  applyHeaderRefDate(ws, docRef, todayIso());
  applyFooter(ws);
  await saveFromTemplate(wb, buffer, `Occupants Relocation Form - ${todayIso()}.xlsx`);
}

// ============================================================================
// 5. ACCOMMODATION MISCONDUCT REPORT (Form 09)
// ============================================================================
export async function exportAccommodationMisconductReport(incident) {
  const { wb, ws, buffer } = await loadTemplate(TEMPLATES.misconductReport);
  put(ws, 'E3', incident.campNo || '');
  put(ws, 'K3', incident.incidentDate || todayIso());
  put(ws, 'E4', incident.incidentLocation || incident.location || '');
  put(ws, 'K4', incident.incidentTime || '');
  put(ws, 'E5', incident.employeeName || '');
  put(ws, 'K5', incident.employeeId || '');
  put(ws, 'E6', incident.title || '');
  put(ws, 'K6', [incident.division, incident.costCenter].filter(Boolean).join(' / '));
  put(ws, 'E7', incident.roomNo || '');
  put(ws, 'K7', incident.contactNo || '');

  const desc = ws.getCell('B10');
  desc.value = incident.description || '';
  desc.alignment = { ...(desc.alignment || {}), horizontal: 'left', vertical: 'top', wrapText: true };

  if (incident.witnessName) {
    put(ws, 'B17', 1, 'center');
    put(ws, 'C17', incident.witnessName);
    put(ws, 'F17', incident.witnessId || '', 'center');
    put(ws, 'H17', incident.witnessRoom || '', 'center');
    put(ws, 'K17', incident.witnessPhone || '', 'center');
  }

  if (incident.reportedBy) {
    ws.mergeCells('B23:E23');
    const n = put(ws, 'B23', incident.reportedBy);
    n.alignment = { horizontal: 'center', vertical: 'bottom' };
    ws.mergeCells('K23:L23');
    const d = put(ws, 'K23', todayIso());
    d.alignment = { horizontal: 'center', vertical: 'bottom' };
  }

  applyHeaderRefDate(ws, incident.docRef || '', '', { refOnOwnLine: true });
  applyFooter(ws);
  await saveFromTemplate(wb, buffer, `Accommodation Misconduct Report - ${incident.employeeId} - ${todayIso()}.xlsx`);
}

// ============================================================================
// 6. MISCONDUCT REPORT LOG
// ============================================================================
export async function exportMisconductLog(misconductLogs) {
  const { wb, ws, buffer } = await loadTemplate(TEMPLATES.misconductLog);
  const border = { style: 'thin', color: { argb: 'FF000000' } };
  misconductLogs.forEach((item, i) => {
    const r = 3 + i;
    const vals = [i + 1, item.employeeId, item.employeeName, item.title || 'Staff', item.incidentDate, item.incidentLocation,
      item.typeOfViolation, item.docRef || `DISC-${item.employeeId}`, item.costCenter, item.remarks];
    vals.forEach((v, idx) => {
      const cell = ws.getCell(r, idx + 1);
      cell.value = v === undefined || v === null ? '' : v;
      cell.font = { name: 'Calibri', size: 11 };
      cell.border = { top: border, left: border, bottom: border, right: border };
      cell.alignment = { vertical: 'middle', wrapText: idx === 9, horizontal: idx === 0 ? 'center' : undefined };
    });
  });
  await saveFromTemplate(wb, buffer, `Accommodation Misconduct Report Log - ${todayIso()}.xlsx`);
}

// ============================================================================
// 7. MAINTENANCE LOG
// ============================================================================
export async function exportMaintenanceLog(maintenanceRecords) {
  const { wb, ws, buffer } = await loadTemplate(TEMPLATES.maintenance);
  const FIRST = 4, TEMPLATE_ROWS = 20, LAST_COL = 16;
  const extra = Math.max(0, maintenanceRecords.length - TEMPLATE_ROWS);
  extendTableRows(ws, FIRST + TEMPLATE_ROWS - 1, extra, LAST_COL);
  if (extra > 0) setPrintArea(ws, `A1:P${FIRST + TEMPLATE_ROWS - 1 + extra}`);

  maintenanceRecords.forEach((item, i) => {
    const r = FIRST + i;
    const vals = [
      item.id, item.date, item.month, item.issueDetails, item.reportedByEmpId,
      item.employeeName, item.floorNo, item.flatCode, item.roomNo,
      item.areaFacility || 'Bedroom AC', item.inspectedBy, item.actionTakenBy,
      item.status, item.replacedMaterialCost || '0.000', item.chargeToEmpId || 'N/A', item.remarks
    ];
    vals.forEach((v, idx) => put(ws, `${colLetter(idx + 1)}${r}`, v));
  });

  const now = new Date();
  const monthName = now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const hf = ws.headerFooter;
  if (hf && hf.oddHeader) {
    hf.oddHeader = hf.oddHeader
      .replace(/Date:\s*\.+\s*/, `Date: ${todayIso()}   `)
      .replace(/Month:\s*\.+/, `Month: ${monthName}`);
  }
  await saveFromTemplate(wb, buffer, `Accommodation Maintenance Log - ${todayIso()}.xlsx`);
}


// ============================================================================
// CAMP ACTIVITY (day / week / month): its own sheet, added to the Daily, Weekly and Monthly reports
// and also downloadable on its own
// ============================================================================
async function addActivitySheet(wb, report) {
  const ws = wb.addWorksheet('Camp Activity', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
  });
  ws.columns = [10, 13, 13, 26, 22, 18, 16, 16, 28, 16].map(width => ({ width }));
  const font = (bold = false, size = 10) => ({ name: 'Calibri', size, bold });
  await addLogoToWorkbook(wb, ws, { col: 0.1, row: 0.1 }, { width: 90, height: 38 });
  ws.mergeCells('C1:I1');
  ws.getCell('C1').value = 'CAMP ACTIVITY REPORT';
  ws.getCell('C1').font = font(true, 14);
  ws.getCell('C1').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 34;
  ws.mergeCells('C2:I2');
  ws.getCell('C2').value = `${report.label}  |  ${report.campLabel}`;
  ws.getCell('C2').font = font(true, 11);
  ws.getCell('C2').alignment = { horizontal: 'center' };

  let r = 4;
  const headRow = (labels, startCol = 1) => labels.forEach((h, i) => {
    const c = ws.getCell(r, startCol + i);
    c.value = h; c.font = font(true); c.fill = headerFill; c.border = thinBorder;
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  const valueRow = (vals, startCol = 1, center = false) => vals.forEach((v, i) => {
    const c = ws.getCell(r, startCol + i);
    c.value = v === undefined || v === null ? '' : v; c.font = font(); c.border = thinBorder;
    c.alignment = { vertical: 'middle', wrapText: true, horizontal: center ? 'center' : undefined };
  });

  headRow(['', 'Start', 'End', 'Total beds', 'Vacant at end'], 1); ws.getCell(r, 1).value = 'Beds';
  r += 1;
  valueRow(['Occupied', report.occupancy.opening, report.occupancy.closing, report.occupancy.capacity, report.occupancy.vacant], 1, true);
  r += 2;
  headRow(SUMMARY_LINES.map(([, l]) => l), 1);
  ws.getRow(r).height = 30;
  r += 1;
  valueRow(SUMMARY_LINES.map(([k]) => report.counts[k]), 1, true);
  r += 2;

  const total = Object.values(report.counts).reduce((a, b) => a + b, 0);
  if (total === 0) { ws.getCell(r, 1).value = 'No camp activity was recorded in this period.'; ws.getCell(r, 1).font = font(false, 10); }

  ACTIVITY_SECTIONS.filter(s => report.sections[s.key].length > 0).forEach(s => {
    ws.getCell(r, 1).value = `${s.title} - ${report.sections[s.key].length}`;
    ws.getCell(r, 1).font = font(true, 11);
    r += 1;
    headRow(['Sl', ...s.cols.map(([h]) => h)], 1);
    r += 1;
    report.sections[s.key].forEach((row, i) => {
      valueRow([i + 1, ...s.cols.map(([, get]) => get(row))], 1);
      ws.getCell(r, 1).alignment = { horizontal: 'center', vertical: 'middle' };
      r += 1;
    });
    r += 1;
  });
  // sign-off block + issue footer
  r += 1;
  ['Prepared by', 'Checked by', 'Approved by'].forEach((t, i) => {
    const col = 1 + i * 3;
    ws.mergeCells(r, col, r, col + 2);
    const h = ws.getCell(r, col); h.value = t; h.font = font(true); h.fill = headerFill; h.alignment = { horizontal: 'center' };
    ws.mergeCells(r + 1, col, r + 3, col + 2);
    const b = ws.getCell(r + 1, col); b.value = 'Name:\n\nSignature:\n\nDate:'; b.font = font(); b.alignment = { vertical: 'top', wrapText: true };
    for (let rr = r; rr <= r + 3; rr++) for (let cc = col; cc <= col + 2; cc++) ws.getCell(rr, cc).border = thinBorder;
  });
  ws.getRow(r + 1).height = 18; ws.getRow(r + 2).height = 18; ws.getRow(r + 3).height = 18;
  const f = getFormFooter();
  ws.headerFooter = { oddFooter: `&L&8${String(f.issueNo + '/ ' + f.issueDate).replace(/&/g, '&&')}&C&8Page &P of &N` };
  return ws;
}

export async function exportCampActivityReport(report) {
  const wb = new ExcelJS.Workbook();
  await addActivitySheet(wb, report);
  await downloadWorkbook(wb, `Camp Activity Report - ${report.label.replace(/[\/:*?"<>|]/g, '-')} - ${report.campLabel}.xlsx`);
}

// ============================================================================
// 8. OCCUPANTS IMPORT TEMPLATE (Downloadable Sample Spreadsheet)
// ============================================================================
export async function exportImportTemplate() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Occupants Template', {
    pageSetup: { paperSize: 9, orientation: 'landscape' }
  });

  ws.columns = [
    { width: 16 }, // Employee ID
    { width: 26 }, // Employee Name
    { width: 16 }, // Kuwait Civil ID
    { width: 18 }, // Passport Number
    { width: 16 }, // Nationality
    { width: 18 }, // Mobile Number
    { width: 22 }, // Job Title
    { width: 24 }, // Employee Productive Type
    { width: 12 }, // Camp No
    { width: 16 }, // Flat Code
    { width: 12 }, // Room No
    { width: 14 }, // Room Grade
    { width: 14 }, // Division
    { width: 20 }, // Project Cost Center
    { width: 14 }, // Entry Date
    { width: 26 }, // Emergency Contact Name
    { width: 20 }  // Emergency Contact Phone
  ];

  const headers = [
    'Employee ID', 'Employee Name', 'Kuwait Civil ID', 'Passport Number',
    'Nationality', 'Mobile Number', 'Job Title', 'Employee Productive Type',
    'Camp No', 'Flat Code', 'Room No', 'Room Grade', 'Division', 'Project Cost Center', 'Entry Date',
    'Emergency Contact Name', 'Emergency Contact Phone'
  ];

  ws.addRow(headers);
  ws.getRow(1).font = { name: 'Calibri', size: 10, bold: true };
  ws.getRow(1).fill = headerFill;

  const sampleRow = [
    '6410', 'Kamineni Lohith', '298121003412', 'PK4491823',
    'India', '+965 99882211', 'Site Engineer', 'Direct Employee (DE)',
    'CAMP-01', '1-01-01-NM', '1-01-01-B', 'Non-Manual', 'IDS', '1IDS038-KIPIC', '2026-11-15',
    'Ravi Kumar (Father)', '+91 98765 43210'
  ];
  ws.addRow(sampleRow);
  ws.getRow(2).font = { name: 'Calibri', size: 10 };

  ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q'].forEach(col => {
    ws.getCell(`${col}1`).border = thinBorder;
    ws.getCell(`${col}2`).border = thinBorder;
  });

  await downloadWorkbook(wb, 'Dhow_Occupants_Import_Template.xlsx');
}

// ============================================================================
// CAMP VACATED LOG (everyone who left the camp, with the month filter applied by the caller)
// ============================================================================
export async function exportVacatedLog(rows, periodLabel = 'All months') {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Vacated Log', {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
  });
  const headers = ['Sl', 'Emp ID', 'Name', 'Designation', 'Grade', 'Cost Center', 'Division', 'Camp', 'Room', 'Entry Date', 'Exit Date', 'Days Stayed', 'Exit Type', 'Reason / Remarks', 'Recorded By'];
  ws.columns = [6, 11, 24, 20, 12, 18, 10, 11, 13, 12, 12, 11, 20, 30, 16].map(width => ({ width }));
  await addLogoToWorkbook(wb, ws, { col: 0.2, row: 0.1 }, { width: 90, height: 38 });
  ws.mergeCells('C1:O1');
  ws.getCell('C1').value = `CAMP VACATED LOG - ${periodLabel}`;
  ws.getCell('C1').font = { name: 'Calibri', size: 14, bold: true };
  ws.getCell('C1').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 34;
  headers.forEach((h, i) => {
    const cell = ws.getCell(2, i + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true };
    cell.fill = headerFill;
    cell.border = thinBorder;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  rows.forEach((v, i) => {
    const values = [i + 1, v.employeeId, v.employeeName, v.title, v.grade, v.costCenter, v.division, v.campNo, v.roomNo, v.entryDate, v.exitDate, v.daysStayed, v.exitType, v.remarks, v.recordedBy];
    values.forEach((val, c) => {
      const cell = ws.getCell(3 + i, c + 1);
      cell.value = val;
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: 10 };
    });
  });
  // sign-off block + issue footer
  const sr = 3 + rows.length + 2;
  ['Prepared by', 'Checked by', 'Approved by'].forEach((t, i) => {
    const col = 1 + i * 4;
    ws.mergeCells(sr, col, sr, col + 3);
    const h = ws.getCell(sr, col); h.value = t; h.font = { name: 'Calibri', size: 10, bold: true }; h.fill = headerFill; h.alignment = { horizontal: 'center' };
    ws.mergeCells(sr + 1, col, sr + 3, col + 3);
    const b = ws.getCell(sr + 1, col); b.value = 'Name:\n\nSignature:\n\nDate:'; b.font = { name: 'Calibri', size: 10 }; b.alignment = { vertical: 'top', wrapText: true };
    for (let rr = sr; rr <= sr + 3; rr++) for (let cc = col; cc <= col + 3; cc++) ws.getCell(rr, cc).border = thinBorder;
  });
  const vf = getFormFooter();
  ws.headerFooter = { oddFooter: `&L&8${String(vf.issueNo + '/ ' + vf.issueDate).replace(/&/g, '&&')}&C&8Page &P of &N` };
  const todayStr = new Date().toISOString().split('T')[0];
  await downloadWorkbook(wb, `Camp Vacated Log - ${periodLabel} - ${todayStr}.xlsx`);
}
