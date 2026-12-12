// Camp activity for a day, a week (Monday to Sunday) or a month: everything the system recorded
// that happened in the camp(s) in that period. Pure functions, no React.
import { toDay, dayToIso, buildStays } from './billing';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const iso10 = (v) => (v ? String(v).slice(0, 10) : '');
const fmt = (iso) => {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00Z');
  return `${String(d.getUTCDate()).padStart(2, '0')}-${MONTHS[d.getUTCMonth()].slice(0, 3)}-${d.getUTCFullYear()}`;
};

export const todayIsoLocal = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
};

// mode: 'day' | 'week' | 'month'; date: any ISO date inside the period
export const periodRange = (mode, date) => {
  const day = toDay(date) ?? toDay(todayIsoLocal());
  if (mode === 'week') {
    const dow = (new Date(day * 86400000).getUTCDay() + 6) % 7; // Monday = 0
    const from = day - dow;
    return { from: dayToIso(from), to: dayToIso(from + 6), label: `Week ${fmt(dayToIso(from))} to ${fmt(dayToIso(from + 6))} (Mon-Sun)` };
  }
  if (mode === 'month') {
    const d = new Date(day * 86400000);
    const y = d.getUTCFullYear(), m = d.getUTCMonth();
    const first = Math.floor(Date.UTC(y, m, 1) / 86400000);
    const last = Math.floor(Date.UTC(y, m + 1, 0) / 86400000);
    return { from: dayToIso(first), to: dayToIso(last), label: `${MONTHS[m]} ${y}` };
  }
  const dd = new Date(day * 86400000);
  return { from: dayToIso(day), to: dayToIso(day), label: `${DOW[dd.getUTCDay()]} ${fmt(dayToIso(day))}` };
};

const inRange = (iso, from, to) => !!iso && iso >= from && iso <= to;

const exitLabel = (t) => (t === 'Others' ? 'Left camp (Others)' : `RTD - ${t}`);

// Where was this employee on a given day (camp number), best effort
const campOnDay = (occ, iso) => {
  if (!occ) return '';
  const day = toDay(iso);
  const stays = buildStays(occ, toDay(todayIsoLocal()));
  const hit = stays.find(s => day >= s.start && day <= s.end);
  if (hit && hit.campNo) return hit.campNo;
  // not in a bed on that day (e.g. already left): use the last camp they were in up to that day
  const before = stays.filter(s => s.start <= day).sort((a, b) => b.start - a.start)[0];
  return (before && before.campNo) || (stays.length ? stays[stays.length - 1].campNo : '') || occ.campNo || '';
};

