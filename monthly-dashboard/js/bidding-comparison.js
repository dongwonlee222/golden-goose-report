import { renderLineChart } from "./chart.js?v=20260929-1";
import { formatUsd,formatKrw,roundRevenueKrw,USD_TO_KRW_REFERENCE } from "./format.js?v=20261210-revenue-original";

const lines = [
  ["max","MAX 전체","#15647b"], ["google","Google Bidding","#245dd1"],
  ["other","기타 매체","#b24d2e"], ["direct","직접 AdMob","#7752a1"]
].map(([key,label,color],i)=>({key,label,color,borderDash:i===3?[5,4]:[]}));
const count = n=>n==null?"—":n.toLocaleString("ko-KR");
const pct = n=>n==null?"—":n.toLocaleString("ko-KR",{maximumFractionDigits:3})+"%";
const usd = n=> n==null?"—":formatUsd(n);
const ratio = (a,b,k)=>a!=null && b>0 ? k*a/b : null;

export function metrics(items) {
  const sum = key=>items.length && items.every(x=>Number.isFinite(x?.[key]))
    ? items.reduce((a,x)=>a+x[key],0) : null;
  const n=sum("impressions"), g=sum("googleImpressions"), total=sum("usd"), bid=sum("googleUsd");
  const attempts=sum("attempts"), responses=sum("responses");
  const won=x=>x==null?null:roundRevenueKrw(x*USD_TO_KRW_REFERENCE);
  const revenue={max:won(total),google:won(bid),other:total!=null && bid!=null?won(total-bid):null,direct:won(sum("directUsd"))};
  return {revenue,max:ratio(total,n,1000),google:ratio(bid,g,1000),
    other:total!=null && bid!=null && g!=null ? ratio(total-bid,n-g,1000):null,
    direct:ratio(sum("directUsd"),sum("directImpressions"),1000),
    share:ratio(g,n,100),response:ratio(responses,attempts,100),n,g,attempts,responses};
}

export function renderComparison(selection,data) {
  const box=document.getElementById("bid-compare");
  const plot=box.querySelector(".bid-plot");
  const sales=box.querySelector(".bid-sales");
  sales.__chart?.destroy();sales.__chart=null;sales.replaceChildren();
  plot.__chart?.destroy();plot.__chart=null;
  box.hidden=selection.month<"2026-12";
  if(box.hidden)return;
  const os=box.querySelector("#bid-os"), format=box.querySelector("#bid-format");
  const dates=Object.entries(data?.[selection.country]??{}).filter(([d])=>d.startsWith(selection.month+"-") && d>="2026-12-04").sort(([a],[b])=>a.localeCompare(b));
  function draw(){
    const units=([,day])=>(os.value==="all"?["android","ios"]:[os.value]).flatMap(system=>
      (format.value==="all"?["iv","rv"]:[format.value]).map(f=>day[system]?.[f]));
    const rows=dates.map(item=>({date:item[0],...metrics(units(item))}));
    const totals=metrics(dates.flatMap(units));
    const summary=box.querySelector(".bid-stats");
    summary.replaceChildren();
    for(const [label,value] of [["MAX 전체",usd(totals.max)],["Google Bidding",usd(totals.google)],["기타 매체",usd(totals.other)],["Google 노출 비중",pct(totals.share)],["Google 입찰 응답률",pct(totals.response)]]){
      const tile=document.createElement("div"),name=document.createElement("span"),amount=document.createElement("strong");
      name.textContent=label;amount.textContent=value;tile.append(name,amount);summary.append(tile);
    }
    box.querySelector(".bid-period").textContent=rows.length?rows[0].date+" ~ "+rows.at(-1).date+" · "+rows.length+"일 · 노출 1,000회당 US$":"선택한 기간의 비교 자료가 없습니다.";
    plot.__chart?.destroy();plot.__chart=null;plot.replaceChildren();
    if(rows.length)renderLineChart(plot,{rows,series:lines,valueFormatter:usd,label:"일별 eCPM 비교"});
    sales.__chart?.destroy();sales.__chart=null;sales.replaceChildren();
    if(rows.length)renderLineChart(sales,{rows:rows.map(r=>({date:r.date,...r.revenue})),series:lines,valueFormatter:formatKrw,label:"일별 광고 수익 비교 · 원"});
    box.querySelector("tbody").replaceChildren(...rows.reverse().map(r=>{
      const tr=document.createElement("tr");
      [r.date.slice(5).replace("-","/"),usd(r.max),usd(r.google),usd(r.other),usd(r.direct),pct(r.share),pct(r.response),count(r.g),count(r.n),count(r.responses),count(r.attempts)].forEach((v,i)=>{
        const cell=document.createElement(i?"td":"th");if(!i)cell.scope="row";cell.textContent=v;tr.append(cell);
      });
      return tr;
    }));
  }
  os.onchange=draw;format.onchange=draw;draw();
}
