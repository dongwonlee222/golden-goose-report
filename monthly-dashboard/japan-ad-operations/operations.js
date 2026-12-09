const integer = new Intl.NumberFormat("ko-KR");
const fixed = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const won = (value) => `${integer.format(Math.round(value))}원`;
const usd = (value) => `US$${fixed.format(value)}`;
const people = (value) => `${integer.format(value)}명`;
const dayLabel = (date) => date.slice(5).replace("-", "/");
const fullDate = (date) => date.replaceAll("-", ".");
const formatValue = (value, format) => value == null ? "—" : format(value);
const platforms = [
  { key: "admob", label: "직접 AdMob", primaryNetwork: "AdMob Network", color: "#a65218" },
  { key: "max", label: "MAX", primaryNetwork: "Google Bidding", color: "#175b78" },
];
const metrics = [
  { key: "revenueKrw", label: "추정 수익", format: won },
  { key: "ecpm", label: "eCPM", format: usd },
  { key: "requests", label: "요청", format: (value) => integer.format(value) },
  { key: "impressions", label: "노출", format: (value) => integer.format(value) },
  { key: "delivery", label: "요청 대비 노출률", format: (value) => `${fixed.format(value)}%` },
];
const participation = { key: "participation", label: "참여자", format: people };
const countryLabels = { JP: { name: "일본", timezone: "JST" }, KR: { name: "한국", timezone: "KST" } };

const canvas = document.querySelector("#daily-chart");
const table = document.querySelector("#performance-table tbody");
const range = document.querySelector("#range");
const formatButtons = [...document.querySelectorAll("[data-format]")];
const countryButtons = [...document.querySelectorAll("[data-operation-country]")];
const metricControls = document.querySelector("#metric-controls");
const status = document.querySelector("#status");
const viewTabs = [...document.querySelectorAll("[data-view]")];
const query = new URLSearchParams(window.location.search);
let format = "all";
let country = query.get("country") === "KR" ? "KR" : "JP";
let view = query.get("view") === "networks" ? "networks" : "performance";
let metric = metrics.find((item) => item.key === "ecpm");
let chart;

function combine(entries) {
  if (!entries.length || entries.some((entry) => !entry)) return null;
  const totals = { requests: 0, impressions: 0, revenueKrw: 0, weightedEcpm: 0 };
  for (const entry of entries) {
    totals.requests += entry.requests;
    totals.impressions += entry.impressions;
    totals.revenueKrw += entry.revenueKrw;
    totals.weightedEcpm += (entry.ecpm ?? 0) * entry.impressions;
  }
  return {
    ...totals,
    ecpm: totals.impressions ? totals.weightedEcpm / totals.impressions : null,
    delivery: totals.requests ? totals.impressions / totals.requests * 100 : null,
    primaryNetworkImpressions: entries.every((entry) => entry.primaryNetworkImpressions != null || entry.impressions === 0)
      ? entries.reduce((sum, entry) => sum + (entry.primaryNetworkImpressions ?? 0), 0)
      : null,
  };
}

function selectFormat(day, key) {
  const formats = day[key];
  return combine(format === "all" ? [formats?.iv, formats?.rv] : [formats?.[format]]);
}

function rankedNetworks(entries) {
  const totals = new Map();
  for (const networks of entries) {
    for (const [name, impressions] of Object.entries(networks)) {
      totals.set(name, (totals.get(name) ?? 0) + impressions);
    }
  }
  return [...totals].sort(([aName, a], [bName, b]) => b - a || aName.localeCompare(bName));
}

function dailyNetworkDetails(day) {
  const formats = day.max;
  const selected = format === "all" ? [formats?.iv, formats?.rv] : [formats?.[format]];
  if (selected.some((entry) => !entry || (entry.impressions && !entry.networks))) return null;
  return selected.map((entry) => entry.networks ?? {});
}

function dateRange(rows) {
  if (!rows.length) return "집계 없음";
  const first = fullDate(rows[0].date);
  const last = fullDate(rows.at(-1).date);
  return first === last ? first : `${first} ~ ${last}`;
}

