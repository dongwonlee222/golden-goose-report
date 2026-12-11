import { renderLineChart } from "./chart.js?v=20261211-historical-ad-data";
import { formatKrw, formatMonth } from "./format.js?v=20261210-revenue-original";

const valid = Number.isFinite;
const money = (value) => valid(value) ? formatKrw(value) : "미집계";
const dateLabel = (date) => date.replaceAll("-", ".");

export function historicalProfit(ledger) {
  const rows = Object.entries(ledger?.months ?? {}).flatMap(([month, info]) => {
    const date = info.days?.at(-1)?.date;
    if (!date || !info.summary) return [];
    const summary = info.summary;
    return [{
      date, month,
      revenue: summary.revenueKrw ?? (summary.knownRevenueKrw || null),
      spend: summary.operatingSpendKrw ?? summary.knownOperatingSpendKrw,
      profit: summary.operatingProfitKrw ??
        (summary.knownRevenueKrw ? summary.knownOperatingProfitKrw : null),
      balance: summary.cumulativeProfitKrw ?? summary.knownCumulativeProfitKrw,
      status: info.sourceStates?.finance_close?.status === "latest" ? "마감 반영" : "확인분",
    }];
  }).sort((a, b) => a.date.localeCompare(b.date));
  const anchor = rows.filter((row) => valid(row.balance)).at(-1) ?? null;
  const throughAnchor = anchor ? rows.filter((row) => row.date <= anchor.date) : [];
  const totals = anchor ? {
    revenue: throughAnchor.reduce((total, row) => total + (row.revenue ?? 0), 0),
    spend: throughAnchor.reduce((total, row) => total + (row.spend ?? 0), -(ledger.openingBalanceKrw ?? 0)),
  } : null;
  return { rows, anchor, totals };
}

export function parseJapanReconciled(source) {
  const [header, ...records] = source.trim().split(/\r?\n/);
  if (!header.startsWith("기간,CPX 매출(원),일본 노출 AdMob 추정(원),일본 애드조 매출(원),")) {
    throw new Error("일본 대사 원장의 열을 확인할 수 없습니다.");
  }
  const totals = { revenue: 0, spend: 0 };
  const rows = records.filter((record) => record.startsWith("2026-")).map((record, index) => {
    const [month, ...amounts] = record.split(",");
    const expected = `2026-${String(index + 6).padStart(2,"0")}`;
    if (month !== expected || amounts.length !== 9 || amounts.some((amount) => !/^-?\d+$/.test(amount))) {
      throw new Error("일본 대사 원장의 기간 또는 금액을 확인할 수 없습니다.");
    }
    const [cpx, admob, adjoe,,,, spend, profit] = amounts.map(Number);
    const revenue = cpx + admob + adjoe;
    if (revenue - spend !== profit) throw new Error("일본 대사 원장 손익이 일치하지 않습니다.");
    totals.revenue += revenue;
    totals.spend += spend;
    const date = month === "2026-11" ? "2026-11-17"
      : new Date(Date.UTC(2026, Number(month.slice(5)), 0)).toISOString().slice(0,10);
    return { date, month, revenue, spend, profit, balance: totals.revenue - totals.spend, status: "과거 대사 추정" };
  });
  if (rows.length !== 6) throw new Error("일본 대사 원장이 6월~11월을 포함하지 않습니다.");
  return { rows, anchor: rows.at(-1), totals,
    costBreakdown: { "포인트 순비용": totals.spend, "Google Ads": 0 } };
}

export function extendCumulative(history, dailyRows) {
  if (!history.anchor) return history;
  const rows = history.rows.map((row) => ({...row}));
  const totals = {...history.totals};
  const costBreakdown = history.costBreakdown ? {...history.costBreakdown} : null;
  let anchor = history.anchor;
  for (const day of dailyRows.filter(({d}) => d > history.anchor.date).sort((a, b) => a.d.localeCompare(b.d))) {
    if (day.d === anchor.date) continue;
    const datesAreConsecutive = Date.parse(day.d) - Date.parse(anchor.date) === 86400000;
    const coreCosts = ["포인트 순비용", "Google Ads"].every((name) =>
      day.costs.some(([label, value]) => label === name && valid(value)));
    if (!datesAreConsecutive || !coreCosts || !valid(day.totalRevenue?.krw)) break;
    const revenue = day.totalRevenue.krw;
    const spend = day.costs.reduce((sum, [, value]) => sum + value, 0);
    const month = day.d.slice(0, 7);
    const position = rows.findIndex((row) => row.month === month);
    const prior = rows[position] ?? {};
    anchor = { date: day.d, month, revenue: (prior.revenue ?? 0) + revenue,
      spend: (prior.spend ?? 0) + spend, profit: (prior.profit ?? 0) + revenue - spend,
      balance: anchor.balance + revenue - spend, status: "잠정 연결" };
    totals.revenue += revenue;
    totals.spend += spend;
    if (costBreakdown) {
      for (const [name, value] of day.costs) costBreakdown[name] = (costBreakdown[name] ?? 0) + value;
    }
    if (position < 0) rows.push(anchor);
    else rows[position] = anchor;
  }
  return { rows, anchor, totals, costBreakdown };
}

