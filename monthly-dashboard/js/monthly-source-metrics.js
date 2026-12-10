import { formatRevenueWithUsd, revenueKrw, roundRevenueKrw } from "./format.js?v=20261210-revenue-original";
const el = (tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const short = date=>date.slice(5).replace("-","/");
const period = rows=>rows.length?short(rows[0][0])+"~"+short(rows.at(-1)[0])+" · "+rows.length+"일":"미집계";
function summary(parent,title,lines,rows) {
  if(!rows.length) return;
  const details=el("details");details.className="monthly-reference monthly-source";
  details.append(el("summary",title+" · "+period(rows)));
  for(const line of lines)details.append(el("p",line));parent.append(details);
}
export function renderSupplementalMetrics(payload,selection,ledgerEnd) {
  document.querySelectorAll(".monthly-source").forEach(n=>n.remove());
  const country=selection.country;
  const rows=Object.entries(payload?.history??{}).filter(([d])=>d.startsWith(selection.month+"-")).sort(([a],[b])=>a.localeCompare(b));
  const p=document.querySelector("#monthly-partners");
  for(const [key,label] of [["adjoe","애드조 API"],["cpx","CPX 콘솔"]]) {
    const r=rows.filter(([,v])=>v[key]?.[country] && Number.isFinite(Number(v[key][country].usd)));
    const complete=r.filter(([,v])=>key!=="adjoe"||v[key][country].platforms===2);
    const usd = r.reduce((total,[,v])=>total+Number(v[key][country].usd),0);
    const krw = r.reduce((total,[,v])=>total+roundRevenueKrw(revenueKrw(v[key][country].usd,"USD")),0);
    summary(p,label,[
      "확인 수익 "+formatRevenueWithUsd(krw,usd)+(complete.length<r.length?" · 일부 앱만 확인된 날 포함":""),
      "선택 월의 확인된 원천 수익입니다."
    ],r);
  }
}
