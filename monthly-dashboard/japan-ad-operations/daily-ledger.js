import { buildFinanceCoverage } from "../js/finance-source-flow.js?v=20261214-pb";
import { formatKrw, formatRevenueWithUsd, USD_TO_KRW_REFERENCE } from "../js/format.js?v=20261210-revenue-original";

const revenueColumns = [
  ["MAX", "max"], ["직접 AdMob", "admob"], ["기존 앱 광고", "legacy"],
  ["애드조", "adjoe"], ["CPX", "cpx"], ["TNK", "tnk"],
];
const costColumns = ["Google Ads", "포인트 순비용", "TNK 유입비", "기타 광고비", "서버비", "경품비"];
const numeric = value => typeof value === "number" && Number.isFinite(value);
const count = new Intl.NumberFormat("ko-KR");
const isoDay = date => date.toISOString().slice(0, 10);

export function operatingDates(range, last, earliest, maxStart) {
  if (!earliest) return [];
  let start = earliest;
  if (range === "max") start = maxStart ?? earliest;
  if (range === "month") start = last.slice(0, 7) + "-01";
  if (/^\d+$/.test(range)) {
    const day = new Date(last + "T00:00:00Z");
    day.setUTCDate(day.getUTCDate() - Number(range) + 1);
    start = isoDay(day);
  }
  const dates = [];
  const day = new Date((start > earliest ? start : earliest) + "T00:00:00Z");
  while (isoDay(day) <= last) {
    dates.push(isoDay(day));
    day.setUTCDate(day.getUTCDate() + 1);
  }
  return dates;
}

function wonRevenue(value) {
  return numeric(value) ? { krw: value, usd: null } : null;
}

function sumKnown(values) {
  const known = values.filter(numeric);
  return known.length ? known.reduce((sum, value) => sum + value, 0) : null;
}

export function buildDailyOperatingLedger(dates, country, operations, sources) {
  const byDate = new Map();
  const countryBooks = sources.books?.countries?.[country]?.months;
  for (const month of new Set(dates.map(date => date.slice(0, 7)))) {
    const book = countryBooks?.[month];
    const metrics = new Map(book?.days?.map(row => [row.date, row.metrics]));
    const coverage = buildFinanceCoverage(operations, sources.affiliates, book,
      { country, month }, sources.db, sources.ads, sources.registered);
    for (const row of coverage.rows) {
      const historical = metrics.get(row.d) ?? {};
      const revenues = new Map(revenueColumns.map(([label, key]) => [label, row.revenues[key] ?? null]));
      if (!row.revenues.max && !row.revenues.admob) {
        revenues.set("기존 앱 광고", wonRevenue(historical.app_ad_revenue_krw));
      }
      revenues.set("애드조", row.revenues.adjoe ?? wonRevenue(historical.adjoe_revenue_krw));
      revenues.set("CPX", row.revenues.cpx ?? wonRevenue(historical.cpx_revenue_krw));
      revenues.set("TNK", wonRevenue(historical.tnk_revenue_krw));
      const verifiedCosts = new Map(row.costs);
      const costs = new Map(costColumns.map(label => [label, verifiedCosts.get(label) ?? null]));
      const points = sources.registered?.countries?.[country]?.[row.d]?.net_reward_points_krw;
      if (costs.get("포인트 순비용") === null && numeric(points)) costs.set("포인트 순비용", points);
      const revenueTotal = sumKnown([...revenues.values()].map(value => value?.krw));
      const spendTotal = sumKnown([...costs.values()]);
      const historicalAds = numeric(historical.google_ads_cost_krw) ? {
        costKrw: historical.google_ads_cost_krw,
        installations: historical.google_ads_conversions,
        impressions: historical.google_ads_impressions,
        cpaKrw: historical.google_ads_cpa_krw,
      } : null;
      byDate.set(row.d, { date: row.d, bidding:row.bidding?.total, revenueTotal, spendTotal, revenues, costs, ads: historicalAds ?? row.ads });
    }
  }
  return dates.map(date => byDate.get(date) ?? {
    date, revenues: new Map(), costs: new Map(), revenueTotal: null, spendTotal: null, ads: null,
  });
}

const money = value => numeric(value) ? formatKrw(value) : "미집계";
const number = value => numeric(value) ? count.format(value) : "미집계";
const revenueText = value => value ? formatRevenueWithUsd(value.krw, value.usd ?? null, value.hasWonSource) : "미집계";

export function replaceDailyRows(id, rows, getCells) {
  const body = document.getElementById(id);
  body.replaceChildren(...[...rows].reverse().map(row => {
    const tr = document.createElement("tr");
    const date = document.createElement("th");
    date.scope = "row";
    date.textContent = row.date.replaceAll("-", ".");
    tr.append(date);
    for (const value of getCells(row)) {
      const cell = document.createElement("td");
      cell.textContent = value;
      tr.append(cell);
    }
    return tr;
  }));
}

export function renderDailyOperatingLedger(rows) {
  document.getElementById("daily-finance-period").textContent = rows.length
    ? rows[0].date.replaceAll("-", ".") + " ~ " + rows.at(-1).date.replaceAll("-", ".") + " · " + rows.length + "일"
    : "선택 기간에 표시할 날짜가 없습니다.";
  document.getElementById("daily-finance-basis").textContent =
    "전체 광고 형식 기준입니다. 확인된 항목만 합산하며 달러 원천은 1달러당 " + money(USD_TO_KRW_REFERENCE)
    + "을 적용합니다. 월 단위로만 확인된 비용은 월간판에서 볼 수 있습니다.";
  renderDailyOperatingRows(rows);
}

export function renderDailyOperatingRows(rows) {
  replaceDailyRows("daily-revenue-rows", rows, row => [
    money(row.revenueTotal),
    revenueText(row.revenues.get("MAX")),
    ...(document.getElementById("google-bid-daily") ? [row.bidding ? revenueText(row.bidding) : "—"] : []),
    ...revenueColumns.slice(1).map(([label]) => revenueText(row.revenues.get(label))),
  ]);
  replaceDailyRows("daily-spend-rows", rows, row => [
    money(row.spendTotal),
    ...costColumns.map(label => money(row.costs.get(label))),
  ]);
  replaceDailyRows("daily-acquisition-rows", rows, ({ ads }) => [
    money(ads?.costKrw), number(ads?.impressions), number(ads?.installs ?? ads?.installations), money(ads?.costPerInstallKrw ?? ads?.cpaKrw),
  ]);
}