function networkShares(totals) {
  if (!totals?.impressions || totals.primaryNetworkImpressions == null) return [];
  const primary = totals.primaryNetworkImpressions;
  return [primary, totals.impressions - primary].map((count) => ({
    count,
    percent: `${fixed.format(count / totals.impressions * 100)}%`,
  }));
}

const networkColors = {
  "Meta Bidding": "#206e89",
  "Pangle Bidding": "#c3772a",
  "Moloco Bidding": "#59804c",
  "Unity Bidding": "#8664a9",
  "AppLovin Bidding": "#a34f60",
  "AppLovin Exchange": "#684637",
  "DT Exchange Bidding": "#638b8e",
  "Google Bidding": "#3671cc",
  "InMobi Bidding": "#89712c",
  "IronSource Bidding": "#738194",
  "AdMob Network": "#a65218",
  "기타 매체": "#d2b695",
};

function appendDailyMix(cell, ranks, impressions) {
  if (!ranks.length || !impressions) {
    cell.textContent = impressions === 0 ? "— (노출 0회)" : "—";
    return;
  }
  const total = document.createElement("p");
  total.className = "daily-mix-total";
  total.textContent = `전체 ${integer.format(impressions)}회`;
  const bar = document.createElement("div");
  bar.className = "daily-mix-bar";
  bar.setAttribute("aria-hidden", "true");
  const list = document.createElement("ul");
  list.className = "daily-mix-list";
  for (const [name, count] of ranks) {
    const share = count / impressions * 100;
    const color = networkColors[name] ?? "#857c72";
    const segment = document.createElement("span");
    segment.style.width = `${share}%`;
    segment.style.backgroundColor = color;
    bar.append(segment);

    const item = document.createElement("li");
    const label = document.createElement("span");
    label.className = "daily-mix-label";
    const dot = document.createElement("span");
    dot.className = "daily-mix-dot";
    dot.style.backgroundColor = color;
    dot.setAttribute("aria-hidden", "true");
    label.append(dot, name);
    const amount = document.createElement("span");
    amount.className = "daily-mix-amount";
    amount.textContent = `${fixed.format(share)}%`;
    amount.title = `${integer.format(count)}회`;
    item.append(label, amount);
    list.append(item);
  }
  cell.append(total, bar, list);
}

function renderDailyNetworks(rows) {
  document.querySelector("#daily-network-dates").textContent =
    `선택 기간 ${dateRange(rows)} · ${rows.length}일`;
  const body = document.querySelector("#daily-network-rows");
  body.replaceChildren(...[...rows].reverse().map((row) => {
    const tr = document.createElement("tr");
    const day = document.createElement("th");
    day.scope = "row";
    day.textContent = fullDate(row.date);
    const admob = document.createElement("td");
    const max = document.createElement("td");
    const admobRanks = networkShares(row.admob).map(({ count }, index) =>
      [index === 0 ? "AdMob Network" : "기타 매체", count]);
    appendDailyMix(admob, admobRanks, row.admob?.impressions);
    appendDailyMix(max, rankedNetworks(row.networkDetails ?? []), row.max?.impressions);
    tr.append(day, admob, max);
    return tr;
  }));
}

function renderNetworks(rows) {
  const observed = rows.filter((row) => row.networkDetails !== null);
  const ranks = rankedNetworks(observed.flatMap((row) => row.networkDetails));
  const impressions = ranks.reduce((total, [, count]) => total + count, 0);
  document.querySelector("#network-coverage").textContent = observed.length
    ? `매체 집계 ${dateRange(observed)} · ${observed.length}일 · ${integer.format(impressions)}회`
    : "매체 집계 없음";
  const container = document.querySelector("#network-list");
  if (!impressions) {
    container.textContent = observed.length ? "이 기간에는 MAX 노출이 없습니다." : "이 기간의 매체별 실적은 아직 집계되지 않았습니다.";
    return;
  }
  const list = document.createElement("ol");
  list.className = "network-list";
  for (const [name, count] of ranks) {
    const item = document.createElement("li");
    const label = document.createElement("span");
    const amount = document.createElement("span");
    label.textContent = name;
    amount.textContent = `${integer.format(count)}회 · ${fixed.format(count / impressions * 100)}%`;
    item.append(label, amount);
    list.append(item);
  }
  container.replaceChildren(list);
}

