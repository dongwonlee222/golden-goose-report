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
if (query.get("range") === "month") range.value = "month";
let format = "iv";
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

function describeDailyPerformance(totals, primaryLabel) {
  if (!totals) return "미집계";
  if (totals.impressions === 0) return "노출 0회 · eCPM 산출 불가";
  const ecpm = totals.ecpm == null ? "eCPM 미집계" : `eCPM ${usd(totals.ecpm)}`;
  const mix = networkShares(totals);
  const api = totals.apiRequests ? ` · MAX API 요청 대비 ${fixed.format(totals.impressions / totals.apiRequests * 100)}%` : "";
  return mix.length
    ? `${ecpm}${api} · ${primaryLabel} ${mix[0].percent} (${integer.format(mix[0].count)}회) · 기타 매체 ${mix[1].percent} (${integer.format(mix[1].count)}회)`
    : `${ecpm} · 매체 비율 미집계`;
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
    for (const [cell, totals, label] of [[admob, row.admob, "AdMob Network"], [max, row.max, "Google Bidding"]]) {
      if (!totals || totals.impressions === 0) cell.replaceChildren();
      const summary = document.createElement("p");
      summary.className = "daily-mix-total";
      summary.textContent = describeDailyPerformance(totals, label);
      cell.prepend(summary);
    }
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

function monthRows(rows, selectedMonth) {
  return rows.filter(({ date }) => date.slice(0, 7) === selectedMonth);
}

function summarizeSupplement(rows, key) {
  const observed = rows.filter((row) => row.partialInterstitial && row[key]);
  if (!observed.length) return null;
  let impressions = 0;
  let requests = 0;
  let revenue = 0;
  for (const row of observed) {
    const v = row[key];
    impressions += v.impressions;
    requests += (key === "max" ? v.apiRequests : v.requests) ?? 0;
    revenue += Number(v.revenueUsd ?? NaN);
  }
  if (!Number.isFinite(revenue)) return null;
  const directWeighted = observed.reduce((sum, row) => sum + (Number.isFinite(row[key].ecpm) ? row[key].ecpm * row[key].impressions : 0), 0);
  const directHasRate = observed.every((row) => !row[key].impressions || Number.isFinite(row[key].ecpm));
  const ecpm = !impressions ? null : key === "admob" ? (directHasRate ? directWeighted / impressions : null) : 1000 * revenue / impressions;
  return { observed, impressions, requests, revenue, ecpm };
}

function renderOverview(rows) {
  document.querySelector("#dates").textContent = `선택 기간 ${dateRange(rows)} · ${rows.length}일`;
  const monthly = range.value === "month";
  document.querySelector("#overview-title").textContent = monthly ? "이달 누적 · 집계된 날짜 기준" : "기간 요약";
  const tally = document.querySelector("#monthly-participation");
  tally.hidden = !monthly;
  if (monthly) {
    const observed = rows.filter((row) => Number.isSafeInteger(row.participation?.participants) && Number.isSafeInteger(row.participation?.first));
    tally.textContent = observed.length
      ? `보상 광고 참여 · ${dateRange(observed)} (${observed.length}일) · 일별 참여자 합계 ${people(observed.reduce((n, row) => n + row.participation.participants, 0))} (중복 포함) · 첫 참여자 합계 ${people(observed.reduce((n, row) => n + row.participation.first, 0))}`
      : "이달 참여자 미집계";
  }
  document.querySelector("#platforms").innerHTML = platforms.map(({ key, label, primaryNetwork }) => {
    const observed = rows.filter((row) => row[key] && !row.partialInterstitial);
    const totals = combine(observed.map((row) => row[key]));
    const coverage = observed.length ? `실제 집계 ${dateRange(observed)} · ${observed.length}일` : "이 기간의 집계 없음";
    const split = networkShares(totals).map((item) => item.percent).join(" / ") || "—";
    const latest = [...rows].reverse().find((row) => row.partialInterstitial && row[key]);
    const supplement = monthly ? summarizeSupplement(rows, key) : null;
    const daily = supplement
      ? `<p class="operation-days">추가 확인분 ${dateRange(supplement.observed)} · ${supplement.observed.length}일 · 추정 수익 ${usd(supplement.revenue)} · eCPM ${formatValue(supplement.ecpm, usd)} · 노출 ${integer.format(supplement.impressions)}회</p>`
      : latest
      ? `<p class="operation-days">${dayLabel(latest.date)} 부분 갱신: ${describeDailyPerformance(latest[key], primaryNetwork)}</p>`
      : "";
    return `<div class="operation-platform">
      <h3>${label}</h3><span class="operation-days">${coverage}</span>${daily}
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
      const metricCells = metrics.map((item) => {
        if (totals?.apiRequests && ["requests", "delivery"].includes(item.key)) {
          const value = item.key === "requests" ? totals.apiRequests : totals.impressions / totals.apiRequests * 100;
          return `<td>${formatValue(value, item.format)}<span class="network-count">MAX API 기준</span></td>`;
        }
        const amount = item.key === "revenueKrw" && totals?.revenueUsd != null
          ? `${usd(totals.revenueUsd)}<span class="network-count">원화 환산 미확인</span>`
          : formatValue(totals?.[item.key], item.format);
        return `<td>${amount}</td>`;
      }).join("");
      const shareCells = shares.length
        ? shares.map(({ count, percent }) => `<td>${percent}<span class="network-count">${integer.format(count)}회</span></td>`).join("")
        : "<td>—</td><td>—</td>";
      return metricCells + shareCells;
    }).join("");
    return `<tr>
      <th scope="row"><time datetime="${row.date}">${dayLabel(row.date)}</time>${row.partialInterstitial ? '<span class="network-count">부분 갱신</span>' : ""}</th>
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
    delivery: "실제 노출 ÷ 앱 광고 요청. 최신 MAX API 기준 노출률은 분모가 달라 아래 표에만 표시합니다.",
    participation: `보상 광고 전체 참여자와 첫 참여자 · ${countryLabels[country].name} 운영 DB, ${countryLabels[country].timezone}`,
  };
  const chartNote = document.querySelector("#chart-note");
  const hasUsdRevenue = metric.key === "revenueKrw" && rows.some((row) => row.max?.revenueUsd != null || row.admob?.revenueUsd != null);
  chartNote.textContent = hasUsdRevenue
    ? "기존 수익은 원화(왼쪽 축), 부분 갱신된 수익은 US$(오른쪽 축)로 표시합니다. 합산하지 않습니다."
    : notes[metric.key] ?? label;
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
  if (hasUsdRevenue) series.push({
    label: "MAX 추정 수익 (US$)", color: "#59804c", read: (row) => row.max?.revenueUsd, scale: "yUsd",
  });
  if (hasUsdRevenue) series.push({
    label: "직접 AdMob 추정 수익 (US$)", color: "#23738d", read: (row) => row.admob?.revenueUsd, scale: "yUsd",
  });
  chart?.destroy();
  chart = new Chart(canvas, {
    type: "line",
    data: {
      labels: rows.map((row) => dayLabel(row.date)),
      datasets: series.map(({ label: name, color, read, scale }) => ({
        yAxisID: scale ?? "y",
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
        tooltip: { callbacks: { label: (item) => `${item.dataset.label}  ${item.dataset.yAxisID === "yUsd" ? usd(item.parsed.y) : metric.format(item.parsed.y)}` } },
      },
      scales: {
        x: { ticks: { maxRotation: 0, maxTicksLimit: 10 }, grid: { display: false } },
        y: { beginAtZero: true, ticks: { maxTicksLimit: 6 }, grid: { color: "#eee7dc" } },
        ...(hasUsdRevenue ? { yUsd: { position: "right", beginAtZero: true, title: { display: true, text: "US$" }, grid: { drawOnChartArea: false } } } : {}),
      },
    },
  });
}

const latestLabels = {
  max: "MAX (UTC · 전면·보상형·배너)",
  adjoe: "애드조 (Playtime · 원천 날짜)",
  cpx: "CPX (CET · 운영 앱 기준)",
  admobNetwork: "AdMob Network (콘솔 계정 시간 · 별도 확인값)",
};
let latestSources;

function renderLatestSources() {
  const block = document.querySelector("#latest-sources");
  const message = document.querySelector("#latest-sources-status");
  const amounts = document.querySelector("#latest-sources-values");
  const interstitial = document.querySelector("#latest-interstitial-values");
  interstitial.replaceChildren();
  const rawRows = document.querySelector("#latest-sources-detail");
  const unsplit = document.querySelector("#latest-unsplit");
  rawRows.replaceChildren();
  unsplit.textContent = "";
  block.hidden = false;
  if (!latestSources?.countries?.[country]) {
    message.textContent = "최신 원천 확인분을 불러오지 못했습니다. 아래 운영 실적은 기존 집계 기준으로 표시합니다.";
    amounts.replaceChildren();
    return;
  }
  message.textContent = `${countryLabels[country].name} · ${fullDate(latestSources.date)} 원천별 확인분 · ${latestSources.run_id} (광고 형식·기간 필터 미적용) · 직접 AdMob과 MAX는 합산하지 않음`;
  const names = { INTER: "전면", REWARD: "보상형", BANNER: "배너", ALL: "운영 앱", android: "Android", ios: "iOS" };
  const zone = { UTC: "UTC", CET: "CET", "API timezone not independently verified": "API 시간대 미확인", "Console timezone unverified": "콘솔 시간대 미확인", "AdMob account timezone unverified": "계정 시간대 미확인" };
  const entries = latestSources.rows.filter((row) => row.region === country);
  rawRows.replaceChildren(...entries.map((row) => {
    const tr = document.createElement("tr");
    const cells = [
      row.source,
      `${names[row.placement] ?? row.placement}${row.source === "CPX" ? " · 운영 앱 지역" : row.source === "AdMob" ? " · 콘솔 국가 합계, 직접 전용 미확인" : ""}`,
      zone[row.timezone] ?? row.timezone,
      row.quantity == null ? "미확인" : `${integer.format(row.quantity)} ${row.quantity_type === "FirstImpression" ? "첫 노출" : "회"}`,
      row.revenue_usd == null ? "미확인" : usd(Number(row.revenue_usd)),
      row.ecpm_usd == null ? "미확인" : usd(Number(row.ecpm_usd)),
    ];
    for (const value of cells) {
      const td = document.createElement("td");
      td.textContent = value;
      tr.append(td);
    }
    return tr;
  }));
  const tnk = latestSources.rows.filter((row) => row.source === "TNK" && row.region == null);
  unsplit.textContent = tnk.length ? `TNK (국가 미분리 · 콘솔 시간대 미확인): ${tnk.map((row) => `${names[row.placement] ?? row.placement} ${won(row.revenue_krw)}`).join(" · ")} · 합계 ${won(tnk.reduce((sum, row) => sum + row.revenue_krw, 0))}. 한국·일본 어디에도 배분하지 않았습니다.` : "";
  const directRows = latestSources.directAdmobDaily?.[country];
  if (directRows) {
    for (const format of ["iv", "rv"]) {
      const r = directRows[format];
      const tr = document.createElement("tr");
      const cells = ["직접 AdMob (CSV)", format === "iv" ? "전면" : "보상형", "콘솔 시간대 미확인",
        r ? `${integer.format(r.impressions)}회 · 요청 ${integer.format(r.requests)}건` : "확인된 보고서 행 없음",
        r ? usd(r.revenueUsd) : "미집계", r?.ecpm == null ? "—" : usd(r.ecpm)];
      for (const value of cells) {
        const td = document.createElement("td");
        td.textContent = value;
        tr.append(td);
      }
      rawRows.append(tr);
    }
  }
  const days = latestSources.maxInterstitial?.[country];
  if (days) {
    interstitial.replaceChildren(...Object.entries(days).sort(([a], [b]) => b.localeCompare(a)).map(([date, day]) => {
      const item = document.createElement("li");
      item.textContent = `${fullDate(date)} · eCPM ${day.ecpmUsd == null ? "—" : usd(Number(day.ecpmUsd))} · 추정 수익 ${usd(Number(day.revenueUsd))} · 노출 ${integer.format(day.impressions)}회`;
      return item;
    }));
  }
  amounts.replaceChildren(...Object.entries(latestLabels).map(([key, label]) => {
    const item = document.createElement("li");
    const rawValue = latestSources.countries[country][key];
    item.textContent = `${label}: ${typeof rawValue === "string" && /^[0-9]+\.[0-9]{2}$/.test(rawValue) ? usd(Number(rawValue)) : "미확인"}`;
    return item;
  }));
}

const latestSourcesReady = fetch("./latest-sources.json", { cache: "no-cache" })
  .then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  })
  .then((data) => { latestSources = data; })
  .catch(() => {});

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
    const { days: completeDays, completeThrough } = countries[country];
    const latestDate = latestSources?.date;
    const supplement = Object.entries(latestSources?.history ?? {})
      .filter(([day, snapshot]) => /^\d{4}-\d{2}-\d{2}$/.test(day)
        && day > completeThrough && !completeDays.some((row) => row.date === day)
        && snapshot.maxDaily?.[country]?.[format])
      .map(([day, snapshot]) => ({
        date: day, partialInterstitial: true,
        participation: snapshot.participationDaily?.[country] ?? { participants: null, first: null },
        reported: snapshot.maxDaily[country][format],
        direct: snapshot.directAdmobDaily?.[country]?.[format] ?? null,
      }));
    const days = [...completeDays, ...supplement].sort((a, b) => a.date.localeCompare(b.date));
    const { name, timezone } = countryLabels[country];
    renderLatestSources();
    const maxStart = days.find((row) => row.max)?.date;
    range.querySelector('option[value="max"]').disabled = !maxStart;
    if (range.value === "max" && !maxStart) range.value = "7";
    const expected = new Date(Date.now() + 9 * 3600000 - 86400000).toISOString().slice(0, 10);
    const latest = supplement.at(-1);
    document.querySelector("#freshness").textContent = `${name} · 전체 집계 ${completeThrough}까지${latest ? ` · ${latest.date} 부분 갱신 (MAX·참여자, 직접 AdMob 별도)` : ""}${(latest?.date ?? completeThrough) < expected ? ` · ${expected} 미갱신` : ""}`;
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
        : selected === "month" ? monthRows(days, expected.slice(0, 7))
          : days.slice(-Number(selected));
    visible = filtered.map((day) => {
      const { direct, reported } = day;
      return ({
      ...day,
      admob: day.partialInterstitial ? (direct ? {...direct, delivery: direct.requests ? direct.impressions / direct.requests * 100 : null} : null) : selectFormat(day, "admob"),
      max: day.partialInterstitial ? {
        impressions: reported.impressions, revenueUsd: Number(reported.revenueUsd), ecpm: reported.ecpmUsd == null ? null : Number(reported.ecpmUsd),
        apiRequests: Number.isSafeInteger(reported.apiRequests) && reported.apiRequests >= reported.impressions ? reported.apiRequests : null,
        primaryNetworkImpressions: reported.networks ? (reported.networks["Google Bidding"] ?? 0) : null,
      } : selectFormat(day, "max"),
      networkDetails: day.partialInterstitial ? (reported.networks ? [reported.networks] : null) : dailyNetworkDetails(day),
      });
    });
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
  range.addEventListener("change", () => {
    const url = new URL(window.location.href);
    if (range.value === "month") url.searchParams.set("range", "month");
    else url.searchParams.delete("range");
    window.history.replaceState(null, "", url);
    render();
  });
  document.querySelector("#dashboard").hidden = false;
  showView();
  status.hidden = true;
}

fetch("./data.json", { cache: "no-cache" })
  .then((response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  })
  .then(async (data) => { await latestSourcesReady; wireDashboard(data); })
  .catch((error) => {
    document.querySelector("#dashboard").hidden = true;
    status.hidden = false;
    status.textContent = "일별 실적을 불러오지 못했습니다. 잠시 후 페이지를 새로고침하세요.";
    console.error(error);
  });
