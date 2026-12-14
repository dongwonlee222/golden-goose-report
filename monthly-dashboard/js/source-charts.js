import { renderLineChart } from "./chart.js?v=20260929-1";
import { formatKrw, formatUsd, revenueKrw, roundRevenueKrw } from "./format.js?v=20261210-revenue-original";

const activePlots = new Set();
const palette = ["#15647b", "#b24d2e", "#6240a4", "#28754a", "#9a6500", "#536372"];
const isNumber = value => typeof value === "number" && Number.isFinite(value);
const val = value => isNumber(value) ? value : null;
const count = value => value.toLocaleString("ko-KR");
const pct = value => count(value) + "%";
const short = date => date.slice(5).replace("-", "/");
const series = (labels, read) => labels.map(([key,label], i) => ({
  key,label,read: row => read(row,key),color: palette[i % palette.length],
  borderDash: i % 2 ? [5,3] : [],
}));
const costs = [["포인트 순비용","포인트 순비용"], ["Google Ads","Google Ads"], ["TNK 유입비","TNK 유입비"], ["기타 광고비","기타 광고비"], ["서버비","서버비"], ["경품비","경품비"]];
const revenue = [["max","MAX"],["admob","직접 AdMob"],["adjoe","애드조"],["cpx","CPX"]];
const twoAds = revenue.slice(0,2);
const byCost = (row,key) => row.costs?.find(([label]) => label === key)?.[1];
const ad = (row,key) => row.op?.[key]?.iv;
export function makeChartRows(records, specs) {
  return records.map(row => ({
    date:row.d,
    ...Object.fromEntries(specs.map(spec => [spec.key,val(spec.read(row))])),
  }));
}
const element = (tag,text) => {
  const node=document.createElement(tag);
  if(text) node.textContent=text;
  return node;
};
function mount(target, title, rows, specs, formatter, note) {
  if (!target) return false;
  const points=makeChartRows(rows,specs);
  const available=specs.map(s=>({s,dates:points.filter(r=>r[s.key]!==null).map(r=>r.date)})).filter(x=>x.dates.length);
  if(!available.length) return false;
  const box=element("section");
  box.className="source-chart";
  box.append(element("h3",title));
  if(note) box.append(element("p",note));
  const legend=element("ul"); legend.className="source-chart-legend";
  for(const {s,dates} of available){
    const item=element("li");
    const swatch=element("span");swatch.setAttribute("aria-hidden","true");swatch.style.borderTop="3px "+(s.borderDash.length?"dashed ":"solid ")+s.color;
    item.append(swatch,document.createTextNode(s.label+" "+short(dates[0])+"~"+short(dates.at(-1))+" · "+dates.length+"일"));
    legend.append(item);
  }
  box.append(legend);
  const plot=element("div");plot.className="source-chart-plot";box.append(plot);
  target.append(box);
  renderLineChart(plot,{rows:points,series:available.map(x=>x.s),valueFormatter:formatter,label:title});
  activePlots.add(plot);
  return true;
}
export function renderSourceCharts(coverage, operations, selection, networkRows = []) {
  for(const plot of activePlots) plot.__chart?.destroy();
  activePlots.clear();
  document.querySelectorAll(".source-chart").forEach(node=>node.remove());
  document.querySelectorAll(".source-chart-slot").forEach(node=>node.remove());
  const ops = new Map(operations.map(row=>[row.date,row]));
  const rows=coverage.rows.map(row=>({...row,op:ops.get(row.d)}));
  const beforeTable=(target, callback)=>{
    if(!target) return;
    // Place the chart before expandable detail tables, after any introductory copy.
    const slot=element("div");
    const anchor=target.querySelector(":scope > .source-chart, :scope > h3, :scope > .finance-schedule-scroll");
    target.insertBefore(slot,anchor);
    callback(slot);
    while(slot.firstChild) target.insertBefore(slot.firstChild,slot);
    slot.remove();
  };
  const revenueSpecs=series(revenue,(r,k)=>r.revenues?.[k]?.krw);
  beforeTable(document.querySelector("#source-revenue"), slot=>mount(slot,"일별 광고·제휴 매출 · 원천별",rows,revenueSpecs,formatKrw,"MAX와 직접 AdMob은 별도 선입니다. 값이 없는 날짜는 연결하지 않습니다."));
  if(coverage.googleBid) beforeTable(document.querySelector("#source-revenue"),slot=>mount(slot,
    "Google Bidding 일별 예상 수익",rows,series([["total","전체"],["android","Android"],["ios","iOS"]],(r,k)=>r.bidding?.[k]?.krw),
    formatKrw,"AdMob 파트너 입찰 6개 지면 · 한국 시간 기준"));
  const profitRoot=document.querySelector("#source-profit");
  if (coverage.provisional) {
    const {from,through}=coverage.provisional;
    const samePeriod=rows.filter(r=>r.d>=from&&r.d<=through);
    const comparable=series([["sales","확인 매출"],["spend","확인 지출"],["profit","잠정 손익"]],(r,k)=>{
      const sales = r.totalRevenue?.krw;
      const spend = r.costs.length ? r.costs.reduce((sum,[,x])=>sum+x,0) : null;
      if (k === "sales") return sales;
      if (k === "spend") return spend;
      return isNumber(sales) && isNumber(spend) ? sales - spend : null;
    });
    mount(profitRoot,"일별 매출·지출·잠정 손익",samePeriod,comparable,formatKrw,"확인된 항목만 표시합니다. 미집계 비용이 있어 일별 순손익으로 해석하지 마세요.");
  } else if (coverage.lastRevenue && (!coverage.lastLedger || coverage.lastRevenue>coverage.lastLedger)) {
    mount(profitRoot,"손익에 아직 반영되지 않은 매출 · 원천별",rows.filter(r=>!coverage.lastLedger||r.d>coverage.lastLedger),revenueSpecs,formatKrw,"확인 지출이 없는 기간입니다. 이 매출로 손익을 계산하지 않습니다.");
  }
  beforeTable(document.querySelector("#source-spend"),slot=>mount(slot,"일별 확인 지출 · 항목별",rows,series(costs,byCost),formatKrw,"확인된 지출만 표시합니다. 기프티콘 구매비는 별도 그래프에서 확인하세요."));
  beforeTable(document.querySelector("#monthly-participation"),slot=>mount(slot,"일별 참여자와 첫 참여자",rows,series([["participants","참여자"],["first","첫 참여자"]],(r,k)=>r.participation?.[k]),count));
  const adTarget=document.querySelector("#monthly-ads");
  beforeTable(adTarget, slot => {
    const adTrends = element("div");
    adTrends.className = "ad-trends";
    if(selection.month<"2026-12" || !document.querySelector("#bid-compare tbody tr")) mount(adTrends,"전면 eCPM",rows,series(twoAds,(r,k)=>ad(r,k)?.ecpm),formatUsd,"실제 노출 1,000회당 수익");
    if(selection.month<"2026-12" || !document.querySelector("#bid-compare tbody tr")) mount(adTrends,"전면 광고 수익",rows,series(twoAds,(r,k)=>{
      const v=ad(r,k);return isNumber(v?.amount)?roundRevenueKrw(revenueKrw(v.amount,v.currency)):null;
    }),formatKrw,"직접 AdMob과 MAX는 각각 표시합니다.");
    mount(adTrends,"전면 요청 대비 노출률",rows,series([["max","MAX"]],r=>{
      const m=ad(r,"max");return m?.requests>0&&isNumber(m.impressions)?Math.round(1000*m.impressions/m.requests)/10:null;
    }),pct,"실제 노출 수 ÷ 요청 수");
    if (selection.country === "JP" && selection.month === "2026-10") {
      const archiveRows = networkRows.filter(row => row.admobArchive).map(row => ({ d: row.date, formats: row.admobArchive }));
      const labels = [["iv","전면"],["rv","보상형"],["banner","배너"]];
      const note = "일본에서 발생한 노출의 참고 자료입니다. 일본 서비스의 매출에는 합산하지 않습니다.";
      mount(adTrends,"10월 일본 노출 참고 · 직접 AdMob 노출",archiveRows,
        series(labels,(row,key)=>row.formats[key]?.impressions),count,note);
      mount(adTrends,"10월 일본 노출 참고 · 직접 AdMob eCPM",archiveRows,
        series(labels,(row,key)=>{
          const item = row.formats[key];
          return item?.impressions > 0 && isNumber(item.revenueUsd) ? 1000 * item.revenueUsd / item.impressions : null;
        }),formatUsd,note);
    }
    if (adTrends.childElementCount) slot.append(adTrends);
  });
  if (selection.partnerView==="revenue") {
    mount(document.querySelector("#monthly-partners"),"일별 확인 제휴 매출 · 애드조 / CPX",rows,revenueSpecs.slice(2),formatKrw,"이전 원장의 TNK·CPX 기록과는 별도로, 이 화면에서 확인한 API·콘솔 값만 표시합니다.");
  }
  const giftTarget=document.querySelector("#giftcards .section-heading");
  if(giftTarget&&rows.some(r=>isNumber(r.db?.giftcardOrders)||isNumber(r.db?.giftcardPurchaseKrw))){
    const slot=element("div");slot.className="source-chart-slot";giftTarget.after(slot);
    mount(slot,"일별 기프티콘 완료 건수",rows,series([["giftcardOrders","완료"]],(r,k)=>r.db?.[k]),count);
    mount(slot,"일별 기프티콘 구매비",rows,series([["giftcardPurchaseKrw","구매비"]],(r,k)=>r.db?.[k]),formatKrw,"비용 원장 합계와는 구분한 참고 실적입니다.");
  }
}
