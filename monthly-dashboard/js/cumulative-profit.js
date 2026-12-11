import { renderLineChart } from "./chart.js?v=20261211-profit-zero-axis";
import { formatKrw, formatMonth } from "./format.js?v=20261210-revenue-original";

const valid = Number.isFinite;
const money = (value) => valid(value) ? formatKrw(value) : "미집계";
const dateLabel = (date) => date.replaceAll("-", ".");
const revenueNames = { max: "MAX", admob: "직접 AdMob", adjoe: "애드조", cpx: "CPX" };
const historicAppAds = "기존 앱 광고 정산 수익";
const legacyJapanAds = "이전 계정 AdMob 일본 노출";
const transitionJapanAds = "전환 후 AdMob 일본 노출(참고)";
const originalRevenue = {
  app_ad_revenue_krw: historicAppAds, adjoe_revenue_krw: "애드조",
  cpx_revenue_krw: "CPX", tnk_revenue_krw: "TNK",
};
const originalCosts = {
  google_ads_cost_krw: "Google Ads", net_reward_points_krw: "포인트 순비용",
  paid_offerwall_cost_krw: "TNK 유입비", other_ad_cost_krw: "기타 광고비",
  infra_cost_krw: "서버비", gold_prize_cost_krw: "경품비",
};
const paidNames = ["Google Ads", "TNK 유입비", "기타 광고비"];
const sum = (values) => values.reduce((total, value) => total + value, 0);

function mergeAmounts(...groups) {
  const result = {};
  for (const amounts of groups) {
    for (const [name, amount] of Object.entries(amounts ?? {})) {
      if (valid(amount)) result[name] = (result[name] ?? 0) + amount;
    }
  }
  return result;
}

function originalItems(days, keys, monthlyCosts) {
  return Object.fromEntries(Object.entries(keys).flatMap(([key, label]) => {
    const daily = days.map((day) => day.metrics?.[key]).filter(valid);
    return daily.length ? [[label, sum(daily)]]
      : valid(monthlyCosts?.[key]) ? [[label, monthlyCosts[key]]] : [];
  }));
}

function lineCosts(costs) {
  return mergeAmounts(...costs.map(([name, amount]) => ({[name]: amount})));
}

function lineRevenue(revenues) {
  return Object.fromEntries(Object.entries(revenues ?? {})
    .filter(([, amount]) => valid(amount?.krw))
    .map(([key, amount]) => [revenueNames[key] ?? key, amount.krw]));
}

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
      revenueItems: originalItems(info.days, originalRevenue),
      costItems: originalItems(info.days, originalCosts, info.monthlyCosts),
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
    // The October row uses the direct-operation report from October 12 onward.
    const adSource = month < "2026-10" ? legacyJapanAds : transitionJapanAds;
    return { date, month, revenue, spend, profit, balance: totals.revenue - totals.spend, status: "과거 대사 추정",
      revenueItems: { [adSource]: admob, "애드조": adjoe, CPX: cpx },
      costItems: { "포인트 순비용": spend } };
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
      balance: anchor.balance + revenue - spend, status: "잠정 연결",
      revenueItems: mergeAmounts(prior.revenueItems, lineRevenue(day.revenues)),
      costItems: mergeAmounts(prior.costItems, lineCosts(day.costs)) };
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

