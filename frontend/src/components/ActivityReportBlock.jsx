import React from 'react';
import dhowLogoImg from '../assets/dhow-logo.png';
import { ACTIVITY_SECTIONS, SUMMARY_LINES } from '../utils/activityReport';
import { getFormFooter } from '../utils/formTemplates';

// Everything that happened in the camp(s) during the chosen day / week / month.
export default function ActivityReportBlock({ report, id, title = 'CAMP ACTIVITY REPORT' }) {
  if (!report) return null;
  const total = Object.values(report.counts).reduce((a, b) => a + b, 0);
  const footer = getFormFooter();
  const cell = 'border border-black px-1 py-0.5';
  const head = `${cell} bg-slate-100 font-bold text-center`;
  return (
    <div id={id} className="bg-white border border-slate-300 shadow-lg mx-auto max-w-[950px] p-5 text-black font-sans text-xs space-y-3">
      <div className="flex items-center justify-between border-b-2 border-black pb-2">
        <img src={dhowLogoImg} alt="Dhow Engineering" className="h-7 w-auto object-contain" />
        <div className="text-center flex-1">
          <div className="text-xs font-black tracking-wider uppercase">{title}</div>
          <div className="text-[10px] font-bold">{report.label} — {report.campLabel}</div>
        </div>
        <div className="w-16"></div>
      </div>

      <table className="w-full border-collapse text-[10px]">
        <tbody>
          <tr className="text-center">
            <td className={head}>Beds occupied at start</td>
            <td className={head}>Beds occupied at end</td>
            <td className={head}>Total beds</td>
            <td className={head}>Vacant beds at end</td>
          </tr>
          <tr className="text-center font-bold">
            <td className={cell}>{report.occupancy.opening}</td>
            <td className={cell}>{report.occupancy.closing}</td>
            <td className={cell}>{report.occupancy.capacity}</td>
            <td className={cell}>{report.occupancy.vacant}</td>
          </tr>
        </tbody>
      </table>

      <table className="w-full border-collapse text-[10px]">
        <thead>
          <tr>{SUMMARY_LINES.map(([k, label]) => <th key={k} className={head}>{label}</th>)}</tr>
        </thead>
        <tbody>
          <tr className="text-center font-bold">{SUMMARY_LINES.map(([k]) => <td key={k} className={cell}>{report.counts[k]}</td>)}</tr>
        </tbody>
      </table>

      {total === 0 && <div className="text-center text-slate-500 py-3">No camp activity was recorded in this period.</div>}

      {ACTIVITY_SECTIONS.filter(s => report.sections[s.key].length > 0).map(s => (
        <div key={s.key} style={{ breakInside: 'avoid' }}>
          <div className="font-bold uppercase text-[10px] pb-1">{s.title} — {report.sections[s.key].length}</div>
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr>
                <th className={head}>Sl</th>
                {s.cols.map(([h]) => <th key={h} className={head}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {report.sections[s.key].map((row, i) => (
                <tr key={i}>
                  <td className={`${cell} text-center`}>{i + 1}</td>
                  {s.cols.map(([h, get]) => <td key={h} className={cell}>{get(row)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}

      <div style={{ breakInside: 'avoid' }} className="pt-3">
        <table className="w-full border-collapse text-[10px]">
          <tbody>
            <tr className="text-center">
              {['Prepared by', 'Checked by', 'Approved by'].map(t => <td key={t} className={head}>{t}</td>)}
            </tr>
            <tr>
              {['Prepared by', 'Checked by', 'Approved by'].map(t => (
                <td key={t} className={cell} style={{ height: 56, verticalAlign: 'top' }}>
                  <div>Name:</div>
                  <div style={{ marginTop: 14 }}>Signature:</div>
                  <div style={{ marginTop: 4 }}>Date:</div>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        <div className="flex justify-between items-center pt-2 text-[10px]">
          <span>{footer.issueNo}/ {footer.issueDate}</span>
          <span>Page 1 of 1</span>
          <span></span>
        </div>
      </div>
    </div>
  );
}
