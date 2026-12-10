const count = new Intl.NumberFormat("ko-KR");
const money = new Intl.NumberFormat("ko-KR",{minimumFractionDigits:2,maximumFractionDigits:2});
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
    summary(p,label,[
      "확인 수익 US$"+money.format(r.reduce((a,[,v])=>a+Number(v[key][country].usd),0))+(complete.length<r.length?" · 일부 앱만 확인된 날 포함":""),
      "원천 집계 기준입니다. 월간 손익 원장과는 합산하지 않습니다."
    ],r);
  }
}
