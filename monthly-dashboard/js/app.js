import { renderFinanceOverview } from "./finance-overview.js?v=20261119-jp-estimate";
import { renderWeeklyEcpm } from "./weekly.js?v=20261118";
import { createSelectionState } from "./state.js?v=20260907-3";
import { showJapanRevenue } from "./japan-revenue.js?v=20261208-months";
import { renderDashboard } from "./sections.js?v=20261119-japan-profit";
import { mergePublicOperations, renderMonthlyOperations } from "./monthly-operations.js?v=20261210";

const status = document.querySelector("#page-status");
const workspace = document.querySelector(".workspace");
const japanRevenue = document.querySelector("#jp-reconciled");
const freshness = document.querySelector("#freshness");
const monthSelect = document.querySelector("#month-select");
const countryTabs = [...document.querySelectorAll("[data-country]")];
const operationsBlock = document.querySelector("#monthly-operations");
const legacyToggle = document.querySelector("#legacy-toggle");
const initial = new URLSearchParams(window.location.search);
let legacyJapan = initial.get("country") === "JP" && (initial.get("view") === "legacy-jp" || window.location.hash === "#jp-reconciled");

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
  document.querySelector("#page-title").textContent = isJapan ? "일본 누적 수익" : "월 손익과 운영 흐름";
  document.querySelector("#view-label").textContent = isJapan ? "누적 수익" : "월간 운영";
  countryTabs.forEach((tab) => tab.setAttribute("aria-selected", String(tab.dataset.country === country)));
  legacyToggle.href = isJapan ? "?country=JP" : "?country=JP&view=legacy-jp";
  legacyToggle.textContent = isJapan ? "일본 월간 운영으로 돌아가기" : "일본 누적 수익 (기존)";
  if (isJapan) void showJapanRevenue(japanRevenue, freshness);
}

if (initial.get("country") === "JP") showCountry("JP");

function bind(payload, operations) {
  for (const country of ["KR","JP"]) {
    const entry = payload.countries?.[country];
    if (entry) entry.availableMonths = [...new Set([...entry.availableMonths, ...operations[country].map(row=>row.date.slice(0,7))])].sort();
  }
  const selectionState = createSelectionState(payload, window.localStorage, window.location.search);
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
    const selectedRows = operations[selection.country];
    renderMonthlyOperations(operationsBlock, selectedRows, selection, selectedLedger);
    renderWeeklyEcpm(payload, selection.country);
    renderFinanceOverview(payload, selection);
    const databaseThrough = country?.latestCompleteDate;
    const sourceThrough = country?.forecastMeta?.completeSourceThrough || country?.forecastMeta?.sourceThrough;
    const operationalThrough = selectedRows.filter(row=>row.date.startsWith(selection.month+"-")).at(-1)?.date;
    const financeThrough = selectedLedger?.days?.at(-1)?.date;
    freshness.textContent = `손익 원장 ${financeThrough ?? "미집계"} · 광고·참여 ${operationalThrough ?? "별도 집계 없음"}`;
    status.textContent = `${selection.country === "KR" ? "한국" : "일본"} · ${monthLabel(selection.month)}`;
    renderDashboard({
      payload,
      selection,
      onPartnerViewChange: (nextView) => {
        selectionState.setPartnerView(nextView);
        refresh();
      },
    });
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
}

fetch("./data.json", { cache: "no-store" })
  .then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  })
  .then(async payload => {
    const get = async file => { try { const r = await fetch(file, {cache:"no-store"}); return r.ok ? await r.json() : null; } catch { return null; } };
    const [base, latest] = await Promise.all([get("./japan-ad-operations/data.json"), get("./japan-ad-operations/latest-sources.json")]);
    bind(payload, { KR:mergePublicOperations(base,latest,"KR"), JP:mergePublicOperations(base,latest,"JP") });
  })
  .catch((error) => {
    status.textContent = `데이터를 불러오지 못했습니다: ${error.message}`;
    if (workspace.dataset.view !== "JP-legacy") freshness.textContent = "갱신 확인 필요";
  });