function renderOverview(rows) {
  document.querySelector("#dates").textContent = `선택 기간 ${dateRange(rows)} · ${rows.length}일`;
  document.querySelector("#platforms").innerHTML = platforms.map(({ key, label, primaryNetwork }) => {
    const observed = rows.filter((row) => row[key]);
    const totals = combine(observed.map((row) => row[key]));
    const coverage = observed.length ? `실제 집계 ${dateRange(observed)} · ${observed.length}일` : "이 기간의 집계 없음";
    const split = networkShares(totals).map((item) => item.percent).join(" / ") || "—";
    return `<div class="operation-platform">
      <h3>${label}</h3><span class="operation-days">${coverage}</span>
      <dl>${metrics.map((item) => `
        <div><dt>${item.label}</dt><dd>${formatValue(totals?.[item.key], item.format)}</dd></div>
      `).join("")}<div class="operation-share"><dt>${primaryNetwork} / 기타 매체</dt><dd>${split}</dd></div></dl>
    </div>`;
  }).join("");
}

function renderTable(rows) {
  table.innerHTML = [...rows].reverse().map((row) => {
    const values = platforms.map(({ key }) => {
      const totals = row[key];
      const shares = networkShares(totals);
      const metricCells = metrics.map((item) => `<td>${formatValue(totals?.[item.key], item.format)}</td>`).join("");
      const shareCells = shares.length
        ? shares.map(({ count, percent }) => `<td>${percent}<span class="network-count">${integer.format(count)}회</span></td>`).join("")
        : "<td>—</td><td>—</td>";
      return metricCells + shareCells;
    }).join("");
    return `<tr>
      <th scope="row"><time datetime="${row.date}">${dayLabel(row.date)}</time></th>
      <td>${formatValue(row.participation.participants, integer.format)}</td>
      <td>${formatValue(row.participation.first, integer.format)}</td>
      ${values}
      <td data-top-network></td>
    </tr>`;
  }).join("");
  table.querySelectorAll("[data-top-network]").forEach((cell, index) => {
    const row = rows[rows.length - 1 - index];
    const top = row.networkDetails && rankedNetworks(row.networkDetails)[0];
    cell.textContent = top ? `${top[0]} · ${integer.format(top[1])}회` : "—";
  });
}

function renderChart(rows) {
  const showParticipants = metric === participation;
  const label = showParticipants ? "일별 보상 광고 전체 참여자와 첫 참여자" : `일별 ${metric.label}`;
  const notes = {
    ecpm: "US$ / 실제 노출 1,000회",
    delivery: "실제 노출 ÷ 앱 광고 요청",
    participation: `보상 광고 전체 참여자와 첫 참여자 · ${countryLabels[country].name} 운영 DB, ${countryLabels[country].timezone}`,
  };
  const chartNote = document.querySelector("#chart-note");
  chartNote.textContent = notes[metric.key] ?? label;
  canvas.setAttribute("aria-label", label);
  if (!window.Chart) {
    chartNote.textContent = "차트를 불러올 수 없습니다. 일별 운영 실적 표에서 값을 확인하세요.";
    document.querySelector("#chart-wrap").hidden = true;
    return;
  }

  const series = showParticipants
    ? [
      { label: "전체 참여자", color: platforms[1].color, read: (row) => row.participation.participants },
      { label: "첫 참여자", color: platforms[0].color, read: (row) => row.participation.first },
    ]
    : platforms.map(({ key, label: name, color }) => ({
      label: name, color, read: (row) => row[key]?.[metric.key],
    }));
  chart?.destroy();
  chart = new Chart(canvas, {
    type: "line",
    data: {
      labels: rows.map((row) => dayLabel(row.date)),
      datasets: series.map(({ label: name, color, read }) => ({
        label: name,
        borderColor: color,
        backgroundColor: color,
        data: rows.map((row) => read(row) ?? null),
        pointRadius: rows.length <= 7 ? 4 : 2,
        borderWidth: 2,
      })),
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { position: "top", align: "start" },
        tooltip: { callbacks: { label: (item) => `${item.dataset.label}  ${metric.format(item.parsed.y)}` } },
      },
      scales: {
        x: { ticks: { maxRotation: 0, maxTicksLimit: 10 }, grid: { display: false } },
        y: { beginAtZero: true, ticks: { maxTicksLimit: 6 }, grid: { color: "#eee7dc" } },
      },
    },
  });
}