export function buildActivityReport({ mode, date, campNo = 'ALL', camps = [], occupants = [], leaveLogs = [], rtdLogs = [], maintenanceLogs = [], misconductLogs = [] }) {
  const { from, to, label } = periodRange(mode, date);
  const wanted = (c) => campNo === 'ALL' || !campNo || c === campNo;
  const empOf = (id) => occupants.find(o => o.employeeId === id);
  const person = (o) => ({ employeeId: o?.employeeId || '', employeeName: o?.employeeName || '', title: o?.title || '', costCenter: o?.costCenter || '' });

  const checkIns = [], roomChanges = [], campChanges = [];
  occupants.forEach(occ => {
    const closed = [...(occ.stayHistory || [])]
      .filter(h => h.startDate)
      .sort((a, b) => iso10(a.startDate).localeCompare(iso10(b.startDate)))
      .map(h => ({ campNo: h.campNo, roomNo: h.roomNo, start: iso10(h.startDate), reason: h.reason || '' }));
    const live = ['On Job', 'On Leave'].includes(occ.employeeStatus) && occ.campNo && occ.campNo !== 'UNASSIGNED' && occ.entryDate;
    const seq = live ? [...closed, { campNo: occ.campNo, roomNo: occ.roomNo, start: iso10(occ.entryDate), reason: '' }] : closed;
    seq.forEach((s, i) => {
      if (!inRange(s.start, from, to)) return;
      if (i === 0) {
        if (wanted(s.campNo)) checkIns.push({ date: s.start, ...person(occ), toCamp: s.campNo, toRoom: s.roomNo, note: '' });
        return;
      }
      const prev = seq[i - 1];
      if (prev.campNo !== s.campNo) {
        if (wanted(prev.campNo) || wanted(s.campNo)) campChanges.push({ date: s.start, ...person(occ), fromCamp: prev.campNo, fromRoom: prev.roomNo, toCamp: s.campNo, toRoom: s.roomNo, note: prev.reason });
      } else if (prev.roomNo !== s.roomNo) {
        if (wanted(s.campNo)) roomChanges.push({ date: s.start, ...person(occ), fromCamp: prev.campNo, fromRoom: prev.roomNo, toCamp: s.campNo, toRoom: s.roomNo, note: prev.reason });
      }
    });
  });

  const exits = rtdLogs
    .filter(r => inRange(iso10(r.rtdDate), from, to) && wanted(r.vacatedCampNo))
    .map(r => ({ date: iso10(r.rtdDate), ...person(empOf(r.employeeId)), employeeId: r.employeeId, employeeName: r.employeeName, costCenter: r.costCenter || empOf(r.employeeId)?.costCenter || '', fromCamp: r.vacatedCampNo, fromRoom: r.vacatedRoomNo, type: exitLabel(r.rtdType), note: r.remarks || '', by: r.recordedBy || '' }));

  // Leave where he left the camp: dated by the day he physically left (falls back to the leave start date)
  const awayLogs = leaveLogs.filter(l => !l.stayedInCamp);
  const leaves = awayLogs
    .filter(l => inRange(iso10(l.leftCampDate) || iso10(l.leaveStartDate), from, to) && wanted(l.campNo))
    .map(l => ({ date: iso10(l.leftCampDate) || iso10(l.leaveStartDate), ...person(empOf(l.employeeId)), employeeId: l.employeeId, employeeName: l.employeeName, fromCamp: l.campNo, fromRoom: l.roomNo, leaveStart: iso10(l.leaveStartDate), expectedReturn: iso10(l.expectedEndDate), note: l.remarks || '' }));

  const returns = awayLogs
    .filter(l => inRange(iso10(l.actualReturnDate), from, to) && wanted(l.campNo))
    .map(l => ({ date: iso10(l.actualReturnDate), ...person(empOf(l.employeeId)), employeeId: l.employeeId, employeeName: l.employeeName, fromCamp: l.campNo, fromRoom: l.roomNo, leaveStart: iso10(l.leaveStartDate), note: l.remarks || '' }));

  // Leave applied but he stayed in camp: still present, listed on its own
  const stayedLeaves = leaveLogs
    .filter(l => l.stayedInCamp && inRange(iso10(l.leaveStartDate), from, to) && wanted(l.campNo))
    .map(l => ({ date: iso10(l.leaveStartDate), ...person(empOf(l.employeeId)), employeeId: l.employeeId, employeeName: l.employeeName, fromCamp: l.campNo, fromRoom: l.roomNo, leaveEnd: iso10(l.expectedEndDate), note: l.remarks || '' }));

  const transfers = [];
  occupants.forEach(occ => {
    const hist = occ.costCenterHistory || [];
    hist.forEach((h, i) => {
      const d = iso10(h.endDate);
      if (!inRange(d, from, to)) return;
      const camp = campOnDay(occ, d);
      if (!wanted(camp)) return;
      transfers.push({ date: d, ...person(occ), fromCostCenter: h.costCenter, toCostCenter: i + 1 < hist.length ? hist[i + 1].costCenter : occ.costCenter, camp, note: h.reason || '' });
    });
  });

  const misconduct = misconductLogs
    .map(m => ({ m, emp: empOf(m.employeeId) }))
    .filter(({ m, emp }) => inRange(iso10(m.incidentDate), from, to) && wanted(campOnDay(emp, iso10(m.incidentDate))))
    .map(({ m, emp }) => ({ date: iso10(m.incidentDate), ...person(emp), employeeId: m.employeeId, camp: campOnDay(emp, iso10(m.incidentDate)), type: m.typeOfViolation, note: m.remarks || '' }));

  const maintenance = maintenanceLogs
    .map(m => {
      const reporter = empOf(m.reportedByEmpId);
      const byRoom = occupants.filter(o => o.roomNo === m.roomNo);
      const camp = (reporter && campOnDay(reporter, iso10(m.date))) || (byRoom.length === 1 ? byRoom[0].campNo : '');
      return { m, camp };
    })
    .filter(({ m, camp }) => inRange(iso10(m.date), from, to) && (campNo === 'ALL' || !campNo || camp === campNo))
    .map(({ m, camp }) => ({ date: iso10(m.date), camp, roomNo: m.roomNo, issue: m.issueDetails, reportedBy: m.reportedByEmpId || '', status: m.status }));

  // Beds occupied at the start and at the end of the period, worked out from the stay records
  const today = toDay(todayIsoLocal());
  const occupiedOn = (iso) => {
    const day = toDay(iso);
    let n = 0;
    occupants.forEach(occ => {
      const hit = buildStays(occ, today).find(s => day >= s.start && day <= s.end);
      if (hit && wanted(hit.campNo)) n += 1;
    });
    return n;
  };
  let capacity = 0;
  camps.filter(c => wanted(c.campNo)).forEach(c => c.floors.forEach(fl => fl.flats.forEach(ft => ft.rooms.forEach(rm => { capacity += rm.capacity; }))));
  const openingDay = dayToIso(toDay(from) - 1);
  const occupancy = { opening: occupiedOn(openingDay), closing: occupiedOn(to > todayIsoLocal() ? todayIsoLocal() : to), capacity };
  occupancy.vacant = Math.max(0, capacity - occupancy.closing);

  const byDate = (a, b) => a.date.localeCompare(b.date) || String(a.employeeId).localeCompare(String(b.employeeId));
  const sections = {
    checkIns: checkIns.sort(byDate), roomChanges: roomChanges.sort(byDate), campChanges: campChanges.sort(byDate), exits: exits.sort(byDate),
    leaves: leaves.sort(byDate), stayedLeaves: stayedLeaves.sort(byDate), returns: returns.sort(byDate), transfers: transfers.sort(byDate), misconduct: misconduct.sort(byDate), maintenance: maintenance.sort(byDate)
  };
  const counts = Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, v.length]));
  return { mode, from, to, label, campNo: campNo || 'ALL', campLabel: campNo && campNo !== 'ALL' ? campNo : 'All camps', occupancy, counts, sections };
}

