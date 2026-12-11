const quantity = new Intl.NumberFormat("ko-KR");
const percentage = new Intl.NumberFormat("ko-KR", { style: "percent", maximumFractionDigits: 2 });
const formatNames = { all: "전면+보상형", iv: "전면", rv: "보상형", banner: "배너" };
const platformNames = {
  max: "MAX", admob: "직접 AdMob", admobArchive: "직접 AdMob 상세", adpopcornArchive: "애드팝콘 위탁",
};
const platformBasis = {
  max: "매체별 노출 수를 MAX의 전체 실제 노출 수로 나눴습니다. 매체별 매출·eCPM 원천은 이 표에 연결되어 있지 않습니다.",
  admob: "직접 AdMob은 확인된 AdMob Network와 기타 매체의 노출 비율을 표시합니다. 10~11월 개별 네트워크는 직접 AdMob 상세에서 확인할 수 있습니다.",
  admobArchive: "기존 일반 광고 단위의 노출 국가 기준 상세 내역입니다. 앱 서비스 국가별 매출 귀속과는 별개입니다.",
  adpopcornArchive: "국가가 분리되지 않은 황금거위 Android·iOS 위탁 운영 계정의 매체 내역입니다. 한국 탭의 기존 앱 광고 원장 범위에 맞췄습니다.",
};