export function consolidatedHistorical(korea, japan) {
  if (!korea.anchor || korea.anchor.date !== japan?.anchor?.date) return null;
  const japanMonths = new Map(japan.rows.map((row) => [row.month, row]));
  let extraRevenue = 0;
  let extraSpend = 0;
  const rows = korea.rows.map((row) => {
    const jp = japanMonths.get(row.month);
    if (!jp || row.date > japan.anchor.date) return row;
    // The matched October CPX apps are distinct. Older app ads and adjoe may already contain Japan.
    const revenue = row.month === "2026-10" ? jp.revenueItems.CPX : 0;
    // Before September the shared company closing entries are used once.
    const spend = row.month >= "2026-09" ? jp.costItems["포인트 순비용"] : 0;
    extraRevenue += revenue;
    extraSpend += spend;
    return {
      ...row, revenue: row.revenue + revenue, spend: row.spend + spend,
      profit: row.profit + revenue - spend, balance: row.balance + extraRevenue - extraSpend,
      revenueItems: revenue ? mergeAmounts(row.revenueItems, {CPX: revenue}) : row.revenueItems,
      costItems: spend ? mergeAmounts(row.costItems, {"포인트 순비용": spend}) : row.costItems,
      status: revenue || spend ? "중복 대사 확인분" : row.status,
    };
  });
  return {rows, anchor: rows.find((row) => row.date === korea.anchor.date),
    totals: { revenue: korea.totals.revenue + extraRevenue, spend: korea.totals.spend + extraSpend }};
}

function hasCoreCosts(day) {
  return ["Google Ads", "포인트 순비용"].every((name) =>
    day.costs.some(([label, value]) => label === name && valid(value)));
}

export function mergeCountryDays(kr, jp) {
  const japan = new Map(jp.map((day) => [day.d, day]));
  return kr.flatMap((day) => {
    const other = japan.get(day.d);
    if (!other || !hasCoreCosts(day) || !hasCoreCosts(other) ||
      !valid(day.totalRevenue?.krw) || !valid(other.totalRevenue?.krw)) return [];
    const revenues = Object.fromEntries(Object.entries(mergeAmounts(
      Object.fromEntries(Object.entries(day.revenues).map(([name, value]) => [name,value?.krw])),
      Object.fromEntries(Object.entries(other.revenues).map(([name, value]) => [name,value?.krw])),
    )).map(([name, krw]) => [name,{krw}]));
    return [{d: day.d, revenues, costs: Object.entries(mergeAmounts(lineCosts(day.costs), lineCosts(other.costs))),
      totalRevenue: {krw: day.totalRevenue.krw + other.totalRevenue.krw}}];
  });
}

export function adCostComparison(rows) {
  if (!rows.length) return null;
  const revenue = sum(rows.map((day) => day.totalRevenue?.krw ?? 0));
  const costs = mergeAmounts(...rows.map((day) => lineCosts(day.costs)));
  const ads = sum(paidNames.map((name) => costs[name] ?? 0));
  const spend = sum(Object.values(costs));
  return {days: rows.length, revenue, spend, withoutSpend: spend - ads, ads,
    withProfit: revenue - spend, withoutProfit: revenue - spend + ads};
}

