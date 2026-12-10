import { formatKrw, formatUsd, formatRevenueWithUsd, revenueKrw } from "./format.js?v=20261210-revenue-original";

const whole = new Intl.NumberFormat("ko-KR");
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
  return { impressions, amount, currency, ecpm, requests:finite(input.apiRequests ?? input.requests) };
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
function card(grid, label, value, note, original = "") {
  const block = el("div");
  block.append(el("span", label), el("strong", value));
  if (original) {
    const secondary = el("small", original);
    secondary.className = "monthly-original";
    block.append(secondary);
  }
  block.append(el("small", note));
  grid.append(block);
}

function originalUsd(usd, mixed) {
  return Number.isFinite(usd) ? (mixed ? "달러 원천분 " : "") + formatUsd(usd) : "";
}
function range(a) { return a.days ? short(a.first)+"–"+short(a.last)+" · "+a.days+"일" : "미집계"; }
function adMoney(a) {
  const totals = Object.entries(a.totals);
  if (!totals.length) return "미집계";
  const won = totals.reduce((sum, [currency, value]) => sum + revenueKrw(value, currency), 0);
  return formatRevenueWithUsd(won, a.totals.USD, a.totals.KRW !== undefined);
}
function addDetails(container,title,body) {
  const details = el("details");
  details.open = true;
  details.append(el("summary", title), body);
  container.append(details);
}

