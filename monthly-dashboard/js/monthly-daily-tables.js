import { buildDailyOperatingLedger, renderDailyOperatingRows, replaceDailyRows } from "../japan-ad-operations/daily-ledger.js?v=20261214-pb5";
import { calendarLedgerRows } from "./finance-source-flow.js?v=20261214-pb";
import { formatUsd } from "./format.js?v=20261210-revenue-original";

const count = new Intl.NumberFormat("ko-KR");
const percent = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });
const present = value => typeof value === "number" && Number.isFinite(value);
const missing = "미집계";

export function dailyPlacementStats(placements, format) {
  const types = format === "all" ? ["iv", "rv"] : [format];
  const entries = types.map(type => placements?.[type]);
  if (entries.some(entry => !present(entry?.impressions))) return null;
  const impressions = entries.reduce((sum, entry) => sum + entry.impressions, 0);
  const requests = entries.every(entry => present(entry.requests))
    ? entries.reduce((sum, entry) => sum + entry.requests, 0) : null;
  const ecpm = impressions && entries.every(entry => entry.impressions === 0 || present(entry.ecpm))
    ? entries.reduce((sum, entry) => sum + entry.impressions * (entry.ecpm ?? 0), 0) / impressions
    : null;
  const delivery = requests > 0 && requests >= impressions ? impressions / requests * 100 : null;
  return { impressions, requests, delivery, ecpm };
}

function placementCells(stats) {
  return [
    present(stats?.requests) ? count.format(stats.requests) : missing,
    present(stats?.impressions) ? count.format(stats.impressions) : missing,
    present(stats?.delivery) ? percent.format(stats.delivery) + "%" : missing,
    present(stats?.ecpm) ? formatUsd(stats.ecpm) : missing,
  ];
}

export function bindMonthlyDailyTables() {
  const formatSelect = document.getElementById("monthly-daily-ad-format");
  let dates = [];
  let byDate = new Map();

  function renderAdRows() {
    replaceDailyRows("monthly-daily-ad-rows", dates.map(date => ({ date })), ({ date }) => {
      const day = byDate.get(date);
      return ["admob", "max"].flatMap(platform => placementCells(dailyPlacementStats(day?.[platform], formatSelect.value)));
    });
  }

  formatSelect.addEventListener("change", renderAdRows);
  return (operations, selection, sources) => {
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
    dates = calendarLedgerRows([], selection.month, today).map(row => row.d).reverse();
    byDate = new Map(operations.map(row => [row.date, row]));
    const showBidding = selection.month >= "2026-12";
    document.getElementById("google-bid-note").hidden = !showBidding;
    const header = document.getElementById("daily-revenue-rows").closest("table").tHead.rows[0];
    document.getElementById("max-daily-total").textContent = showBidding ? "MAX 전체 (Google Bidding 포함)" : "MAX 전체";
    const bidColumn = header.querySelector("#google-bid-daily");
    if (showBidding && !bidColumn) {
      const th = document.createElement("th");
      th.scope = "col";
      th.id = "google-bid-daily";
      th.textContent = "Google Bidding";
      document.getElementById("max-daily-total").after(th);
    } else if (!showBidding) {
      bidColumn?.remove();
    }
    renderDailyOperatingRows(buildDailyOperatingLedger(dates, selection.country, operations, sources));
    renderAdRows();
  };
}