export function projectRunRate(period) {
  if (!valid(period?.revenue?.krw) || !valid(period.spend)) return null;
  const days = period.days ?? (Date.parse(period.through) - Date.parse(period.from)) / 86400000 + 1;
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

export function profitTrend(rows) {
  let cumulativeAds = null;
  return rows.map((row) => {
    const confirmedAds = paidNames.map((name) => row.costItems?.[name]).filter(valid);
    if (confirmedAds.length) cumulativeAds = (cumulativeAds ?? 0) + sum(confirmedAds);
    return {
      ...row,
      profitWithoutAds: valid(row.profit) && confirmedAds.length ? row.profit + sum(confirmedAds) : null,
      balanceWithoutAds: valid(row.balance) && cumulativeAds !== null ? row.balance + cumulativeAds : null,
    };
  });
}

function cumulativeProfitChart(section, rows) {
  const title = "월 손익과 누적 손익 추이";
  const series = [
    { key: "balance", label: "누적 손익", color: "#8e5420" },
    { key: "balanceWithoutAds", label: "누적 손익 · 확인 광고비 제외", color: "#17685d", borderDash: [6, 4] },
    { key: "profit", label: "월 손익", color: "#527594", type: "bar" },
  ];
  const legend = element("ul", "", "source-chart-legend");
  for (const item of series) {
    const line = element("span");
    line.style.borderTop = `${item.type === "bar" ? 8 : 2}px ${item.borderDash ? "dashed" : "solid"} ${item.color}`;
    const label = element("li");
    label.append(line, document.createTextNode(item.label));
    legend.append(label);
  }
  const latest = rows.findLast((row) => valid(row.profit));
  if (latest) {
    const amount = element("p", "", "summary-note");
    amount.append(element("strong", `${formatMonth(latest.month)} 월 손익 ${money(latest.profit)}`),
      document.createTextNode(` · ${dateLabel(latest.date)} 기준`));
    section.append(amount);
  }
  const graph = element("div", "", "cumulative-profit-chart");
  section.append(legend, graph);
  renderLineChart(graph, { rows, series, valueFormatter: formatKrw, label: title, zeroLine: true });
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

function signedMoney(amount) {
  if (!valid(amount)) return "미집계";
  const formatted = money(Math.abs(amount));
  return formatted === "0원" ? formatted : `${amount > 0 ? "+" : "−"}${formatted}`;
}

function cumulativeEvidence(rows, anchor, totals, openingBalance) {
  const section = element("section", "", "summary-section");
  section.append(element("h3", "누적 매출·지출 근거"));
  if (!anchor || !totals) {
    section.append(element("p", "누적 손익 기준이 확인되면 항목별 근거를 표시합니다.", "summary-note"));
    return section;
  }
  const included = rows.filter((row) => row.date <= anchor.date);
  const revenue = mergeAmounts(...included.map((row) => row.revenueItems));
  const costs = mergeAmounts(...included.map((row) => row.costItems),
    openingBalance ? { "기초 손익 반영": -openingBalance } : {});
  const selections = [];
  const figures = (names, items, total, title, direction) => {
    const entries = [...new Set([...names, ...Object.keys(items)])].map((name) => [name, items[name]]);
    const remaining = total - sum(Object.values(items));
    if (Math.abs(remaining) >= 0.5) entries.push(["기타·월 원장 조정", remaining]);
    const cells = entries.map(([name, amount]) => [name, signedMoney(amount * direction)]);
    cells.push([title + " 합계", signedMoney(total * direction)]);
    const view = table([title, "누적 금액"], cells, title + "별 누적 금액");
    const body = view.querySelector("tbody");
    const controls = entries.flatMap(([name, amount], index) => {
      if (!valid(amount)) return [];
      const row = body.rows[index];
      const label = element("label", "", "evidence-option");
      const input = element("input");
      input.type = "checkbox";
      input.checked = true;
      label.append(input, element("span", name));
      row.cells[0].replaceChildren(label);
      return [{ input, amount }];
    });
    selections.push({ controls, direction, total, subtotal: body.rows[entries.length].cells[1] });
    return view;
  };
  const details = element("div", "", "cumulative-evidence");
  details.append(
    figures([historicAppAds, legacyJapanAds, transitionJapanAds].filter((name) => valid(revenue[name]))
      .concat("직접 AdMob", "MAX", "애드조", "CPX", "TNK"), revenue, totals.revenue, "매출", 1),
    figures(Object.values(originalCosts), costs, totals.spend, "지출", -1),
  );
  const combined = element("div", "", "evidence-combined");
  const result = element("p");
  result.setAttribute("role", "status");
  const balance = element("strong");
  result.append(element("span", "선택 항목 합산 손익"), balance);
  const reset = element("button", "모두 포함", "evidence-reset");
  reset.type = "button";
  combined.append(result, reset);
  const refresh = () => {
    const includedTotals = selections.map(({ controls, direction, total, subtotal }) => {
      const excluded = sum(controls.filter(({ input }) => !input.checked).map(({ amount }) => amount));
      const selected = (total - excluded) * direction;
      subtotal.textContent = signedMoney(selected);
      return selected;
    });
    balance.textContent = signedMoney(sum(includedTotals));
  };
  const controls = selections.flatMap((selection) => selection.controls);
  details.addEventListener("change", refresh);
  reset.addEventListener("click", () => {
    controls.forEach(({ input }) => { input.checked = true; });
    refresh();
  });
  refresh();
  const sources = element("p", "", "summary-note");
  const daily = element("a", "일별 원장", "monthly-inline-link");
  daily.href = "#daily-ledger";
  const operations = element("a", "광고 운영·매체별 상세", "monthly-inline-link");
  operations.href = "./japan-ad-operations/";
  sources.append(daily, document.createTextNode(" · "), operations);
  section.append(element("p", `${dateLabel(anchor.date)}까지 · 상단 누적 손익과 동일 기준`, "summary-note"),
    element("p", "체크를 바꾸면 이 영역의 합계만 다시 계산합니다. 미집계 항목은 계산에서 빠집니다.", "summary-note"),
  );
  if (valid(revenue[historicAppAds])) {
    section.append(element("p", "기존 앱 광고 정산 수익은 11월 17일까지 기존 월 원장에 기록된 앱 광고 매출입니다. 이후 직접 AdMob과 MAX 수익은 각각 표시합니다.", "summary-note"));
  }
  if (valid(revenue[legacyJapanAds])) {
    section.append(element("p", "이전 계정분은 6~9월 AdMob 보고서의 일본 노출 수익을 원화로 환산했습니다. 전환 후 참고액은 10월 12일~11월 17일 공용 앱의 일본 노출 수익이며, 일본 서비스에 귀속되는 금액은 미확인입니다.", "summary-note"));
  }
  section.append(element("p", "MAX 수입에는 MAX에서 송출한 Google Bidding 수익이 포함됩니다.", "summary-note"),
    details, combined, sources);
  return section;
}

function comparisonPanel(period) {
  if (!period?.comparison) return null;
  const section = element("section", "", "summary-section");
  section.append(element("h3", "유료 광고 집행 여부 비교"));
  const stat = period.comparison;
  section.append(element("p", `${dateLabel(period.from)}~${dateLabel(period.through)} · ${stat.days}일. 같은 매출·포인트 비용을 유지하고 확인된 유입 광고비만 제외한 비교입니다.`, "summary-note"));
  section.append(table(["구분","매출","유료 광고비","확인 지출","손익"], [
    ["실제 광고 집행", money(stat.revenue), money(stat.ads), money(stat.spend), money(stat.withProfit)],
    ["광고비 제외 가정", money(stat.revenue), money(0), money(stat.withoutSpend), money(stat.withoutProfit)],
  ], "광고 집행과 광고비 제외 손익"));
  if (period.byCountry?.length) {
    section.append(table(["국가","실제 광고 집행 손익","광고비 제외 손익"],
      period.byCountry.map(([name, row]) => [name, money(row.withProfit), money(row.withoutProfit)]), "국가별 유료 광고 비교"));
  }
  return section;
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
  const mode = element("select");
  for (const [value, label] of [["actual","현재 광고비 유지"],["no-ads","광고비 제외 가정"]]) {
    const option = element("option", label);
    option.value = value;
    mode.append(option);
  }
  const modeLabel = element("label", "전망 조건");
  modeLabel.append(mode);
  assumptions.append(modeLabel);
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
  mode.disabled = !projected || !period?.comparison;
  mode.addEventListener("change", () => {
    const scenario = mode.value === "no-ads" ? projectRunRate({...period, spend: period.comparison.withoutSpend}) : projected;
    income.value = scenario.revenue;
    costs.value = scenario.spend;
    update();
  });
  update();
  section.append(assumptions, result, projection);
  if (anchor?.balance < 0) {
    section.append(table(["누적 적자 회수 목표", "매달 필요한 순이익"],
      [12, 24, 36].map((months) => [`${months}개월`, money(Math.ceil(-anchor.balance / months))]),
      "회수 기간별 목표"));
  }
  return section;
}

export function renderCumulativeProfit(root, country, ledger, period, japaneseHistory, dailyRows = [], reconciled, combined) {
  const japanBasis = country === "JP" && reconciled;
  const history = combined || japanBasis || historicalProfit(ledger);
  const { rows, anchor, totals, costBreakdown } = extendCumulative(history, dailyRows);
  const extended = anchor && anchor.date !== history.anchor?.date;
  const region = country === "ALL" ? "전체" : country === "JP" ? "일본" : "한국";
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
  root.querySelectorAll(".cumulative-profit-chart").forEach((graph) => graph.__chart?.destroy());
  root.replaceChildren(header, summary);
  if (combined) {
    root.append(element("p", "11/17까지 전체가 포함된 기존 앱 광고는 한 번만 반영했습니다. 별도 확인된 일본 10월 CPX와 9월 이후 포인트 비용을 추가했고, 11/18부터 국가별 원장을 합쳤습니다. 과거 일본 애드조는 중복 여부 확인 전까지 추가하지 않았습니다.", "summary-note"));
  }
  if (japanBasis) {
    root.append(element("p", Object.entries(costBreakdown)
      .map(([name, amount]) => `${name} ${money(amount)}`).join(" · "), "summary-note"));
    root.append(element("p", "11/17까지의 매출은 이전 계정과 전환 후 AdMob의 일본 노출 수익, 제휴 매출을 포함한 추정치입니다. 일본에 배정된 서버비·경품비·TNK 유입비·기타 광고비는 미확인입니다.", "summary-note"));
  }
  if (anchor && ledger?.openingBalanceKrw) {
    root.append(element("p", `기초 손익 ${money(ledger.openingBalanceKrw)}을 포함합니다.` +
      (combined ? "" : " 과거 국가 미분리 집계가 있어 일본 참고 수익과 합산하지 않습니다."), "summary-note"));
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
    history.append(element("h3", "월별 손익과 누적 추이"), element("p",
      "광고비 제외는 매출·기타 비용을 그대로 두고, 확인된 Google Ads·TNK 유입비·기타 광고비를 손익에 더한 가정입니다. 월별 표에서 광고비가 확인되지 않은 달은 미집계로 표시합니다.", "summary-note"));
    const trend = profitTrend(rows);
    root.append(history);
    if (anchor) cumulativeProfitChart(history, trend);
    history.append(table(["월", "매출", "지출", "월 손익", "확인 광고비 제외 손익", "누적 손익", "기준일"],
      [...trend].reverse().map((row) => [formatMonth(row.month), money(row.revenue), money(row.spend),
        money(row.profit), money(row.profitWithoutAds),
        money(row.balance), `${dateLabel(row.date)} · ${row.status}`]), "기존 월 원장"));
  }
  if (country === "JP" && japaneseHistory?.months?.length) {
    const source = element("section", "", "summary-section");
    source.append(element("h3", "일본 과거 매출 추정"));
    source.append(element("p", "9월까지의 이전 계정 AdMob 일본 노출 수익과 일본 애드조·CPX를 포함합니다.", "summary-note"));
    const link = element("a", "일본 누적 수익 원천 보기", "monthly-inline-link");
    link.href = "./?country=JP&view=legacy-jp";
    source.append(table(["월", "추정 매출", "포인트 차감 후"], japaneseHistory.months
      .filter((month) => month.month <= "2026-09").reverse().map((month) =>
        [formatMonth(month.month), money(month.revenue), money(month.difference)]), "일본 과거 추정 매출"), link);
    root.append(source);
  }
  const comparison = comparisonPanel(period);
  if (comparison) root.append(comparison);
  root.append(cumulativeEvidence(rows, anchor, totals, ledger?.openingBalanceKrw));
  root.append(forecastPanel(anchor, period));
}