export function projectRunRate(period) {
  if (!valid(period?.revenue?.krw) || !valid(period.spend)) return null;
  const days = (Date.parse(period.through) - Date.parse(period.from)) / 86400000 + 1;
  if (!Number.isInteger(days) || days <= 0) return null;
  const revenue = Math.round(period.revenue.krw * 30 / days);
  const spend = Math.round(period.spend * 30 / days);
  return { revenue, spend, profit: revenue - spend };
}

export function recoveryMonths(balance, monthlyProfit) {
  if (!valid(balance)) return null;
  if (balance >= 0) return 0;
  return valid(monthlyProfit) && monthlyProfit > 0 ? Math.ceil(-balance / monthlyProfit) : null;
}

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function table(headers, rows, title) {
  const box = element("div", "", "finance-schedule-scroll");
  box.tabIndex = 0;
  box.setAttribute("role", "region");
  box.setAttribute("aria-label", title);
  const view = element("table", "", "finance-schedule");
  const header = view.createTHead().insertRow();
  for (const label of headers) {
    const heading = element("th", label);
    heading.scope = "col";
    header.append(heading);
  }
  const body = view.createTBody();
  for (const fields of rows) {
    const row = body.insertRow();
    const heading = element("th", fields[0]);
    heading.scope = "row";
    row.append(heading);
    for (const field of fields.slice(1)) row.insertCell().textContent = field;
  }
  box.append(view);
  return box;
}

function metric(title, amount, note) {
  const box = element("div");
  box.append(element("span", title), element("strong", money(amount)), element("small", note));
  return box;
}

function forecastPanel(anchor, period) {
  const section = element("section", "", "summary-section");
  section.append(element("h3", "흑자 전환·적자 회수"));
  const projected = projectRunRate(period);
  if (projected) {
    section.append(element("p",
      `${dateLabel(period.from)}~${dateLabel(period.through)} 확인분을 30일로 환산하면 매출 ${money(projected.revenue)}, 지출 ${money(projected.spend)}입니다. 미집계 비용을 제외한 참고값입니다.`,
      "summary-note"));
  }
  const assumptions = element("div", "", "cumulative-assumptions");
  const input = (label, value) => {
    const field = element("label", label);
    const control = element("input");
    control.type = "number";
    control.min = 0;
    control.step = 1;
    if (valid(value)) control.value = value;
    field.append(control);
    assumptions.append(field);
    return control;
  };
  const income = input("월 매출 가정 (원)", projected?.revenue);
  const costs = input("월 비용 가정 (원)", projected?.spend);
  const result = element("p", "", "cumulative-result");
  const projection = element("div");
  result.setAttribute("aria-live", "polite");
  function update() {
    const revenue = income.valueAsNumber;
    const spend = costs.valueAsNumber;
    if (!valid(revenue) || !valid(spend) || revenue < 0 || spend < 0) {
      result.textContent = "예상 월 매출과 비용을 입력하면 손익과 회수 기간을 계산합니다.";
      projection.replaceChildren();
      return;
    }
    const profit = revenue - spend;
    const months = recoveryMonths(anchor?.balance, profit);
    const monthly = profit > 0 ? "흑자 가정" : profit === 0 ? "월 손익분기" : "적자 지속";
    const recovery = !anchor ? "회수 기간 미확정"
      : months === null ? "현재 가정에서는 누적 적자 회수 불가"
      : months === 0 ? "누적 적자 없음"
      : `같은 순이익이 유지되면 흑자 시작 후 ${months}개월에 기준 적자 회수`;
    result.textContent = `월 손익 ${money(profit)} · ${monthly}. ${recovery}.`;
    if (period?.through) {
      const [year, month] = period.through.split("-").map(Number);
      const rows = Array.from({ length: 6 }, (_, index) => {
        const next = new Date(Date.UTC(year, month + index, 1)).toISOString().slice(0, 7);
        return [formatMonth(next), money(revenue), money(spend), money(profit), money(profit * (index + 1))];
      });
      projection.replaceChildren(element("p", "향후 6개월 · 매달 같은 가정이 유지되는 경우", "summary-note"),
        table(["월", "예상 매출", "예상 지출", "월 손익", "전망 기간 차액 합계"], rows, "향후 6개월 손익 가정"));
    }
  }
  income.addEventListener("input", update);
  costs.addEventListener("input", update);
  update();
  section.append(assumptions, result, projection);
  if (anchor?.balance < 0) {
    section.append(table(["누적 적자 회수 목표", "매달 필요한 순이익"],
      [12, 24, 36].map((months) => [`${months}개월`, money(Math.ceil(-anchor.balance / months))]),
      "회수 기간별 목표"));
  }
  return section;
}

