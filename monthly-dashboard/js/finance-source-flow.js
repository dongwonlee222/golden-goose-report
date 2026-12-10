const types=["iv","rv","banner"];
const spendList=[
 ["net_reward_points_krw","포인트 순비용"],["google_ads_cost_krw","Google Ads"],
 ["paid_offerwall_cost_krw","TNK 유입비"],["other_ad_cost_krw","기타 광고비"],
 ["infra_cost_krw","서버비"],["gold_prize_cost_krw","경품비"],
];
const valid=x=>typeof x==="number"&&Number.isFinite(x);
const short=d=>d.slice(5).replace("-","/");
const fmt=(n,c)=>c==="USD"?"US$"+n.toLocaleString("ko-KR",{minimumFractionDigits:2,maximumFractionDigits:2}):n.toLocaleString("ko-KR",{maximumFractionDigits:0})+"원";
function take(row,source) {
  return types.flatMap(t=>{const e=row?.[source]?.[t];return e&&valid(e.amount)&&["USD","KRW"].includes(e.currency)?[[e.currency,e.amount]]:[]});
}
function partner(x) {
  if(!x || typeof x.usd!=="string" || !/^\d+(\.\d+)?$/.test(x.usd)) return [];
  const value=Number(x.usd);return valid(value)?[["USD",value]]:[];
}
function amounts(items) {
  const totals={};
  for(const [c,v] of items) totals[c]=(totals[c]??0)+v;
  return Object.entries(totals).map(([c,v])=>fmt(v,c)).join(" / ")||"미집계";
}
export function buildFinanceCoverage(operations,supplement,ledger,selection,dbActuals) {
  const prefix=selection.month+"-"; const c=selection.country;
  const ops=Object.fromEntries(operations.filter(r=>r.date.startsWith(prefix)).map(r=>[r.date,r]));
  const partners=Object.fromEntries(Object.entries(supplement?.history??{}).filter(([d])=>d.startsWith(prefix)));
  const books=Object.fromEntries((ledger?.days??[]).filter(r=>r.date.startsWith(prefix)).map(r=>[r.date,r]));
  const dbDays = dbActuals?.version === 1 ? dbActuals.countries?.[c] ?? {} : {};
  const selectedDbDates = Object.keys(dbDays).filter(d => d.startsWith(prefix));
  const days=[...new Set([...Object.keys(ops),...Object.keys(partners),...Object.keys(books),...selectedDbDates])].sort();
  const rows=days.map(d=>{
    const [row,p,book]=[ops[d],partners[d],books[d]];
    const db = dbDays[d];
    const metrics = {...book?.metrics};
    if (valid(db?.netRewardPointsKrw)) metrics.net_reward_points_krw = db.netRewardPointsKrw;
    const costs=spendList.flatMap(([key,title])=>valid(metrics[key])?[[title,metrics[key]]]:[]);
    return {d,max:take(row,"max"),admob:take(row,"admob"),adjoe:partner(p?.adjoe?.[c]),cpx:partner(p?.cpx?.[c]),participation:row?.participation,costs,db};
  });
  const observed=rows.filter(r=>["max","admob","adjoe","cpx"].some(k=>r[k].length));
  const actualSpend=ledger?.summary?.operatingSpendKrw ?? ledger?.summary?.knownOperatingSpendKrw;
  const finalProfit=ledger?.sourceStates?.finance_close?.status==="latest" && valid(ledger?.summary?.operatingProfitKrw) ? ledger.summary.operatingProfitKrw:null;
  return {rows,observed,lastRevenue:observed.at(-1)?.d,lastLedger:Object.keys(books).sort().at(-1),actualSpend:valid(actualSpend)?actualSpend:null,finalProfit,lastDbDate:selectedDbDates.sort().at(-1)};
}
const el=(tag,txt)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;return e;};
const p=txt=>{const e=el("p",txt);e.className="monthly-status";return e;};
function buildTable(columns,rows) {
  const wrap=el("div");wrap.className="finance-schedule-scroll";
  const table=el("table");table.className="finance-schedule";
  const head=el("thead"), h=el("tr"), body=el("tbody");
  for(const c of columns){const th=el("th",c);th.scope="col";h.append(th);}
  head.append(h);table.append(head,body);
  for(const row of rows){const tr=el("tr");for(const [i,value] of row.entries()) { const x=el(i?"td":"th",value);if(!i)x.scope="row";tr.append(x); }body.append(tr);}
  wrap.append(table);return wrap;
}
function sourceLine(r,k) {
  const parts=amounts(r[k]);
  if(k==="max" && r[k].length>0 && r[k].length<3) return parts+" · 일부 형식";
  return parts;
}
export function showFinanceCoverage(data) {
  const bins={};for(const k of ["profit","forecast","revenue","spend","ledger"]){bins[k]=document.querySelector("#source-"+k);bins[k].replaceChildren();}
  if(!data.rows.length)return;
  const spendNote=data.actualSpend===null?(data.lastDbDate?`포인트·기프티콘 ${short(data.lastDbDate)}까지 확인`:"지출 원장 미연결"):`확인 지출 ${fmt(data.actualSpend,"KRW")} · ${short(data.lastLedger)}까지`;
  const revNote=data.lastRevenue?`광고·제휴 수익 ${short(data.lastRevenue)}까지 확인`:"광고·제휴 수익 미집계";
  bins.profit.append(p(revNote+" · "+spendNote+(data.finalProfit===null?" · 전체 손익 미확정":"")));
  if(data.lastRevenue) bins.forecast.append(p(revNote+" · 아직 전체 매출과 비용이 대사되지 않아 아래 기존 예측에 더하지 않았습니다."));
  if(data.observed.length) {
    bins.revenue.append(el("h3","확인된 광고·제휴 매출"));
    bins.revenue.append(p("원천별 수익입니다. 직접 AdMob과 MAX는 중복 가능성이 있어 합산하지 않고 통화도 나눠 표시합니다."));
    bins.revenue.append(buildTable(["날짜","MAX","직접 AdMob","애드조","CPX"],[...data.observed].reverse().map(r=>[short(r.d),sourceLine(r,"max"),sourceLine(r,"admob"),sourceLine(r,"adjoe"),sourceLine(r,"cpx")])));
  }
  if(data.lastLedger || data.lastDbDate) {
    const totals=new Map();
    for(const row of data.rows)for(const [key,v] of row.costs)totals.set(key,(totals.get(key)??0)+v);
    bins.spend.append(p(spendNote));
    bins.spend.append(buildTable(["지출 항목","확인된 누계"],spendList.map(([,title])=>[title,totals.has(title)?fmt(totals.get(title),"KRW"):"미집계"])));
    if (data.lastDbDate) {
      const [orders, purchase] = data.rows.reduce(([count, cost], {db}) => [
        count + (db?.giftcardOrders ?? 0), cost + (db?.giftcardPurchaseKrw ?? 0),
      ], [0, 0]);
      bins.spend.append(p(`기프티콘 완료 ${orders.toLocaleString("ko-KR")}건 · 구매비 ${fmt(purchase,"KRW")} · 참고 실적`));
    }
  } else bins.spend.append(p("선택 월의 Google Ads·포인트·기타 지출이 원장에 반영되지 않았습니다."));
  if(data.rows.length) {
    bins.ledger.append(el("h3","일별 확인 실적"));
    const people=n=>valid(n)?n.toLocaleString("ko-KR")+"명":"미집계";
    const dbColumns = data.lastDbDate ? ["지급 포인트", "기프티콘 완료", "기프티콘 구매비"] : [];
    bins.ledger.append(buildTable(["날짜","참여","첫 참여","MAX","직접 AdMob","애드조","CPX",...dbColumns,"확인 지출"],[...data.rows].reverse().map(r=>[
      short(r.d),people(r.participation?.participants),people(r.participation?.first),sourceLine(r,"max"),
      sourceLine(r,"admob"),sourceLine(r,"adjoe"),sourceLine(r,"cpx"),
      ...(data.lastDbDate ? [
        r.db ? r.db.pointsEarned.toLocaleString("ko-KR") + "P" : "미집계",
        r.db ? r.db.giftcardOrders.toLocaleString("ko-KR") + "건" : "미집계",
        r.db ? fmt(r.db.giftcardPurchaseKrw,"KRW") : "미집계",
      ] : []),
      r.costs.length?fmt(r.costs.reduce((sum,[,v])=>sum+v,0),"KRW")+" · 확인분":"미집계"
    ])));
  }
}
