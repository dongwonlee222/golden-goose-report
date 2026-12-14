import {renderComparison} from "./bidding-comparison.js?v=2";
import { bindMonthlyDailyTables } from "./monthly-daily-tables.js?v=20261214-pb5";
import { renderSourceCharts } from "./source-charts.js?v=20261214-ecpm2";
import { buildFinanceCoverage, showFinanceCoverage } from "./finance-source-flow.js?v=20261214-gift";
import { renderSupplementalMetrics } from "./monthly-source-metrics.js?v=20261210-revenue-original";
import { renderFinanceOverview } from "./finance-overview.js?v=20261211-monthly-cost";
import { renderWeeklyEcpm } from "./weekly.js?v=20261211-operations-areas-v2";
import { createSelectionState } from "./state.js?v=20260907-3";
import { showJapanRevenue } from "./japan-revenue.js?v=20261208-months";
import { registeredLedgerRows } from "./registered-ledger.js?v=20261214-members-v2";
import { renderDashboard } from "./sections.js?v=20261214-members-v2";
import { mergePublicOperations, renderMonthlyOperations, includeLedgerParticipation } from "./monthly-operations.js?v=20261211-network-tab";
import { bindMonthlyNetworkMix, mergeNetworkArchive } from "./monthly-network-mix.js?v=20261211-historical-ad-data";
import { renderMonthlySummary } from "./monthly-summary.js?v=20261214-pb3";
import { adCostComparison, consolidatedHistorical, historicalProfit, mergeCountryDays, parseJapanReconciled,
  renderCumulativeProfit } from "./cumulative-profit.js?v=20261211-profit-zero-axis";

const status = document.querySelector("#page-status");
const workspace = document.querySelector(".workspace");
const japanRevenue = document.querySelector("#jp-reconciled");
const freshness = document.querySelector("#freshness");
const monthSelect = document.querySelector("#month-select");
const countryTabs = [...document.querySelectorAll("[data-country]")];
const operationsBlock = document.querySelector("#monthly-operations");
const renderNetworkMix = bindMonthlyNetworkMix(document.querySelector("#network-mix"));
const renderMonthlyDailyTables = bindMonthlyDailyTables();
const initial = new URLSearchParams(window.location.search);
let legacyJapan = initial.get("country") === "JP" && (initial.get("view") === "legacy-jp" || window.location.hash === "#jp-reconciled");

const monthlyPanels = [...workspace.querySelectorAll("[data-monthly-panel]")];
const monthlyTabs = [...workspace.querySelectorAll("[data-monthly-tab]")];
let paintCumulative = () => {};

function showMonthlyPanel() {
  const target = document.getElementById(window.location.hash.slice(1));
  const panel = target?.closest("[data-monthly-panel]")?.dataset.monthlyPanel ?? "overview";
  workspace.dataset.activeMonthlyPanel = panel;
  monthlyPanels.forEach((item) => { item.hidden = item.dataset.monthlyPanel !== panel; });
  monthlyTabs.forEach((tab) => {
    if (tab.dataset.monthlyTab === panel) tab.setAttribute("aria-current", "location");
    else tab.removeAttribute("aria-current");
  });
  if (panel === "cumulative-profit") paintCumulative();
  return target;
}