export function renderCumulativeProfit(root, country, ledger, period, japaneseHistory, dailyRows = [], reconciled) {
  const japanBasis = country === "JP" && reconciled;
  const history = japanBasis || historicalProfit(ledger);
  const { rows, anchor, totals, costBreakdown } = extendCumulative(history, dailyRows);
  const extended = anchor && anchor.date !== history.anchor?.date;
  const region = country === "JP" ? "일본" : "한국";
  const header = element("div", "", "section-heading");
  header.append(element("h2", region + " 누적 손익"));
  const summary = element("div", "", "monthly-key summary-headline");
  summary.append(
    metric(extended || japanBasis ? "누적 잠정 손익" : "누적 손익 기준점", anchor?.balance,
      anchor ? `${japanBasis ? "2026.06.01~" : ""}${dateLabel(anchor.date)}${japanBasis ? " · 과거 매출 추정 포함" : extended ? "까지 · 확인된 일별 실적 포함" : "까지 · 기존 원장 확인분"}` : "일본 전체 손익 미확정"),
    ...(totals ? [
      metric(japanBasis ? "누적 매출 추정" : "누적 확인 매출", totals.revenue, `${dateLabel(anchor.date)}까지`),
      metric("누적 확인 지출", totals.spend, `${dateLabel(anchor.date)}까지 · ${japanBasis ? "포인트 순비용·Google Ads" : "기초 손익 반영"}`),
    ] : []),
    metric("최근 잠정 손익", period?.profit, period ? `${dateLabel(period.from)}~${dateLabel(period.through)}` : "매출·지출 공통기간 미확인"),
  );
  root.replaceChildren(header, summary);
  if (japanBasis) {
    root.append(element("p", Object.entries(costBreakdown)
      .map(([name, amount]) => `${name} ${money(amount)}`).join(" · "), "summary-note"));
    root.append(element("p", "11/17까지는 이전 AdMob 일본 노출 수익과 제휴 매출을 대사한 추정치입니다. 일본에 배정된 서버비·경품비·TNK 유입비·기타 광고비는 미확인입니다.", "summary-note"));
  }
  if (anchor && ledger?.openingBalanceKrw) {
    root.append(element("p", `기초 손익 ${money(ledger.openingBalanceKrw)}을 포함합니다. 과거 국가 미분리 집계가 있어 일본 참고 수익과 합산하지 않습니다.`, "summary-note"));
  }
  if (period?.missingCosts?.length) {
    root.append(element("p", "최근 잠정 손익의 미집계 지출 · " + period.missingCosts.join(", "), "summary-note"));
  }
  if (extended && !japanBasis) {
    root.append(element("p", `${dateLabel(history.anchor.date)}까지의 기존 누적 원장에 이후 확인된 매출·지출을 날짜별로 더했습니다. 추가 비용과 월 마감 조정에 따라 달라질 수 있습니다.`, "summary-note"));
  }
  if (anchor && period && period.through > anchor.date) {
    root.append(element("p", "기준점 이후의 월 원장 대사가 끝나면 누적 손익에 이어 반영합니다.", "summary-note"));
  }
  if (country === "JP" && !anchor) {
    root.append(element("p", "과거 앱 광고의 일본판 귀속과 일부 제휴 매출·운영비 자료가 없어 전체 기간의 누적 손익을 확정할 수 없습니다. 확인된 기간의 잠정 손익과 과거 추정 매출은 아래에 표시합니다.", "summary-note"));
  }
  if (rows.length) {
    const history = element("section", "", "summary-section cumulative-history");
    history.append(element("h3", "월별 손익과 누적 추이"));
    if (anchor) {
      const graph = element("div");
      const points = rows.filter((row) => valid(row.balance));
      history.append(graph);
      root.append(history);
      renderLineChart(graph, { rows: points, series: [{ key: "balance", label: "누적 손익", color: "#8e5420" }],
        valueFormatter: formatKrw, label: "월별 누적 손익 추이", zeroLine: true });
    }
    history.append(table(["월", "매출", "지출", "월 손익", "누적 손익", "기준일"],
      [...rows].reverse().map((row) => [formatMonth(row.month), money(row.revenue), money(row.spend),
        money(row.profit), money(row.balance), `${dateLabel(row.date)} · ${row.status}`]), "기존 월 원장"));
    if (!history.isConnected) root.append(history);
  }
  if (country === "JP" && japaneseHistory?.months?.length) {
    const source = element("section", "", "summary-section");
    source.append(element("h3", "일본 과거 매출 추정"));
    source.append(element("p", "이전 AdMob의 일본 노출 수익과 일본 애드조·CPX를 포함한 기존 대사 장표입니다.", "summary-note"));
    const link = element("a", "일본 누적 수익 원천 보기", "monthly-inline-link");
    link.href = "./?country=JP&view=legacy-jp";
    source.append(table(["월", "추정 매출", "포인트 차감 후"], japaneseHistory.months
      .filter((month) => month.month <= "2026-09").reverse().map((month) =>
        [formatMonth(month.month), money(month.revenue), money(month.difference)]), "일본 과거 추정 매출"), link);
    root.append(source);
  }
  root.append(forecastPanel(anchor, period));
}
