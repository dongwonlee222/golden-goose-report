const PERIODS = [
  ["d1_7", "1–7일"],
  ["d8_14", "8–14일"],
  ["d15_30", "15–30일"],
  ["d31_60", "31–60일"],
];

const EVENT_ORDER = [
  "all_participation",
  "reward_ad",
  "reward_ad_egg",
  "reward_ad_check_in",
  "reward_ad_vault_game",
  "reward_ad_card_game",
  "reward_ad_bonus_cash",
  "cpx_research",
  "adjoe",
  "tnk_offerwall",
  "giftcard",
];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function number(value) {
  return value === null || value === undefined ? "—" : Number(value).toLocaleString("ko-KR");
}

function percent(value) {
  return value === null || value === undefined ? "—" : `${Number(value).toFixed(1)}%`;
}

function tier(rate) {
  if (rate === null || rate === undefined) return "";
  if (rate >= 50) return " retention-tier-5";
  if (rate >= 30) return " retention-tier-4";
  if (rate >= 15) return " retention-tier-3";
  if (rate > 0) return " retention-tier-2";
  return " retention-tier-1";
}

function renderSummary(container, event) {
  const grid = element("div", "retention-summary");
  const repeatValue = (window) => event.cumulativeRepeat?.[window]?.state === "observing"
    ? "관찰 중"
    : percent(event.cumulativeRepeat?.[window]?.ratePct);
  const items = [
    ["최근 30일 고유 참여자", number(event.rollingUnique?.["30"]), "명"],
    ["최근 60일 고유 참여자", number(event.rollingUnique?.["60"]), "명"],
    ["30일 안에 다시 참여", repeatValue("30"), ""],
    ["60일 안에 다시 참여", repeatValue("60"), ""],
  ];
  items.forEach(([label, value, suffix]) => {
    const item = element("div", "retention-stat");
    item.append(element("span", null, label), element("strong", null, value === "—" ? value : `${value}${suffix}`));
    grid.append(item);
  });
  container.append(grid);
}

function renderMatrix(container, event) {
  container.replaceChildren();
  if (event.status === "not_connected" || !event.cohorts?.length) {
    container.append(element("div", "retention-empty", "이 이벤트의 코호트 데이터가 아직 연결되지 않았습니다."));
    return;
  }
  const table = element("table", "cohort-table");
  const thead = document.createElement("thead");
  const header = document.createElement("tr");
  ["첫 참여 주", "첫 참여자", ...PERIODS.map(([, label]) => label)].forEach((label) => header.append(element("th", null, label)));
  thead.append(header);
  const tbody = document.createElement("tbody");
  [...event.cohorts].sort((a, b) => b.cohortWeekStart.localeCompare(a.cohortWeekStart)).forEach((cohort) => {
    const row = document.createElement("tr");
    row.append(element("th", null, cohort.cohortWeekStart), element("td", "cohort-size", `${number(cohort.cohortUsers)}명`));
    PERIODS.forEach(([key]) => {
      const period = cohort.periods?.[key];
      if (!period || period.state === "observing") {
        row.append(element("td", "cohort-cell observing", "관찰 중"));
        return;
      }
      const cell = element("td", `cohort-cell${tier(period.ratePct)}`);
      cell.setAttribute(
        "aria-label",
        `${cohort.cohortWeekStart} ${key} 재참여 ${number(period.returningUsers)}명 / 첫 참여 ${number(cohort.cohortUsers)}명, ${percent(period.ratePct)}`,
      );
      cell.append(element("strong", null, percent(period.ratePct)), element("small", null, `${number(period.returningUsers)} / ${number(cohort.cohortUsers)}명`));
      row.append(cell);
    });
    tbody.append(row);
  });
  table.append(thead, tbody);
  container.append(table);
}

function hasCohorts(event) {
  return event?.status !== "not_connected" && Boolean(event?.cohorts?.length);
}

export function renderRetention(container, { country, month, selection }) {
  const root = element("section", "retention-block");
  root.append(element("p", "retention-copy", "첫 참여 후 다시 참여한 비율입니다. 전체 참여는 이벤트를 합쳐 한 사람을 한 번만 셉니다."));
  const events = month?.retention?.events || {};
  const keys = [
    ...EVENT_ORDER.filter((key) => events[key]),
    ...Object.keys(events).filter((key) => !EVENT_ORDER.includes(key)),
  ].filter((key) => hasCohorts(events[key]));
  if (!keys.length) {
    root.append(element("p", "retention-empty", "선택한 월의 리텐션은 미집계입니다."));
    const lastAvailable = Object.entries(country?.months || {})
      .filter(([date, record]) => date < selection.month && Object.values(record.retention?.events || {}).some(hasCohorts))
      .map(([date]) => date).sort().at(-1);
    if (lastAvailable) {
      const [year, publishedMonth] = lastAvailable.split("-");
      const url = new URL(window.location.href);
      url.searchParams.set("month", lastAvailable);
      url.hash = "retention";
      const link = element("a", "monthly-inline-link", `최근 집계 · ${year}년 ${Number(publishedMonth)}월 리텐션`);
      link.href = url.href;
      root.append(link);
    }
    container.append(root);
    return;
  }
  if (month?.retention?.anchorDate) {
    root.append(element("p","retention-copy",month.retention.anchorDate + " 기준"));
  }
  const picker = element("label", "retention-picker", "참여 유형");
  const select = element("select");
  keys.forEach((key) => select.add(new Option(events[key].label, key)));
  select.value = keys.includes("all_participation") ? "all_participation" : keys[0];
  picker.append(select);
  const summary = element("div", "retention-summary-wrap");
  const matrix = element("div", "cohort-matrix");
  matrix.tabIndex = 0;
  matrix.setAttribute("role", "region");
  matrix.setAttribute("aria-label", "첫 참여 주별 재참여율");
  const refresh = () => {
    const event = events[select.value];
    summary.replaceChildren();
    renderSummary(summary, event);
    renderMatrix(matrix, event);
  };
  select.addEventListener("change", refresh);
  root.append(picker, summary, element("h3", null, "첫 참여 주별 재참여율"), matrix);
  container.append(root);
  refresh();
}
