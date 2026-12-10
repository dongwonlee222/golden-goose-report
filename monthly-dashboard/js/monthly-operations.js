const whole = new Intl.NumberFormat("ko-KR");
const money = new Intl.NumberFormat("ko-KR",{minimumFractionDigits:2,maximumFractionDigits:2});
const valid = x => typeof x === "number" && Number.isFinite(x) && x >= 0;
const finite = x => x !== null && x !== "" && valid(Number(x)) ? Number(x) : null;
const validDate = x => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);
const short = d => d.slice(5).replace("-", "/");
const formats = [["iv","전면"],["rv","보상형"],["banner","배너"]];
const sources = [["max","MAX"],["admob","직접 AdMob"]];

function series(input, currency, supplemented) {
  if (!input) return null;
  const impressions=finite(input.impressions), amount=finite(currency==="KRW"?input.revenueKrw:input.revenueUsd);
  const ecpm=finite(supplemented && currency==="USD" ? (input.ecpmUsd ?? input.ecpm) : input.ecpm);
  if (impressions === null) return null;
  return { impressions, amount, currency, ecpm };
}

export function mergePublicOperations(base, latest, country) {
  const entries = new Map();
  for (const row of base?.countries?.[country]?.days ?? []) {
    if (!validDate(row.date)) continue;
    const entry = { date:row.date, participation:row.participation, max:{}, admob:{} };
    for (const [source] of sources) for (const [type] of formats) entry[source][type] = series(row[source]?.[type], "KRW", false);
    entries.set(row.date,entry);
  }
  for (const [date, snapshot] of Object.entries(latest?.history ?? {})) {
    if (!validDate(date)) continue;
    const entry=entries.get(date) ?? {date, max:{},admob:{}};
    const participation=snapshot?.participationDaily?.[country];
    if (participation && valid(participation.participants) && valid(participation.first)) entry.participation=participation;
    for (const [type] of formats) {
      entry.max[type] ??= series(snapshot?.maxDaily?.[country]?.[type], "USD", true);
      entry.admob[type] ??= series(snapshot?.directAdmobDaily?.[country]?.[type], "USD", true);
    }
    entries.set(date,entry);
  }
  return [...entries.values()].sort((a,b)=>a.date.localeCompare(b.date));
}

export function adAggregate(rows, source, format) {
  const found=rows.map(row=>({ date:row.date, val:row[source]?.[format] })).filter(row=>row.val);
  const count=found.reduce((n,r)=>n+r.val.impressions,0);
  const known=found.filter(r=>r.val.impressions>0&&r.val.ecpm!==null);
  const knownImps=known.reduce((n,r)=>n+r.val.impressions,0);
  const totals={};
  for (const curr of ["KRW","USD"]) {
    const values=found.filter(r=>r.val.currency===curr&&r.val.amount!==null);
    if(values.length) totals[curr]=values.reduce((n,r)=>n+r.val.amount,0);
  }
  return {count,knownImps,ecpm:knownImps ? known.reduce((n,r)=>n+r.val.ecpm*r.val.impressions,0)/knownImps : null,totals,
    days:found.length, first:found[0]?.date, last:found.at(-1)?.date};
}

const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const available=(x,fmt)=>valid(x)?fmt(x):"미집계";
const amount=(x,c)=>c==="KRW"?whole.format(x)+"원":"US$"+money.format(x);
function cell(tr,text,header=false) {
  const n=el(header?"th":"td",String(text));if(header)n.scope="row";tr.append(n);return n;
}
function tableFor(columns) {
  const wrap=el("div");wrap.className="finance-schedule-scroll";
  const table=el("table");table.className="finance-schedule";
  const head=el("thead"),top=el("tr"),body=el("tbody");
  for(const c of columns){const th=el("th",c);th.scope="col";top.append(th);}
  head.append(top);table.append(head,body);wrap.append(table);return [wrap,body];
}
export function renderMonthlyOperations(container, rows, selection, historicalMonth) {
  container.replaceChildren();
  container.append(el("h2","월간 광고 운영과 참여"));
  const monthRows=rows.filter(r=>r.date.startsWith(selection.month+"-"));
  const ledgerEnd=historicalMonth?.days?.at(-1)?.date;
  const notice=el("p",ledgerEnd
    ? "회계 원장 " + short(ledgerEnd) + "까지. 아래 광고·참여 집계의 기준일은 별도입니다. 월 손익을 갱신한 것으로 보지 않습니다."
    : "이 달의 손익 원장은 아직 연결되지 않았습니다. 아래는 확인된 광고·참여 수치이며, 비용·손익은 미확인입니다.");
  notice.className="review-note";container.append(notice);
  if(!monthRows.length){container.append(el("p","선택한 월의 별도 광고 운영 데이터는 아직 없습니다."));return;}
  const participation=monthRows.filter(r=>valid(r.participation?.participants)&&valid(r.participation?.first));
  const lastPart=participation.at(-1);
  container.append(el("p",lastPart
    ?"참여 집계 "+short(participation[0].date)+"~"+short(lastPart.date)+" ("+participation.length+"일) · 마지막 날 참여 "+whole.format(lastPart.participation.participants)+"명 · 첫 참여 합계 "+whole.format(participation.reduce((sum,x)=>sum+x.participation.first,0))+"명"
    :"이 달의 보상 광고 참여는 미집계입니다."));
  const [brief,briefBody]=tableFor(["원천 · 형식","확인 기간","노출","eCPM","추정 수익 (통화별)"]);
  for(const [source,label] of sources) for(const [format,kind] of formats){
    const a=adAggregate(monthRows,source,format);
    const tr=el("tr");cell(tr,label+" · "+kind,true);
    cell(tr,a.days?short(a.first)+"~"+short(a.last)+" ("+a.days+"일)":"미집계");
    cell(tr,a.days?whole.format(a.count):"미집계");
    cell(tr,a.ecpm===null?"—":amount(a.ecpm,"USD")+(a.knownImps<a.count?" · 일부 노출":""));
    cell(tr,Object.entries(a.totals).map(([c,v])=>amount(v,c)).join(" / ")||"미집계");
    briefBody.append(tr);
  }
  container.append(brief,el("p","직접 AdMob과 MAX는 합산하지 않습니다. 원화 기존 집계와 환산 미확인 달러는 별도 표시합니다. eCPM은 확인된 노출로 가중 평균합니다."));
  const details=el("details"), summary=el("summary","날짜별 전면 광고와 참여");
  const [daily,body]=tableFor(["날짜","참여 / 첫 참여","MAX 전면: 수익 / eCPM","직접 AdMob 전면: 수익 / eCPM"]);
  for(const r of [...monthRows].reverse()) {
    const tr=el("tr");cell(tr,short(r.date),true);
    cell(tr,available(r.participation?.participants,whole.format)+" / "+available(r.participation?.first,whole.format));
    for(const [s] of sources){const v=r[s]?.iv;cell(tr,v?available(v.amount,n=>amount(n,v.currency))+" / "+available(v.ecpm,n=>amount(n,"USD")):"미집계");}
    body.append(tr);
  }
  details.append(summary,daily);container.append(details);
}