showMonthlyPanel();
workspace.querySelector(".monthly-tabs").addEventListener("click", (event) => {
  const tab = event.target.closest("[data-monthly-tab]");
  if (!tab || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (window.location.hash !== tab.hash) window.history.pushState(null, "", tab.href);
  showMonthlyPanel();
  window.scrollTo({ top: 0, behavior: "instant" });
});
window.addEventListener("hashchange", () => showMonthlyPanel()?.scrollIntoView());

function monthLabel(value) {
  if (!value) return "조회 가능한 월 없음";
  const [year, month] = value.split("-");
  return `${year}년 ${Number(month)}월`;
}

function syncSelectionUrl(selection) {
  const url = new URL(window.location.href);
  url.searchParams.set("country", selection.country);
  if (legacyJapan && selection.country === "JP") {
    url.searchParams.set("view", "legacy-jp");
    url.searchParams.delete("month");
    url.searchParams.delete("partnerView");
    if (url.hash && url.hash !== "#jp-reconciled") url.hash = "";
  } else {
    url.searchParams.delete("view");
    if (selection.month) url.searchParams.set("month", selection.month);
    else url.searchParams.delete("month");
    url.searchParams.set("partnerView", selection.partnerView);
    if (url.hash === "#jp-reconciled") url.hash = "";
  }
  window.history.replaceState(null, "", url.toString());
}

function showCountry(country) {
  const isJapan = legacyJapan && country === "JP";
  workspace.dataset.view = isJapan ? "JP-legacy" : country;
  japanRevenue.hidden = !isJapan;
  document.querySelector("#page-title").textContent = isJapan ? "일본 누적 수익" : "월간 운영";
  document.title = (isJapan ? "일본 누적 수익" : "월간 운영") + " | 황금거위";
  document.querySelector("#view-label").textContent = isJapan ? "누적 수익" : "월간 운영";
  countryTabs.forEach((tab) => tab.setAttribute("aria-selected", String(tab.dataset.country === country)));
  if (isJapan) void showJapanRevenue(japanRevenue, freshness);
}

if (initial.get("country") === "JP") showCountry("JP");

function bind(payload, operations, supplemental, dbActuals, registrations, latest, googleAds, networkArchive, japanHistory, jpReconciled, ecpmDaily) {
  for (const country of ["KR","JP"]) {
    const entry = payload.countries?.[country];
    if (entry) entry.availableMonths = [...new Set([...entry.availableMonths, ...operations[country].map(row=>row.date.slice(0,7))])].sort();
  }
  const selectionState = createSelectionState(payload, window.localStorage, window.location.search);
  const profitScope = document.querySelector("#profit-scope");
  const priorScope = initial.get("profitScope") ?? (window.location.hash === "#cumulative-profit" ? initial.get("country") : null);
  profitScope.value = ["KR","JP"].includes(priorScope) ? priorScope : "ALL";
  let renderedScope;
  const prepared = new Map();
  function countryProfit(country) {
    if (prepared.has(country)) return prepared.get(country);
    const ledger = payload.countries[country];
    const rows = operations[country];
    const months = new Set([
      ...rows.map((row) => row.date.slice(0, 7)),
      ...Object.keys(supplemental?.history ?? {}).map((date) => date.slice(0, 7)),
    ]);
    const recent = [...months].sort().reverse().find((month) =>
      rows.some((row) => row.date.startsWith(month))
      || Object.entries(supplemental?.history ?? {}).some(([date, source]) =>
        date.startsWith(month) && (source.adjoe?.[country] || source.cpx?.[country])));
    const coverageFor = (month) => buildFinanceCoverage(rows.filter((row) => row.date.startsWith(month)), supplemental,
      ledger?.months?.[month], { country, month }, dbActuals, googleAds, registrations);
    const recentCoverage = recent && coverageFor(recent);
    const historical = country === "JP" && jpReconciled ? jpReconciled : historicalProfit(ledger);
    const anchor = historical.anchor;
    const continuation = anchor ? [...months].sort().filter((month) => month >= anchor.month)
      .flatMap((month) => (month === recent ? recentCoverage : coverageFor(month)).rows) : [];
    const provisional = recentCoverage?.provisional;
    if (provisional) {
      const days = recentCoverage.rows.filter((day) => day.d >= provisional.from && day.d <= provisional.through);
      provisional.comparison = adCostComparison(days);
    }
    const result = {ledger, historical, continuation, recentCoverage};
    prepared.set(country, result);
    return result;
  }
  paintCumulative = () => {
    const scope = profitScope.value;
    if ((legacyJapan && selectionState.value.country === "JP") || renderedScope === scope) return;
    const root = document.querySelector("#cumulative-profit");
    if (scope === "ALL") {
      const kr = countryProfit("KR");
      const jp = countryProfit("JP");
      const historical = consolidatedHistorical(kr.historical, jp.historical);
      const paired = mergeCountryDays(kr.continuation, jp.continuation);
      const latestMonth = paired.at(-1)?.d.slice(0, 7);
      const latestDays = paired.filter((day) => day.d.startsWith(latestMonth));
      const comparison = adCostComparison(latestDays);
      const dates = new Set(latestDays.map((day) => day.d));
      const period = comparison ? {
        from: latestDays[0].d, through: latestDays.at(-1).d, days: comparison.days,
        revenue: {krw: comparison.revenue}, spend: comparison.spend, profit: comparison.withProfit, comparison,
        missingCosts: [...new Set([...(kr.recentCoverage?.provisional?.missingCosts ?? []),
          ...(jp.recentCoverage?.provisional?.missingCosts ?? [])])],
        byCountry: [["한국", adCostComparison(kr.continuation.filter((day) => dates.has(day.d)))],
          ["일본", adCostComparison(jp.continuation.filter((day) => dates.has(day.d)))]],
      } : null;
      renderCumulativeProfit(root, scope, historical ? kr.ledger : null, period, null, paired, null, historical);
    } else {
      const selected = countryProfit(scope);
      renderCumulativeProfit(root, scope, selected.ledger, selected.recentCoverage?.provisional,
        japanHistory, selected.continuation, jpReconciled);
    }
    renderedScope = scope;
  };
  profitScope.addEventListener("change", () => {
    const url = new URL(window.location.href);
    url.searchParams.set("profitScope", profitScope.value);
    window.history.replaceState(null, "", url.toString());
    paintCumulative();
  });
  const refresh = () => {
    const selection = selectionState.value;
    syncSelectionUrl(selection);
    showCountry(selection.country);
    if (legacyJapan && selection.country === "JP") return;
    monthSelect.replaceChildren(...selection.months.map((month) => new Option(monthLabel(month), month, false, month === selection.month)));
    document.querySelector("#previous-month").disabled = selection.months.indexOf(selection.month) <= 0;
    document.querySelector("#next-month").disabled = selection.months.indexOf(selection.month) >= selection.months.length - 1;
    const country = payload.countries?.[selection.country];
    const selectedLedger = country?.months?.[selection.month];
    const registeredRows = registeredLedgerRows(selectedLedger, registrations, selection);
    const operationalMonthRows = includeLedgerParticipation(
      operations[selection.country].filter(row => row.date.startsWith(selection.month + "-")),
      registeredRows,
    );
    const coverage = buildFinanceCoverage(operationalMonthRows, supplemental, selectedLedger, selection, dbActuals, googleAds, registrations);
    const reference = selection.country === "JP" && selection.month <= "2026-09"
      ? japanHistory?.months?.find(({ month }) => month === selection.month)
      : null;
    renderMonthlySummary(operationsBlock, operationalMonthRows, selection, selectedLedger, coverage, registeredRows, reference);
    renderMonthlyOperations(operationalMonthRows, selection);
    const archive = networkArchive?.version === 1 ? networkArchive.countries?.[selection.country] : null;
    const rowsWithArchive = mergeNetworkArchive(operationalMonthRows, archive, selection.month);
    renderNetworkMix(rowsWithArchive, selection);
    const trafficReference = selection.country === "JP"
      ? Object.entries(latest?.history ?? {}).flatMap(([date, source]) =>
        date.startsWith(selection.month + "-") && source.admobTrafficReference?.JP
          ? [{ date, ...source.admobTrafficReference.JP }] : [])
      : [];
    showFinanceCoverage(coverage, selection.month, trafficReference);
    renderMonthlyDailyTables(operationalMonthRows, selection, {
      books: payload, affiliates: supplemental, db: dbActuals, ads: googleAds, registered: registrations,
    });
    renderSupplementalMetrics(supplemental, selection, selectedLedger?.days?.at(-1)?.date);
    renderWeeklyEcpm(payload, selection.country);
    renderFinanceOverview(payload, selection);
    const operationalThrough = operationalMonthRows.at(-1)?.date;
    const financeThrough = selectedLedger?.days?.at(-1)?.date;
    freshness.textContent = operationalThrough || financeThrough ? `최근 자료 ${[operationalThrough,financeThrough].filter(Boolean).sort().at(-1).slice(5).replace("-","/")}` : "기준일 미확인";
    status.hidden = true;
    renderDashboard({
      payload,
      selection,
      registeredRows,
      operationalMonth: operationalMonthRows.length > 0,
      verifiedRevenue: coverage.observed.length > 0,
      provisionalProfit: Boolean(coverage.provisional),
      verifiedSpend: coverage.rows.some((row) => row.costs.length),
      onPartnerViewChange: (nextView) => {
        selectionState.setPartnerView(nextView);
        refresh();
      },
    });
    renderComparison(selection,ecpmDaily);
    renderSourceCharts(coverage, operationalMonthRows, selection, rowsWithArchive);
    if (workspace.dataset.activeMonthlyPanel === "cumulative-profit") paintCumulative();
  };

  countryTabs.forEach((tab) => tab.addEventListener("click", () => {
    legacyJapan = false;
    const month = selectionState.value.month;
    selectionState.setCountry(tab.dataset.country);
    if (selectionState.value.months.includes(month)) selectionState.setMonth(month);
    refresh();
  }));
  monthSelect.addEventListener("change", () => { selectionState.setMonth(monthSelect.value); refresh(); });
  document.querySelector("#previous-month").addEventListener("click", () => { selectionState.previousMonth(); refresh(); });
  document.querySelector("#next-month").addEventListener("click", () => { selectionState.nextMonth(); refresh(); });
  document.querySelector("#current-month").addEventListener("click", () => { selectionState.goCurrent(); refresh(); });
  refresh();
  const target = showMonthlyPanel();
  if (target && !monthlyTabs.some((tab) => tab.hash === window.location.hash)) {
    requestAnimationFrame(() => target.scrollIntoView());
  }
}

fetch("./data.json", { cache: "no-store" })
  .then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  })
  .then(async payload => {
    const get = async file => { try { const r = await fetch(file, {cache:"no-store"}); return r.ok ? await r.json() : null; } catch { return null; } };
    const [base, latest, supplemental, dbActuals, registrations, googleAds, networkArchive, japanHistory, jpReconciled, ecpmDaily] = await Promise.all([
      get("./japan-ad-operations/data.json"),
      get("./japan-ad-operations/latest-sources.json"),
      get("./japan-ad-operations/monthly-sources.json"),
      get("./db-actuals.json"),
      get("./registered-operations.json"),
      get("./google-ads-actuals.json"),
      get("./historical-network-mix.json"),
      get("./japan-revenue.json"),
      fetch("../datasets/japan_monthly_profit.csv", {cache:"no-store"})
        .then((response) => response.ok ? response.text() : "")
        .then(parseJapanReconciled).catch(() => null),
      get("./ecpm-daily.json"),
    ]);
    bind(payload, { KR:mergePublicOperations(base,latest,"KR"), JP:mergePublicOperations(base,latest,"JP") }, supplemental, dbActuals, registrations, latest, googleAds, networkArchive, japanHistory, jpReconciled, ecpmDaily);
  })
  .catch((error) => {
    status.textContent = `데이터를 불러오지 못했습니다: ${error.message}`;
    if (workspace.dataset.view !== "JP-legacy") freshness.textContent = "갱신 확인 필요";
  });
