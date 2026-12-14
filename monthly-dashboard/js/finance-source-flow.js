import { formatKrw, formatUsd, formatRevenueWithUsd, revenueKrw, roundRevenueKrw, USD_TO_KRW_REFERENCE } from "./format.js?v=20261210-revenue-original";

const revenueSources = [["max", "MAX"], ["admob", "직접 AdMob"], ["adjoe", "애드조"], ["cpx", "CPX"]];
const types=["iv","rv","banner"];
const spendList=[
 ["net_reward_points_krw","포인트 순비용"],["google_ads_cost_krw","Google Ads"],
 ["paid_offerwall_cost_krw","TNK 유입비"],["other_ad_cost_krw","기타 광고비"],
 ["infra_cost_krw","서버비"],["gold_prize_cost_krw","경품비"],
];
const valid=x=>typeof x==="number"&&Number.isFinite(x);
export function unallocatedMonthlyCosts(ledger) {
  if (ledger?.sourceStates?.finance_close?.status === "latest") return [];
  return spendList.flatMap(([key]) => {
    const amount = ledger?.monthlyCosts?.[key];
    const hasDailyValue = ledger?.days?.some(row => valid(row.metrics?.[key]));
    return valid(amount) && !hasDailyValue ? [[key, amount]] : [];
  });
}
const short=d=>d.slice(5).replace("-","/");
function take(row,source) {
  return types.flatMap(t=>{const e=row?.[source]?.[t];return e&&valid(e.amount)&&["USD","KRW"].includes(e.currency)?[[e.currency,e.amount]]:[]});
}
function partner(x) {
  if(!x || typeof x.usd!=="string" || !/^\d+(\.\d+)?$/.test(x.usd)) return [];
  const value=Number(x.usd);return valid(value)?[["USD",value]]:[];
}
function sourceRevenue(items) {
  if (!items.length) return null;
  const dollars = items.filter(([currency]) => currency === "USD");
  return {
    krw: roundRevenueKrw(items.reduce((sum, [currency, amount]) => sum + revenueKrw(amount, currency), 0)),
    usd: dollars.length ? dollars.reduce((sum, [, amount]) => sum + amount, 0) : null,
    hasWonSource: dollars.length < items.length,
  };
}
function revenueTotal(items) {
  if (!items.length) return null;
  const dollars = items.filter(item => item.usd !== null);
  return {
    krw: items.reduce((sum, item) => sum + item.krw, 0),
    usd: dollars.length ? dollars.reduce((sum, item) => sum + item.usd, 0) : null,
    hasWonSource: items.some(item => item.hasWonSource),
  };
}
function revenueText(revenue) {
  return revenue ? formatRevenueWithUsd(revenue.krw, revenue.usd, revenue.hasWonSource) : "미집계";
}
function provisionalProfit(rows, adsRescope = false) {
  const dbRows = rows.filter(row => valid(row.db?.netRewardPointsKrw) ||
    (adsRescope && row.costs.some(([label]) => label === "포인트 순비용")));
  const revenueRows = rows.filter(row => row.totalRevenue);
  if (!dbRows.length || !revenueRows.length) return null;
  const from = [dbRows[0].d, revenueRows[0].d].sort().at(-1);
  const through = [dbRows.at(-1).d, revenueRows.at(-1).d].sort()[0];
  const period = rows.filter(row => from <= row.d && row.d <= through);
  if (!period.some(row => row.totalRevenue) || !period.some(row => row.costs.length)) return null;
  const revenue = revenueTotal(period.map(row => row.totalRevenue).filter(Boolean));
  const spend = period.reduce((sum,row) => sum + row.costs.reduce((subtotal,[,value]) => subtotal + value,0),0);
  const missingCosts = spendList.filter(([,label]) => period.some(row => !row.costs.some(([key]) => key === label)))
    .map(([,label]) => label);
  return {from,through,revenue,spend,profit:revenue.krw-spend,missingCosts};
}
export function buildFinanceCoverage(operations,supplement,ledger,selection,dbActuals,adsActuals,registeredActuals) {
  const prefix=selection.month+"-"; const c=selection.country;
  const ops=Object.fromEntries(operations.filter(r=>r.date.startsWith(prefix)).map(r=>[r.date,r]));
  const partners=Object.fromEntries(Object.entries(supplement?.history??{}).filter(([d])=>d.startsWith(prefix)));
  const books=Object.fromEntries((ledger?.days??[]).filter(r=>r.date.startsWith(prefix)).map(r=>[r.date,r]));
  const dbDays = dbActuals?.version === 1 ? dbActuals.countries?.[c] ?? {} : {};
  const selectedDbDates = Object.keys(dbDays).filter(d => d.startsWith(prefix));
  const adsDays = adsActuals?.version === 1 ? adsActuals.countries?.[c] ?? {} : {};
  const registered = registeredActuals?.version === 1 ? registeredActuals.countries?.[c] ?? {} : {};
  const selectedAdsDates = Object.keys(adsDays).filter(d => d.startsWith(prefix));
  const ledgerHasAds = Object.values(books).some(book => valid(book.metrics?.google_ads_cost_krw));
  const adsRescope = !ledgerHasAds && selectedAdsDates.some(d => adsDays[d].costKrw > 0);
  const registeredPointDates = Object.keys(registered).filter(d =>
    d.startsWith(prefix) && valid(registered[d].net_reward_points_krw));
  const days=[...new Set([...Object.keys(ops),...Object.keys(partners),...Object.keys(books),...selectedDbDates,...selectedAdsDates,...registeredPointDates])].sort();
  const rows=days.map(d=>{
    const [row,p,book]=[ops[d],partners[d],books[d]];
    const db = dbDays[d];
    const metrics = {...book?.metrics};
    const ads = adsDays[d];
    if (!valid(metrics.google_ads_cost_krw) && valid(ads?.costKrw) &&
      (!ledgerHasAds || ads.verifiedLedgerBackfill === true)) {
      metrics.google_ads_cost_krw = ads.costKrw;
    }
    if (!valid(metrics.net_reward_points_krw) && valid(registered[d]?.net_reward_points_krw)) {
      metrics.net_reward_points_krw = registered[d].net_reward_points_krw;
    }
    if (valid(db?.netRewardPointsKrw)) metrics.net_reward_points_krw = db.netRewardPointsKrw;
    const costs=spendList.flatMap(([key,title])=>valid(metrics[key])?[[title,metrics[key]]]:[]);
    const revenues = {
      max:sourceRevenue(take(row,"max")), admob:sourceRevenue(take(row,"admob")),
      adjoe:sourceRevenue(partner(p?.adjoe?.[c])), cpx:sourceRevenue(partner(p?.cpx?.[c])),
    };
    const units = d >= "2026-12-01" ? p?.googleBidding?.[c] : null;
    const byPlatform = platform => types.flatMap(type => partner(units?.[platform+"_"+type]));
    const android = byPlatform("android"), ios = byPlatform("ios");
    const bidding = android.length===3 && ios.length===3 ? {
      total:sourceRevenue([...android,...ios]), android:sourceRevenue(android), ios:sourceRevenue(ios)
    } : null;
    return {d,bidding,revenues,totalRevenue:revenueTotal(Object.values(revenues).filter(Boolean)),
      maxFormats:take(row,"max").length,participation:row?.participation,costs,db,ads};
  });
  const observed=rows.filter(r=>r.totalRevenue);
  const totalRevenue=revenueTotal(observed.map(row => row.totalRevenue));
  const sourceTotals = revenueSources.map(([key,label]) => {
    const dates=observed.filter(row=>row.revenues[key]);
    return { label, dates, total:revenueTotal(dates.map(row => row.revenues[key])) };
  });
  const monthlyCosts = unallocatedMonthlyCosts(ledger).map(([key, amount]) =>
    [spendList.find(([field]) => field === key)[1], amount]);
  const monthCostTotal = monthlyCosts.reduce((total, [, amount]) => total + amount, 0);
  const recordedSpend = ledger?.summary?.operatingSpendKrw ?? ledger?.summary?.knownOperatingSpendKrw;
  const actualSpend = (valid(recordedSpend) || monthlyCosts.length) ? (recordedSpend ?? 0) + monthCostTotal : null;
  const finalProfit=ledger?.sourceStates?.finance_close?.status==="latest" && valid(ledger?.summary?.operatingProfitKrw) ? ledger.summary.operatingProfitKrw:null;
  const bidDays=rows.filter(r=>r.bidding);
  const googleBid=bidDays.length ? {total:revenueTotal(bidDays.map(r=>r.bidding.total)), from:bidDays[0].d, to:bidDays.at(-1).d} : null;
  return {rows,googleBid,observed,totalRevenue,sourceTotals,provisional:finalProfit===null?provisionalProfit(rows, adsRescope):null,lastRevenue:observed.at(-1)?.d,lastLedger:Object.keys(books).sort().at(-1),monthlyCosts,actualSpend:valid(actualSpend)?actualSpend:null,finalProfit,adsRange:selectedAdsDates.length,lastDbDate:selectedDbDates.sort().at(-1)};
}
const el=(tag,txt)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;return e;};
const p=txt=>{const e=el("p",txt);e.className="monthly-status";return e;};
function buildTable(columns,rows,variant = "") {
  const wrap=el("div");wrap.className="finance-schedule-scroll";
  const table=el("table");table.className=variant ? "finance-schedule " + variant : "finance-schedule";
  const head=el("thead"), h=el("tr"), body=el("tbody");
  for(const c of columns){const th=el("th",c);th.scope="col";h.append(th);}
  head.append(h);table.append(head,body);
  for(const row of rows){const tr=el("tr");for(const [i,value] of row.entries()) { const x=el(i?"td":"th");x.append(value);if(!i)x.scope="row";tr.append(x); }body.append(tr);}
  wrap.append(table);return wrap;
}
function ledgerRevenue(revenue) {
  if (!revenue) return "미집계";
  const amount = el("span", formatKrw(revenue.krw));
  if (revenue.usd !== null) {
    const original = el("small", (revenue.hasWonSource ? "달러 원천분 " : "") + formatUsd(revenue.usd));
    original.className = "monthly-original";
    amount.append(original);
  }
  return amount;
}

