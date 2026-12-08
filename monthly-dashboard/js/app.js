import { renderFinanceOverview } from "./finance-overview.js?v=20261119-jp-estimate";
import { renderWeeklyEcpm } from "./weekly.js?v=20261118";
import { createSelectionState } from "./state.js?v=20260907-3";
import { showJapanRevenue } from "./japan-revenue.js?v=20261208-months";
import { renderDashboard } from "./sections.js?v=20261119-japan-profit";

const status = document.querySelector("#page-status");
const workspace = document.querySelector(".workspace");
const japanRevenue = document.querySelector("#jp-reconciled");
const freshness = document.querySelector("#freshness");
const monthSelect = document.querySelector("#month-select");
const countryTabs = [...document.querySelectorAll("[data-country]")];

function monthLabel(value) {
  if (!value) return "조회 가능한 월 없음";
  const [year, month] = value.split("-");
  return `${year}년 ${Number(month)}월`;
}

function syncSelectionUrl(selection) {
  const url = new URL(window.location.href);
  url.searchParams.set("country", selection.country);
  if (selection.country === "JP") {
    url.searchParams.delete("month");
    url.searchParams.delete("partnerView");
    if (url.hash && url.hash !== "#jp-reconciled") url.hash = "";
  } else {
    if (selection.month) url.searchParams.set("month", selection.month);
    else url.searchParams.delete("month");
    url.searchParams.set("partnerView", selection.partnerView);
    if (url.hash === "#jp-reconciled") url.hash = "";
  }
  window.history.replaceState(null, "", url.toString());
}

function showCountry(country) {
  const isJapan = country === "JP";
  workspace.dataset.view = country;
  japanRevenue.hidden = !isJapan;
  document.querySelector("#page-title").textContent = isJapan ? "일본 누적 수익" : "월 손익과 운영 흐름";
  document.querySelector("#view-label").textContent = isJapan ? "누적 수익" : "월간 운영";
  countryTabs.forEach((tab) => tab.setAttribute("aria-selected", String(tab.dataset.country === country)));
  if (isJapan) void showJapanRevenue(japanRevenue, freshness);
}

if (new URLSearchParams(window.location.search).get("country") === "JP") showCountry("JP");

function bind(payload) {
  const selectionState = createSelectionState(payload, window.localStorage, window.location.search);
  const refresh = () => {
    const selection = selectionState.value;
    syncSelectionUrl(selection);
    showCountry(selection.country);
    if (selection.country === "JP") return;
    monthSelect.replaceChildren(...selection.months.map((month) => new Option(monthLabel(month), month, false, month === selection.month)));
    document.querySelector("#previous-month").disabled = selection.months.indexOf(selection.month) <= 0;
    document.querySelector("#next-month").disabled = selection.months.indexOf(selection.month) >= selection.months.length - 1;
    const country = payload.countries?.[selection.country];
    renderWeeklyEcpm(payload, selection.country);
    renderFinanceOverview(payload, selection);
    const databaseThrough = country?.latestCompleteDate;
    const sourceThrough = country?.forecastMeta?.completeSourceThrough || country?.forecastMeta?.sourceThrough;
    freshness.textContent = databaseThrough
      ? `갱신 ${payload.asOfDate} · 운영 DB ${databaseThrough}${sourceThrough && sourceThrough < databaseThrough ? ` · 일부 수익원 ${sourceThrough}` : ""}`
      : "연결 대기";
    status.textContent = `한국 · ${monthLabel(selection.month)}`;
    renderDashboard({
      payload,
      selection,
      onPartnerViewChange: (nextView) => {
        selectionState.setPartnerView(nextView);
        refresh();
      },
    });
  };

  countryTabs.forEach((tab) => tab.addEventListener("click", () => { selectionState.setCountry(tab.dataset.country); refresh(); }));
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
  .then(bind)
  .catch((error) => {
    status.textContent = `데이터를 불러오지 못했습니다: ${error.message}`;
    if (workspace.dataset.view !== "JP") freshness.textContent = "갱신 확인 필요";
  });