export function renderMonthlyOperations(container, rows, selection, historicalMonth, coverage) {
  const members=document.querySelector("#monthly-participation");
  const ads=document.querySelector("#monthly-ads");
  container.replaceChildren();members.replaceChildren();ads.replaceChildren();
  const monthRows=rows.filter(r=>r.date.startsWith(selection.month+"-"));
  const ledgerEnd=historicalMonth?.days?.at(-1)?.date;
  const month=Number(selection.month?.split("-")[1]);
  container.append(el("h2",(month ? month+"월 " : "")+"핵심 실적"));
  const participation=monthRows.filter(r=>valid(r.participation?.participants)&&valid(r.participation?.first));
  const lastPart=participation.at(-1);
  const max=adAggregate(monthRows,"max","iv"), direct=adAggregate(monthRows,"admob","iv");
  const source=max.days?"MAX":"직접 AdMob", headline=max.days?max:direct;
  const grid = el("div");
  grid.className = "monthly-key";
  const revenue = coverage?.totalRevenue;
  card(grid, "확인 매출", revenue ? formatKrw(revenue.krw) : "미집계",
    revenue ? short(coverage.lastRevenue) + "까지 · 광고·제휴" : "매출 원천 확인 필요",
    originalUsd(revenue?.usd, revenue?.hasWonSource));
  const spend = coverage?.provisional?.spend ?? coverage?.actualSpend;
  const spendThrough = coverage?.provisional?.through ?? coverage?.lastLedger;
  card(grid, "확인 지출", Number.isFinite(spend) ? formatKrw(spend) : "미집계",
    spendThrough ? short(spendThrough) + "까지 · 확인된 항목" : "지출 원천 확인 필요");
  const fullProfit=historicalMonth?.summary?.operatingProfitKrw;
  const partialProfit=historicalMonth?.summary?.knownOperatingProfitKrw;
  const hasFinal=Number.isFinite(fullProfit) && fullProfit!==null;
  const hasPartial=Number.isFinite(partialProfit) && partialProfit!==null && Boolean(historicalMonth?.summary?.knownRevenueKrw);
  const provisional = coverage?.provisional;
  if (provisional) {
    card(grid,"잠정 손익",formatKrw(provisional.profit),short(provisional.through)+"까지 · 확인 매출과 지출 기준");
  } else {
    card(grid,"손익",hasFinal?formatKrw(fullProfit):hasPartial?formatKrw(partialProfit):ledgerEnd?"미확정":"미집계",
      ledgerEnd?short(ledgerEnd)+"까지 · "+(hasFinal?"원장 기준":hasPartial?"확인된 항목만":"일부 원장만 확인"):"손익 원장 미연결");
  }
  const secondary = el("div");
  secondary.className = "monthly-key monthly-key-secondary";
  card(secondary, "최근 일 참여자", lastPart ? whole.format(lastPart.participation.participants) + "명" : "미집계",
    lastPart ? short(lastPart.date) + " · 첫 참여 " + whole.format(lastPart.participation.first) + "명" : "참여 원천 확인 필요");
  card(secondary, "전면 eCPM", headline.ecpm === null ? "미집계" : formatUsd(headline.ecpm),
    headline.days ? source + " · " + range(headline) : "광고 원천 확인 필요");
  const amounts = Object.entries(headline.totals);
  const frontRevenue = amounts.reduce((sum, [currency, amount]) => sum + revenueKrw(amount, currency), 0);
  card(secondary, "전면 수익", amounts.length ? formatKrw(frontRevenue) : "미집계",
    headline.days ? source + " · 추정 수익" : "광고 원천 확인 필요",
    originalUsd(headline.totals.USD, headline.totals.KRW !== undefined));
  container.append(grid, secondary);
  const latestOps=monthRows.at(-1)?.date;
  if(!provisional && latestOps && (!ledgerEnd||latestOps>ledgerEnd)) {
    const status=el("p","광고·참여 "+short(latestOps)+"까지 · 손익 "+(ledgerEnd?short(ledgerEnd)+"까지 (부분)":"미집계"));
    status.className="monthly-status";container.append(status);
  }

  if(lastPart) {
    const counts=el("p","최근 "+short(lastPart.date)+" · 참여 "+whole.format(lastPart.participation.participants)+"명 · 첫 참여 "+whole.format(lastPart.participation.first)+"명");
    const [daily,body]=tableFor(["날짜","참여자","첫 참여자"]);
    for(const r of [...participation].reverse()) {
      const tr=el("tr");cell(tr,short(r.date),true);
      cell(tr,whole.format(r.participation.participants));cell(tr,whole.format(r.participation.first));body.append(tr);
    }
    members.append(counts);addDetails(members,"일별 참여 보기",daily);
  }
  if(!monthRows.length) return;
  const opsLink=el("a","광고 운영판에서 매체별 자세히 보기");
  opsLink.href="./japan-ad-operations/?country="+encodeURIComponent(selection.country)+"&range=month";
  const periods=el("p","전면 기준 · MAX "+range(max)+" · 직접 AdMob "+range(direct));
  ads.append(periods,opsLink);
  const [brief,briefBody]=tableFor(["원천 · 형식","확인 기간","노출","eCPM","추정 수익"]);
  for(const [s,label] of sources) for(const [format,kind] of formats){
    const a=adAggregate(monthRows,s,format);
    const tr=el("tr");cell(tr,label+" · "+kind,true);cell(tr,range(a));
    cell(tr,a.days?whole.format(a.count):"미집계");
    cell(tr,a.ecpm===null?"—":formatUsd(a.ecpm)+(a.knownImps<a.count?" · 일부 노출":""));
    cell(tr,adMoney(a));briefBody.append(tr);
  }
  addDetails(ads,"형식·원천별 집계 보기",brief);
  const [daily,body]=tableFor(["날짜","MAX 전면 수익(원) / eCPM(US$)","직접 AdMob 전면 수익(원) / eCPM(US$)","MAX 전면 요청 대비 노출"]);
  for(const r of [...monthRows].reverse()) {
    const tr=el("tr");cell(tr,short(r.date),true);
    for(const [s] of sources){const v=r[s]?.iv;cell(tr,v?available(v.amount,n=>formatRevenueWithUsd(revenueKrw(n,v.currency),v.currency==="USD"?n:null))+" / "+available(v.ecpm,formatUsd):"미집계");}
    const v=r.max?.iv;cell(tr,v?.requests?new Intl.NumberFormat("ko-KR",{style:"percent",maximumFractionDigits:1}).format(v.impressions/v.requests):"미집계");
    body.append(tr);
  }
  addDetails(ads,"일별 전면 지표 보기",daily);
}