function sourceLine(row, source) {
  const amount = ledgerRevenue(row.revenues[source]);
  if (source === "max" && row.revenues.max && row.maxFormats < 3) {
    const scope = el("small", "일부 광고 형식");
    scope.className = "monthly-original";
    amount.append(scope);
  }
  return amount;
}
export function calendarLedgerRows(records, month, today) {
  if (!/^\d{4}-\d{2}$/.test(month ?? "")) return [];
  const [year, monthNumber] = month.split("-").map(Number);
  const monthLength = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const existing = new Map(records.map(row => [row.d, row]));
  return Array.from({length:monthLength}, (_, i) => month + "-" + String(i + 1).padStart(2, "0"))
    .filter((day) => day < today).reverse()
    .map((day) => existing.get(day) ?? {d:day, costs:[], revenues:{}});
}

export function showFinanceCoverage(data, month, trafficReference = []) {
  const bins={};for(const k of ["profit","forecast","revenue","spend","ledger"]){bins[k]=document.querySelector("#source-"+k);bins[k].replaceChildren();}

  const spendNote=data.actualSpend===null?(data.lastDbDate?`포인트·기프티콘 ${short(data.lastDbDate)}까지 확인`:"지출 원장 미연결"):`확인 지출 ${formatKrw(data.actualSpend)}`+(data.lastLedger?` · ${short(data.lastLedger)}까지`:"");
  const revNote=data.lastRevenue?`확인된 광고·제휴 매출 ${revenueText(data.totalRevenue)} · ${short(data.lastRevenue)}까지`:"광고·제휴 수익 미집계";
  if (data.provisional) {
    const {from,through,revenue,spend,missingCosts} = data.provisional;
    bins.profit.append(p(`${short(from)}~${short(through)} · 확인 매출 ${revenueText(revenue)} − 확인 지출 ${formatKrw(spend)}`));
    if (missingCosts.length) bins.profit.append(p(`미집계·부분 집계 지출 · ${missingCosts.join(", ")}`));
  } else {
    bins.profit.append(p(revNote+" · "+spendNote+(data.finalProfit===null?" · 전체 손익 미확정":"")));
  }
  if(data.lastRevenue) bins.forecast.append(p(revNote+" · 아직 전체 매출과 비용이 대사되지 않아 아래 기존 예측에 더하지 않았습니다."));
  if(data.observed.length) {
    const total = el("p", "확인된 광고·제휴 매출");
    total.className = "area-total";
    total.append(ledgerRevenue(data.totalRevenue));
    bins.revenue.append(total);
    if(data.googleBid){
      const b=data.googleBid;
      const bid=el("p","Google Bidding · "+short(b.from)+"~"+short(b.to)+" ");
      bid.className="area-total";
      bid.append(ledgerRevenue(b.total));
      bins.revenue.append(bid,p("AdMob 파트너 입찰 예상 수익입니다. MAX에 포함된 구글 광고이므로 매출에 다시 더하지 않습니다. AdMob은 한국 시간, MAX는 UTC 기준입니다."));
    }
    bins.revenue.append(p(`달러 수익은 1달러당 ${formatKrw(USD_TO_KRW_REFERENCE)}으로 환산했습니다. 직접 AdMob은 일반 지면 기준입니다.`));
    bins.revenue.append(buildTable(["매출 원천","확인 기간","확인 합계"],data.sourceTotals.map(({label,dates,total})=>[
      label, dates.length ? `${short(dates[0].d)}~${short(dates.at(-1).d)} · ${dates.length}일` : "미집계",
      revenueText(total),
    ]), "compact-finance-table"));
    const ledgerLink = el("a", "날짜별·매체별 수익 보기");
    ledgerLink.href = "#ledger-sources";
    ledgerLink.className = "monthly-inline-link";
    bins.revenue.append(ledgerLink);
  }
  if(data.rows.some(row => row.costs.length) || data.monthlyCosts.length) {
    const totals=new Map(data.monthlyCosts);
    for(const row of data.rows)for(const [key,v] of row.costs)totals.set(key,(totals.get(key)??0)+v);
    const costTotal = el("p", "확인 지출");
    costTotal.className = "area-total";
    costTotal.append(el("span", formatKrw([...totals.values()].reduce((sum, value) => sum + value, 0))));
    const costRows = data.rows.filter((row) => row.costs.length);
    bins.spend.append(costTotal);
    if (costRows.length) bins.spend.append(p(`${short(costRows[0].d)}~${short(costRows.at(-1).d)} · 확인된 항목 합계`));
    if (data.monthlyCosts.length) {
      bins.spend.append(p(data.monthlyCosts.map(([label, amount]) =>
        `${label} ${formatKrw(amount)}은 월 청구액이며 일별 표에서는 제외됩니다.`).join(" ")));
    }
    const monthlyLabels = new Set(data.monthlyCosts.map(([label]) => label));
    const missing = spendList.filter(([, title]) =>
      !monthlyLabels.has(title) && (!costRows.length || costRows.some(row => !row.costs.some(([key]) => key === title))));
    if (missing.length) bins.spend.append(p("미집계 또는 부분 집계 · " + missing.map(([,title]) => title).join(", ")));
    if (data.adsRange) bins.spend.append(p("Google Ads 지출은 기존 원장을 우선하고, 비어 있던 날짜는 앱과 국가를 확인한 캠페인으로 보완했습니다. 캠페인 조회값은 일별 원장에서 볼 수 있습니다."));
    if (totals.has("포인트 순비용")) bins.spend.append(p("포인트 순비용은 포인트 원장 기준이며 실제 현금 지출과 다를 수 있습니다."));
    bins.spend.append(buildTable(["지출 항목","확인된 누계"],spendList.map(([,title])=>[title,totals.has(title)?formatKrw(totals.get(title)):"미집계"]), "compact-finance-table"));
    if (data.lastDbDate) {
      const complete = data.rows.filter(r=>valid(r.db?.giftcardOrders) && valid(r.db?.giftcardPurchaseKrw));
      if (complete.length) {
        const orders=complete.reduce((sum,r)=>sum+r.db.giftcardOrders,0);
        const purchase=complete.reduce((sum,r)=>sum+r.db.giftcardPurchaseKrw,0);
        const gaps=data.rows.filter(r=>valid(r.db?.giftcardOrders) && !valid(r.db?.giftcardPurchaseKrw));
        const note=gaps.length ? " · 구매비 미집계 "+gaps.map(r=>short(r.d)).join(", ") : "";
        bins.spend.append(p(`기프티콘 완료 ${orders.toLocaleString("ko-KR")}건 · 구매비 ${formatKrw(purchase)} · ${short(complete[0].d)}~${short(complete.at(-1).d)} (${complete.length}일) · 참고 실적${note}`));
      } else bins.spend.append(p("기프티콘 구매비 미집계"));
    }
  } else bins.spend.append(p("선택 월의 Google Ads·포인트·기타 지출이 원장에 반영되지 않았습니다."));
  const today = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Seoul", year:"numeric", month:"2-digit", day:"2-digit"}).format(new Date());
  const rows = calendarLedgerRows(data.rows, month, today);
  if(rows.length) {
    const people=n=>valid(n)?n.toLocaleString("ko-KR")+"명":"미집계";
    const dbColumns = data.lastDbDate ? ["지급 포인트", "기프티콘 완료", "기프티콘 구매비"] : [];
    const observed = rows.filter(row => row.totalRevenue || row.costs.length || valid(row.participation?.participants)).length;
    bins.ledger.append(p(`${short(rows.at(-1).d)}~${short(rows[0].d)} · 항목 확인 ${observed}/${rows.length}일 · 나머지 날짜는 미집계로 표시합니다.`));
    bins.ledger.append(p("확인 매출과 지출이 모두 있는 날에 잠정 손익을 표시합니다. 기존 월 원장이 있는 기간은 아래 별도 표에서 확인할 수 있습니다."));
    const hint = p("표를 좌우로 밀면 매출·지출·손익을 이어서 볼 수 있습니다.");
    hint.classList.add("ledger-scroll-hint");
    bins.ledger.append(hint);
    const daily = buildTable(["날짜", "참여자", "첫 참여자", "확인 매출", "확인 지출", "잠정 손익"], rows.map(row => {
      const spend = row.costs.reduce((sum, [, value]) => sum + value, 0);
      return [short(row.d), people(row.participation?.participants), people(row.participation?.first),
        ledgerRevenue(row.totalRevenue), row.costs.length ? formatKrw(spend) : "미집계",
        row.totalRevenue && row.costs.length ? formatKrw(row.totalRevenue.krw - spend) : "미집계"];
    }), "readable-ledger");
    daily.tabIndex = 0;
    daily.setAttribute("role", "region");
    daily.setAttribute("aria-label", "일별 원장 표");
    bins.ledger.append(daily);

    const breakdown = el("section");
    breakdown.className = "ledger-details";
    breakdown.id = "ledger-sources";
    breakdown.append(el("h3", "매체별 수익·포인트·기프티콘"));
    breakdown.append(buildTable(["날짜","MAX","직접 AdMob","애드조","CPX",...dbColumns], rows.map(r=>[
      short(r.d),sourceLine(r,"max"),sourceLine(r,"admob"),sourceLine(r,"adjoe"),sourceLine(r,"cpx"),
      ...(data.lastDbDate ? [
        r.db ? r.db.pointsEarned.toLocaleString("ko-KR") + "P" : "미집계",
        r.db ? r.db.giftcardOrders.toLocaleString("ko-KR") + "건" : "미집계",
        r.db ? formatKrw(r.db.giftcardPurchaseKrw) : "미집계",
      ] : []),
    ]), "readable-ledger"));
    bins.ledger.append(breakdown);
  } else {
    bins.ledger.append(p("선택한 월에 확인된 일별 원장이 없습니다."));
  }
  const adDays = rows.filter((row) => valid(row.ads?.costKrw));
  if (adDays.length) {
    const campaign = el("section");
    campaign.className = "ledger-details";
    campaign.id = "ledger-google-ads";
    campaign.append(el("h3","Google Ads · 캠페인 일별 지출"));
    campaign.append(p("대상 국가를 확인한 황금거위 캠페인 비용입니다. 0원은 해당 캠페인의 집행 비용이 없었음을 확인한 값입니다."));
    const count = (value) => valid(value) ? value.toLocaleString("ko-KR") : "미집계";
    campaign.append(buildTable(["날짜","광고비","설치","노출","비용/설치"],adDays.map(({d,ads})=>[
      short(d),formatKrw(ads.costKrw),count(ads.installs),count(ads.impressions),
      valid(ads.costPerInstallKrw) ? formatKrw(ads.costPerInstallKrw) : "—",
    ]),"readable-ledger"));
    bins.ledger.append(campaign);
  }
  if (trafficReference.length) {
    const reference = el("section");
    reference.className = "ledger-details";
    reference.append(el("h3","AdMob 일본 노출 참고"));
    reference.append(p("공용 앱 광고 중 일본에서 발생한 노출입니다. 일본 서비스 귀속이 확인되기 전에는 매출·손익 합계에 더하지 않습니다."));
    const trafficRows = [...trafficReference].sort((a, b) => b.date.localeCompare(a.date));
    reference.append(buildTable(["날짜","일본 노출","예상 수익"], trafficRows.map((row) => [
      short(row.date), row.impressions.toLocaleString("ko-KR") + "회",
      ledgerRevenue({krw:roundRevenueKrw(revenueKrw(Number(row.revenueUsd),"USD")),
        usd:Number(row.revenueUsd),hasWonSource:false}),
    ]), "compact-finance-table"));
    bins.ledger.append(reference);
  }

}