// Section definitions shared by the on-screen report and the Excel export
export const ACTIVITY_SECTIONS = [
  { key: 'checkIns', title: 'Check-ins (new arrivals assigned a bed)', cols: [['Date', r => r.date], ['Emp ID', r => r.employeeId], ['Name', r => r.employeeName], ['Designation', r => r.title], ['Cost Center', r => r.costCenter], ['Camp', r => r.toCamp], ['Room', r => r.toRoom]] },
  { key: 'roomChanges', title: 'Room changes inside the camp (displacement)', cols: [['Date', r => r.date], ['Emp ID', r => r.employeeId], ['Name', r => r.employeeName], ['Camp', r => r.toCamp], ['From Room', r => r.fromRoom], ['To Room', r => r.toRoom], ['Reason', r => r.note]] },
  { key: 'campChanges', title: 'Camp changes (moved between camps)', cols: [['Date', r => r.date], ['Emp ID', r => r.employeeId], ['Name', r => r.employeeName], ['From', r => `${r.fromCamp} / ${r.fromRoom}`], ['To', r => `${r.toCamp} / ${r.toRoom}`], ['Reason', r => r.note]] },
  { key: 'exits', title: 'RTD and camp exits', cols: [['Date', r => r.date], ['Emp ID', r => r.employeeId], ['Name', r => r.employeeName], ['Cost Center', r => r.costCenter], ['Camp', r => r.fromCamp], ['Room', r => r.fromRoom], ['Exit Type', r => r.type], ['Remarks', r => r.note], ['Recorded By', r => r.by]] },
  { key: 'leaves', title: 'Employees who left the camp on leave', cols: [['Left Camp On', r => r.date], ['Emp ID', r => r.employeeId], ['Name', r => r.employeeName], ['Camp', r => r.fromCamp], ['Room', r => r.fromRoom], ['Leave Start', r => r.leaveStart], ['Expected Return', r => r.expectedReturn], ['Remarks', r => r.note]] },
  { key: 'stayedLeaves', title: 'Leave taken but stayed in camp (present in bed)', cols: [['Leave Start', r => r.date], ['Emp ID', r => r.employeeId], ['Name', r => r.employeeName], ['Camp', r => r.fromCamp], ['Room', r => r.fromRoom], ['Leave End', r => r.leaveEnd], ['Remarks', r => r.note]] },
  { key: 'returns', title: 'Employees who returned from leave', cols: [['Return Date', r => r.date], ['Emp ID', r => r.employeeId], ['Name', r => r.employeeName], ['Camp', r => r.fromCamp], ['Room', r => r.fromRoom], ['Leave Started', r => r.leaveStart], ['Remarks', r => r.note]] },
  { key: 'transfers', title: 'Cost-centre transfers', cols: [['Date', r => r.date], ['Emp ID', r => r.employeeId], ['Name', r => r.employeeName], ['Camp', r => r.camp], ['From Cost Center', r => r.fromCostCenter], ['To Cost Center', r => r.toCostCenter], ['Reason', r => r.note]] },
  { key: 'misconduct', title: 'Misconduct reports', cols: [['Date', r => r.date], ['Emp ID', r => r.employeeId], ['Name', r => r.employeeName], ['Camp', r => r.camp], ['Violation', r => r.type], ['Remarks', r => r.note]] },
  { key: 'maintenance', title: 'Maintenance work orders', cols: [['Date', r => r.date], ['Camp', r => r.camp], ['Room', r => r.roomNo], ['Issue', r => r.issue], ['Reported By', r => r.reportedBy], ['Status', r => r.status]] }
];

export const SUMMARY_LINES = [
  ['checkIns', 'Check-ins'], ['roomChanges', 'Room changes'], ['campChanges', 'Camp changes'], ['exits', 'RTD / camp exits'],
  ['leaves', 'Left on leave'], ['stayedLeaves', 'Leave, stayed in camp'], ['returns', 'Returned from leave'], ['transfers', 'Cost-centre transfers'], ['misconduct', 'Misconduct reports'], ['maintenance', 'Maintenance orders']
];