function wireDashboard({ countries }) {
  document.querySelector("#table-head").innerHTML = ["전체 참여자", "첫 참여자",
    ...platforms.flatMap(({ primaryNetwork }) => [...metrics.map((item) => item.label), primaryNetwork, "기타 매체"]),
    "최다 노출 매체"]
    .map((label) => `<th scope="col">${label}</th>`).join("");
  let visible = [];
  const metricButtons = [...metrics, participation].map((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = item.label;
    button.setAttribute("aria-pressed", String(item === metric));
    button.addEventListener("click", () => {
      metric = item;
      for (const sibling of metricButtons) sibling.setAttribute("aria-pressed", String(sibling === button));
      renderChart(visible);
    });
    return button;
  });
  metricControls.replaceChildren(...metricButtons);

  function render() {
    const { days, completeThrough } = countries[country];
    const { name, timezone } = countryLabels[country];
    const maxStart = days.find((row) => row.max)?.date;
    range.querySelector('option[value="max"]').disabled = !maxStart;
    if (range.value === "max" && !maxStart) range.value = "7";
    document.querySelector("#freshness").textContent = `${name} · Android 및 iOS · ${completeThrough}까지`;
    const monthlyLink = document.querySelector("#monthly-link");
    monthlyLink.href = `../?country=${country}`;
    monthlyLink.textContent = `${name} 월간 운영`;
    document.querySelector("#participation-heading").textContent = `보상 광고 참여 (${timezone})`;
    for (const button of countryButtons) {
      button.setAttribute("aria-pressed", String(button.dataset.operationCountry === country));
    }
    const selected = range.value;
    const filtered = selected === "all" ? days
      : selected === "max" ? days.filter((row) => row.date >= maxStart)
        : days.slice(-Number(selected));
    visible = filtered.map((day) => ({
      ...day,
      admob: selectFormat(day, "admob"),
      max: selectFormat(day, "max"),
      networkDetails: dailyNetworkDetails(day),
    }));
    if (view === "networks") {
      renderNetworks(visible);
      renderDailyNetworks(visible);
    } else {
      renderOverview(visible);
      renderTable(visible);
      renderChart(visible);
    }
  }

  function showView() {
    for (const tab of viewTabs) {
      const selected = tab.dataset.view === view;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")).hidden = !selected;
    }
    render();
  }

  for (const [index, tab] of viewTabs.entries()) {
    tab.addEventListener("click", () => {
      view = tab.dataset.view;
      const url = new URL(window.location.href);
      if (view === "networks") url.searchParams.set("view", view);
      else url.searchParams.delete("view");
      window.history.replaceState(null, "", url);
      showView();
    });
    tab.addEventListener("keydown", (event) => {
      const nextIndex = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: viewTabs.length - 1 }[event.key];
      if (nextIndex == null) return;
      event.preventDefault();
      const target = viewTabs[(nextIndex + viewTabs.length) % viewTabs.length];
      target.focus();
      target.click();
    });
  }

  for (const button of countryButtons) {
    button.addEventListener("click", () => {
      country = button.dataset.operationCountry;
      const url = new URL(window.location.href);
      url.searchParams.set("country", country);
      window.history.replaceState(null, "", url);
      render();
    });
  }
  for (const button of formatButtons) {
    button.addEventListener("click", () => {
      format = button.dataset.format;
      for (const sibling of formatButtons) sibling.setAttribute("aria-pressed", String(sibling === button));
      render();
    });
  }
  range.addEventListener("change", render);
  document.querySelector("#dashboard").hidden = false;
  showView();
  status.hidden = true;
}

fetch("./data.json", { cache: "no-cache" })
  .then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  })
  .then(wireDashboard)
  .catch((error) => {
    document.querySelector("#dashboard").hidden = true;
    status.hidden = false;
    status.textContent = "일별 실적을 불러오지 못했습니다. 잠시 후 페이지를 새로고침하세요.";
    console.error(error);
  });
