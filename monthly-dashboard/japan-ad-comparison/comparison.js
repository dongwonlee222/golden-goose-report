const integer = new Intl.NumberFormat("ko-KR");
const decimals = new Intl.NumberFormat("ko-KR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const ecpm = (value) => `US$${decimals.format(value)}`;
const people = (value) => `${integer.format(value)}명`;
const won = (value) => `${integer.format(value)}원`;
const percent = (value) => `${decimals.format(value)}%`;
const dayLabel = (date) => date.slice(5).replace("-", "/");

const firstMaxDate = japanAdComparison.find((row) => row.max !== null).date;
const periods = {
  all: japanAdComparison,
  transition: japanAdComparison.filter((row) => row.date >= firstMaxDate),
  after: japanAdComparison.filter((row) => row.date > firstMaxDate),
};

function weightedEcpm(entries) {
  const impressions = entries.reduce((sum, entry) => sum + entry.impressions, 0);
  const weighted = entries.reduce((sum, entry) => sum + entry.ecpm * entry.impressions, 0);
  return impressions ? ecpm(weighted / impressions) : "—";
}

const before = japanAdComparison.filter((row) => row.date < firstMaxDate).slice(-3);
document.querySelector("#admob-ecpm").textContent = weightedEcpm(before.map((row) => row.admob));
document.querySelector("#max-ecpm").textContent = weightedEcpm(periods.after.map((row) => row.max));
for (const platform of ["admob", "max"]) {
  const revenue = periods.after.reduce((sum, row) => sum + row[platform].revenue, 0);
  document.querySelector(`#${platform}-revenue`).textContent = won(revenue);
}

const tableBody = document.querySelector("tbody");

function share(platform, other = false) {
  if (!platform?.impressions) return null;
  const count = other ? platform.impressions - platform.network : platform.network;
  return count / platform.impressions * 100;
}

function shareCell(value, count) {
  if (value === null) return "<td>—</td>";
  return `<td>${percent(value)}<span class="network-count">${integer.format(count)}회</span></td>`;
}

function platformCells(platform) {
  if (platform === null) return "<td>—</td>".repeat(5);
  return `<td>${won(platform.revenue)}</td><td>${ecpm(platform.ecpm)}</td>
    <td>${integer.format(platform.impressions)}</td>
    ${shareCell(share(platform), platform.network)}
    ${shareCell(share(platform, true), platform.impressions - platform.network)}`;
}

function renderTable(rows) {
  tableBody.innerHTML = [...rows].reverse().map((row) => {
    const transition = row.date === firstMaxDate;
    return `
      <tr${transition ? ' class="transition"' : ""}>
        <th scope="row"><time datetime="${row.date}">${dayLabel(row.date)}</time>${transition ? '<span class="day-label">전환일</span>' : ""}</th>
        <td>${integer.format(row.participants)}</td>
        <td>${integer.format(row.first)}</td>
        ${platformCells(row.admob)}
        ${platformCells(row.max)}
      </tr>`;
  }).join("");
  document.querySelector("#visible-dates").textContent =
    `${dayLabel(rows[0].date)}–${dayLabel(rows.at(-1).date)} · ${rows.length}일`;
}

const colors = { brown: "#a65218", blue: "#175b78" };
const adSeries = (field) => [
  { label: "직접 AdMob", color: colors.brown, read: (row) => row.admob[field] },
  { label: "MAX", color: colors.blue, read: (row) => row.max?.[field] ?? null },
];
const metrics = {
  revenue: {
    title: "일별 전면 광고 추정 수익", note: "단위 원",
    format: won, series: adSeries("revenue"),
  },
  ecpm: {
    title: "일별 전면 광고 eCPM", note: "US$ / 노출 1,000회",
    format: ecpm, series: adSeries("ecpm"),
  },
  participants: {
    title: "일별 보상 광고 전체 참여자와 첫 참여자", note: "단위 명 · 일본 운영 DB, JST",
    format: people, series: [
      { label: "전체 참여자", color: colors.blue, read: (row) => row.participants },
      { label: "첫 참여자", color: colors.brown, read: (row) => row.first },
    ],
  },
  share: {
    title: "일별 전면 광고 매체별 노출 비율",
    note: "직접 AdMob과 MAX의 전면 광고 전체 노출을 각각 100%로 계산합니다.",
    format: percent, series: [
      { label: "AdMob Network", color: colors.brown, stack: "admob", read: (row) => share(row.admob) },
      { label: "직접 AdMob 기타", color: "#ead0b7", stack: "admob", read: (row) => share(row.admob, true) },
      { label: "MAX Google Bidding", color: colors.blue, stack: "max", read: (row) => share(row.max) },
      { label: "MAX 기타", color: "#b8d7e4", stack: "max", read: (row) => share(row.max, true) },
    ],
  },
};
const canvas = document.querySelector("#daily-chart");
let period = "all";
let metric = "ecpm";
let chart;

function renderChart(rows) {
  const { title, note, format, series } = metrics[metric];
  const transitionIndex = rows.findIndex((row) => row.date === firstMaxDate);
  document.querySelector("#chart-note").textContent = note;
  document.querySelector("#transition-note").hidden = transitionIndex < 0;
  document.querySelector("#ecpm-outlier").hidden = metric !== "ecpm";
  canvas.setAttribute("aria-label", title);
  if (!window.Chart) {
    document.querySelector("#chart-unavailable").hidden = false;
    canvas.parentElement.hidden = true;
    return;
  }
  const stacked = metric === "share";
  const shortPeriod = rows.length <= 4;
  chart?.destroy();
  chart = new Chart(canvas, {
    type: stacked ? "bar" : "line",
    data: {
      labels: rows.map((row) => row.date),
      datasets: series.map(({ label, color, stack, read }) => ({
        label,
        stack,
        data: rows.map(read),
        borderColor: color,
        backgroundColor: color,
        borderWidth: stacked ? 0 : 2.25,
        pointRadius: shortPeriod ? 4 : 2,
        pointHoverRadius: 5,
        spanGaps: false,
        skipNull: true,
        maxBarThickness: 36,
      })),
    },
    plugins: [{
      id: "transitionDate",
      beforeDatasetsDraw({ ctx, chartArea, scales }) {
        if (transitionIndex < 0) return;
        const x = scales.x.getPixelForValue(transitionIndex);
        ctx.save();
        ctx.strokeStyle = "#b98755";
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(x, chartArea.top);
        ctx.lineTo(x, chartArea.bottom);
        ctx.stroke();
        ctx.restore();
      },
    }],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          position: "top",
          align: "start",
          labels: { usePointStyle: true, pointStyle: "rectRounded", boxWidth: 8, padding: 14 },
        },
        tooltip: {
          callbacks: {
            title: ([item]) => item.label === firstMaxDate ? `${item.label} · 전환일` : item.label,
            label: (item) => `${item.dataset.label}  ${format(item.parsed.y)}`,
          },
        },
      },
      scales: {
        x: {
          stacked,
          grid: { display: false },
          ticks: {
            maxTicksLimit: 9,
            maxRotation: 0,
            callback: (index) => dayLabel(rows[index].date),
          },
        },
        y: {
          stacked,
          beginAtZero: true,
          max: stacked ? 100 : undefined,
          ticks: {
            maxTicksLimit: 6,
            precision: metric === "participants" ? 0 : undefined,
            callback: stacked ? (value) => `${value}%` : undefined,
          },
          grid: { color: "#eee7dc" },
        },
      },
    },
  });
}

for (const button of document.querySelectorAll("[data-period], [data-metric]")) {
  button.addEventListener("click", () => {
    const group = button.closest("[role=group]");
    for (const sibling of group.querySelectorAll("button")) {
      sibling.setAttribute("aria-pressed", String(sibling === button));
    }
    if (button.dataset.period) {
      period = button.dataset.period;
      renderTable(periods[period]);
    } else {
      metric = button.dataset.metric;
    }
    renderChart(periods[period]);
  });
}

renderTable(periods[period]);
renderChart(periods[period]);