export function mergeNetworkArchive(rows, archive, month) {
  const byDate = new Map(rows.map(row => [row.date, row]));
  for (const [date, sources] of Object.entries(archive ?? {})) {
    if (date.startsWith(month + "-")) byDate.set(date, { date, ...byDate.get(date), ...sources });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function preferredNetworkPlatform(rows) {
  return Object.keys(platformNames).find(platform => rows.some(row =>
    Object.values(row[platform] ?? {}).some(entry => readMix(entry, platform) !== null))) ?? "max";
}
const countIsValid = value => Number.isSafeInteger(value) && value >= 0;
const shortDate = date => date.slice(5).replace("-", "/");

function readMix(entry, platform) {
  if (!countIsValid(entry?.impressions)) return null;
  if (entry.impressions === 0) return new Map();
  if (platform === "admob") {
    const primary = entry.primaryNetworkImpressions;
    if (!countIsValid(primary) || primary > entry.impressions) return null;
    return new Map([["AdMob Network", primary], ["기타 매체", entry.impressions - primary]]);
  }
  const networks = Object.entries(entry.networks ?? {});
  if (networks.some(([, count]) => !countIsValid(count)) ||
      networks.reduce((sum, [, count]) => sum + count, 0) !== entry.impressions) return null;
  return new Map(networks);
}

export function analyzeNetworkMix(rows, dates, platform, format) {
  const byDate = new Map(rows.map(row => [row.date, row[platform]]));
  const types = format === "all" ? ["iv", "rv"] : [format];
  const totals = new Map();
  const days = dates.map(date => {
    const entries = byDate.get(date);
    const parts = types.map(type => readMix(entries?.[type], platform));
    if (parts.includes(null)) return { date, mix: null, impressions: null };
    const mix = new Map();
    for (const part of parts) for (const [name, count] of part) mix.set(name, (mix.get(name) ?? 0) + count);
    for (const [name, count] of mix) {
      if (!count) continue;
      const [seen, daysShown] = totals.get(name) ?? [0, 0];
      totals.set(name, [seen + count, daysShown + 1]);
    }
    return { date, mix, impressions: [...mix.values()].reduce((sum, count) => sum + count, 0) };
  });
  const observed = days.filter(row => row.mix !== null);
  const ranking = [...totals].map(([name, [impressions, daysShown]]) => [name, impressions, daysShown])
    .sort(([a, aCount], [b, bCount]) => bCount - aCount || a.localeCompare(b));
  return {
    days, ranking, coverage: observed.length,
    impressions: observed.reduce((sum, row) => sum + row.impressions, 0),
  };
}

function monthDates(month, today) {
  const [year, number] = month.split("-").map(Number);
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => month + "-" + String(i + 1).padStart(2, "0"))
    .filter(date => date < today);
}

function row(values, headings = false) {
  const tr = document.createElement("tr");
  values.forEach((value, i) => {
    const cell = document.createElement(headings || i === 0 ? "th" : "td");
    if (headings || i === 0) cell.scope = headings ? "col" : "row";
    cell.textContent = value;
    tr.append(cell);
  });
  return tr;
}

function share(count, total) {
  return total > 0 ? percentage.format(count / total) : "—";
}

export function bindMonthlyNetworkMix(container) {
  const platform = container.querySelector("#monthly-network-platform");
  const format = container.querySelector("#monthly-network-format");
  const period = container.querySelector("#monthly-network-period");
  const network = container.querySelector("#monthly-network-name");
  const date = container.querySelector("#monthly-network-date");
  const coverage = container.querySelector("#monthly-network-coverage");
  const basis = container.querySelector("#monthly-network-basis");
  const ranking = container.querySelector("#monthly-network-ranking");
  const dailyHead = container.querySelector("#monthly-network-day-head");
  const daily = container.querySelector("#monthly-network-day-body");
  const link = container.querySelector("#monthly-network-operations-link");
  let activeRows = [];
  let selection;
  let controlsScope;

  function render() {
    if (!selection) return;
    const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date());
    const allDates = monthDates(selection.month, today);
    const visibleDates = period.value === "recent" ? allDates.slice(-7) : allDates;
    const data = analyzeNetworkMix(activeRows, visibleDates, platform.value, format.value);
    const previousNetwork = network.value;
    const previousDate = date.value;
    network.replaceChildren(new Option("모든 매체", ""), ...data.ranking.map(([name]) => new Option(name, name)));
    date.replaceChildren(new Option("모든 날짜", ""), ...visibleDates.map(day => new Option(shortDate(day), day)));
    if (data.ranking.some(([name]) => name === previousNetwork)) network.value = previousNetwork;
    if (visibleDates.includes(previousDate)) date.value = previousDate;
    const platformLabel = platformNames[platform.value];
    const formatLabel = formatNames[format.value];
    coverage.textContent = visibleDates.length
      ? `${platformLabel} · ${formatLabel} · ${shortDate(visibleDates[0])}~${shortDate(visibleDates.at(-1))} · 집계 ${data.coverage}/${visibleDates.length}일 · ${data.coverage ? quantity.format(data.impressions) + "회" : "노출 미집계"}`
      : "이 달에 마감된 날짜가 없습니다.";
    basis.textContent = platformBasis[platform.value];
    const primary = platform.value === "max" ? "Google Bidding"
      : platform.value.startsWith("admob") ? "AdMob Network" : "Adpopcorn SSP";
    const primaryCount = data.ranking.find(([name]) => name === primary)?.[1] ?? 0;
    if (data.impressions) {
      basis.textContent += ` ${primary} ${share(primaryCount, data.impressions)} · 그 외 ${share(data.impressions - primaryCount, data.impressions)}.`;
    }

    ranking.replaceChildren(...data.ranking.map(([name, count, observedDays]) =>
      row([name, quantity.format(count) + "회", share(count, data.impressions), quantity.format(observedDays) + "일"])));
    if (!data.ranking.length) ranking.append(row([data.coverage ? "노출 매체 없음" : "집계 데이터 없음", "—", "—", "—"]));
    const names = network.value ? [network.value] : data.ranking.map(([name]) => name);
    dailyHead.replaceChildren(row(["날짜", "전체 노출", ...names], true));
    daily.replaceChildren(...[...data.days].reverse().filter(day => !date.value || date.value === day.date).map(day => row([
      shortDate(day.date),
      day.mix ? quantity.format(day.impressions) + "회" : "미집계",
      ...names.map(name => day.mix ? `${share(day.mix.get(name) ?? 0, day.impressions)} · ${quantity.format(day.mix.get(name) ?? 0)}회` : "미집계"),
    ])));
    link.href = "./japan-ad-operations/?" + new URLSearchParams({
      country: selection.country, view: "networks", format: format.value,
    });
  }

  for (const control of [platform, format, period, network, date]) control.addEventListener("change", render);
  return (rows, nextSelection) => {
    activeRows = rows;
    selection = nextSelection;
    const scope = nextSelection.country + "-" + nextSelection.month;
    if (controlsScope !== scope) {
      controlsScope = scope;
      platform.value = preferredNetworkPlatform(activeRows);
      date.value = "";
    }
    render();
  };
}
