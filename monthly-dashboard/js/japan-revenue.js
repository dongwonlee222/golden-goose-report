import { renderBarChart } from "./chart.js?v=20261208-japan-trend";
import { formatDate, formatKrw, formatMonth } from "./format.js?v=20260907-2";

const series = [
  { key: "revenue", label: "확인된 수익", color: "#315e4c" },
  { key: "points", label: "포인트 비용", color: "#a66a2e" },
];

let reportRequest;

async function loadReport() {
  const response = await fetch("./japan-revenue.json", { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function createDailyRow(day) {
  const row = document.createElement("tr");
  row.dataset.date = day.date;
  row.tabIndex = -1;
  const heading = document.createElement("th");
  heading.scope = "row";
  heading.textContent = formatDate(day.date);
  row.append(heading);
  for (const key of ["admob", "max", "adjoe", "cpx", "revenue", "points"]) {
    row.insertCell().textContent = formatKrw(day[key]);
  }
  return row;
}

function createMonthlyRow(month, through) {
  const row = document.createElement("tr");
  const heading = document.createElement("th");
  heading.scope = "row";
  heading.textContent = formatMonth(month.month);
  if (through.startsWith(month.month)) {
    const date = document.createElement("small");
    date.textContent = `${formatDate(through)}까지`;
    heading.append(date);
  }
  row.append(heading);
  for (const key of ["revenue", "points", "difference"]) {
    row.insertCell().textContent = formatKrw(month[key]);
  }
  return row;
}

function renderReport(section, report) {
  const { start, through, cpxThrough, totals, months, days } = report;
  section.querySelector("#japan-period").textContent = `${start} ~ ${through} 집계`;
  section.querySelector("#japan-cpx-through").textContent = `(${formatDate(cpxThrough)}까지)`;
  for (const cell of section.querySelectorAll("[data-japan-total]")) {
    const key = cell.dataset.japanTotal;
    const value = totals[key];
    cell.textContent = `${key === "difference" && value > 0 ? "+" : ""}${formatKrw(value)}`;
  }
  if (months?.length) {
    section.querySelector("#japan-monthly").hidden = false;
    section.querySelector("#japan-monthly-rows").replaceChildren(...months.map((month) => createMonthlyRow(month, through)));
  }
  if (!days.length) return;
  section.querySelector("#japan-trend").hidden = false;
  section.querySelector("#japan-trend-period").textContent =
    `${formatDate(days[0].date)}~${formatDate(days.at(-1).date)} · 포인트 비용은 소멸 차감 후`;
  section.querySelector("#japan-daily-rows").replaceChildren(...days.map(createDailyRow));
  renderBarChart(section.querySelector("#japan-chart"), {
    rows: days,
    series,
    valueFormatter: formatKrw,
    label: "일본 일별 확인 수익과 순포인트 비용, 원화",
  });
}

export async function showJapanRevenue(section, freshness) {
  if (!reportRequest) {
    freshness.textContent = "일본 수익 확인 중";
    reportRequest = loadReport().catch(() => {
      reportRequest = undefined;
      return null;
    });
  }
  const report = await reportRequest;
  if (section.hidden) return;
  if (!report) {
    section.querySelector("#japan-period").textContent = "일본 수익 데이터를 불러오지 못했습니다.";
    freshness.textContent = "일본 수익 갱신 확인 필요";
    return;
  }
  freshness.textContent = `일본 수익 집계 ${report.through}까지`;
  if (section.dataset.rendered === report.through) return;
  renderReport(section, report);
  section.dataset.rendered = report.through;
}
