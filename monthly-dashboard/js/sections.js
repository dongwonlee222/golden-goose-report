import { renderBarChart, renderLineChart } from "./chart.js?v=20260929-1";
import { formatCount, formatKrw, formatUsd, formatPercent, formatDate, formatMonth } from "./format.js?v=20260929-2";
import { renderDailyTable } from "./table.js?v=20261211-operations-areas-v2";
import { renderRetention } from "./retention.js?v=20261211-late-ledger";
import { buildCumulativeTimeline, summarizeBreakEven, renderCumulativeHistoryTable, renderForecastControls, renderForecastTable, selectForecastChartRows } from "./forecast.js?v=20261014-admob";
import { createSeriesSelection } from "./series-state.js?v=20260908-2";
import { renderMonthlyBreakdown, renderMonthlyKpiCards } from "./kpis.js?v=20261119-coverage";

export { renderMonthlyBreakdown, renderMonthlyKpiCards };

const REVENUE_KEYS = ["app_ad_revenue_krw", "tnk_revenue_krw", "cpx_revenue_krw", "adjoe_revenue_krw"];
const SPEND_KEYS = ["net_reward_points_krw", "google_ads_cost_krw", "paid_offerwall_cost_krw", "other_ad_cost_krw", "infra_cost_krw", "gold_prize_cost_krw"];
const PARTNER_KEYS = ["tnk_revenue_krw", "cpx_revenue_krw", "adjoe_revenue_krw"];
const SECTION_CARD_CONFIG = {
  revenue: [
    ["confirmedTotal", "확인된 매출 합계", "headline", formatKrw, REVENUE_KEYS],
    ["appAd", "앱 광고 수익", "included", formatKrw, ["app_ad_revenue_krw"]],
    ["tnk", "TNK 매출", "included", formatKrw, ["tnk_revenue_krw"]],
    ["cpx", "CPX 매출", "included", formatKrw, ["cpx_revenue_krw"]],
    ["adjoe", "Adjoe 매출", "included", formatKrw, ["adjoe_revenue_krw"]],
    ["giftcardSavingReference", "기프티콘 원가 절감", "reference", formatKrw, ["giftcard_margin_observed_krw"]],
  ],
  spend: [
    ["confirmedTotal", "확인된 지출 합계", "headline", formatKrw, SPEND_KEYS],
    ["adpopcornCommission", "기존 위탁 운영수수료 (전환 전)", "deducted", formatKrw],
    ["netRewardPoints", "순지급 포인트", "included", formatKrw, ["net_reward_points_krw"]],
    ["googleAds", "Google Ads 회원 유입비", "included", formatKrw, ["google_ads_cost_krw"]],
    ["paidTnkCampaign", "TNK 유료 참여 캠페인비", "included", formatKrw, ["paid_offerwall_cost_krw"]],
    ["otherAds", "기타 광고비", "included", formatKrw, ["other_ad_cost_krw"]],
    ["infrastructure", "서버·호스팅비", "included", formatKrw, ["infra_cost_krw"]],
    ["actualGoldPrize", "실제 금 경품비", "actual", formatKrw, ["gold_prize_cost_krw"]],
    ["forecastGoldPrize", "월 예상 금 경품비", "forecast", formatKrw],
  ],
  members: [
    ["newMembers", "신규 회원", "headline", formatCount, ["actual_new_member_count"]],
    ["newParticipants", "신규 참여자", "headline", formatCount, ["new_participants_first_ad"]],
    ["averageDailyActiveUsers", "평균 일간 활성 이용자", "headline", formatCount, ["active_users"]],
    ["repeat30Pct", "30일 반복 참여율", "headline", formatPercent],
    ["repeat60Pct", "60일 반복 참여율", "headline", formatPercent],
  ],
  adEfficiency: [
    ["settlementRevenue", "앱 광고 수익", "headline", formatKrw, ["app_ad_revenue_krw"]],
    ["impressions", "총 노출", "headline", formatCount, ["adpopcorn_impression_count"]],
    ["weightedGrossEcpmUsd", "가중평균 eCPM", "headline", formatUsd, ["app_ad_gross_ecpm_usd"]],
    ["interstitialGrossEcpmUsd", "전면 eCPM", "detail", formatUsd, ["app_ad_gross_ecpm_iv_usd"]],
    ["rewardedGrossEcpmUsd", "보상형 eCPM", "detail", formatUsd, ["app_ad_gross_ecpm_rv_usd"]],
    ["bannerGrossEcpmUsd", "배너 eCPM", "detail", formatUsd, ["app_ad_gross_ecpm_banner_usd"]],
  ],
  partnerRevenue: [
    ["total", "제휴 매출 합계", "headline", formatKrw, PARTNER_KEYS],
    ["tnk", "TNK 매출", "included", formatKrw, ["tnk_revenue_krw"]],
    ["cpx", "CPX 매출", "included", formatKrw, ["cpx_revenue_krw"]],
    ["adjoe", "Adjoe 매출", "included", formatKrw, ["adjoe_revenue_krw"]],
  ],
  partnerParticipation: [
    ["tnkCompletions", "TNK 완료", "headline", formatCount, ["tnk_completion_count"]],
    ["cpxCompletions", "CPX 완료", "headline", formatCount, ["cpx_completion_count"]],
    ["adjoeParticipation", "Adjoe 참여", "headline", formatCount],
  ],
  referral: [
    ["rewardEvents", "보상 건수", "headline", formatCount, ["referral_reward_events"]],
    ["rewardPoints", "지급 포인트", "headline", formatCount, ["referral_reward_points_total"]],
    ["averagePointsPerEvent", "건당 평균 포인트", "headline", formatCount, ["referral_reward_events", "referral_reward_points_total"]],
    ["uniqueRewardedCustomers", "월 고유 보상 고객", "headline", formatCount],
  ],
  giftcards: [
    ["orders", "주문 건수", "headline", formatCount, ["giftcard_order_count_total"]],
    ["pointsUsed", "사용 포인트", "headline", formatCount, ["giftcard_point_amount_total"]],
    ["averagePointsPerOrder", "주문당 평균 포인트", "headline", formatCount, ["giftcard_order_count_total", "giftcard_point_amount_total"]],
    ["repeatOrderers", "반복 주문자", "headline", formatCount],
    ["repeatRatePct", "반복 주문률", "headline", formatPercent],
    ["reviewCustomers", "점검 필요 주문자", "headline", formatCount],
  ],
};

export function sectionCardSpecs(section, monthlyKpis) {
  return (SECTION_CARD_CONFIG[section] || []).map(([key, label, role, format, seriesKeys]) => {
    return {
      key, label, role, seriesKeys, metric: monthlyKpis?.[section]?.[key],
      format, comparisonFormat: format,
    };
  });
}

function renderSectionSummary(container, section, month) {
  const specs = sectionCardSpecs(section, month?.monthlyKpis).map(item => ({
    ...item,
    interactive: Boolean(item.seriesKeys?.length && item.metric?.value != null && item.metric.status !== "not_connected"),
  }));
  const cards = renderMonthlyKpiCards(container, specs.filter(({ role }) => role === "headline"));
  const breakdown = renderMonthlyBreakdown(container, specs.filter(({ role }) => role !== "headline").map(item => ({
    ...item,
    roleLabel: { included: item.metric?.value == null ? "합계 미반영" : "합계 포함", deducted: "매출에서 이미 차감 · 지출 합계 미포함", detail: "세부 지표", reference: "합계 미포함", actual: "실제", forecast: "예측" }[item.role],
  })));
  return specs.map(item => ({ ...item, control: cards.get(item.key) || breakdown.get(item.key) }));
}

const COLORS = ["#c78619", "#232621", "#78816d", "#a74434", "#6d768a"];
const SOURCE_LABELS = {
  finance_close: "월 손익 원장",
  adpopcorn: "앱 광고 (기존 위탁)",
  admob: "앱 광고 (직접 AdMob)",
  google_ads: "Google Ads",
  offerwall: "유료 오퍼월",
  supabase: "서비스 DB",
  cpx: "CPX 설문",
  adjoe: "Adjoe",
  tnk: "TNK 매출",
  fx: "환율",
};

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function flatRows(month) {
  return (month?.days || []).map((row) => ({ ...row, ...(row.metrics || {}) }));
}

function renderFacts(container, facts) {
  const grid = element("div", "fact-grid");
  facts.forEach((fact) => {
    const item = element("div", "fact");
    item.append(element("span", "fact-label", fact.label));
    item.append(element("strong", "fact-value", fact.format(fact.value)));
    if (fact.value === null || fact.value === undefined) item.append(element("small", "fact-state", "연결 대기"));
    grid.append(item);
  });
  container.append(grid);
}

function renderLegend(container, series, selection, onChange) {
  container.replaceChildren();
  const visibleKeys = selection.visibleKeys;
  series.forEach((item, index) => {
    const button = element("button", "legend-item", item.label);
    button.type = "button";
    button.setAttribute("aria-pressed", String(visibleKeys.includes(item.key)));
    const dot = element("i", "legend-dot");
    dot.style.background = item.color || COLORS[index % COLORS.length];
    button.prepend(dot);
    button.addEventListener("click", () => {
      selection.toggleOnly(item.key);
      onChange();
    });
    container.append(button);
  });
  if (series.length > 1) {
    const button = element("button", "legend-show-all", "전체 보기");
    button.type = "button";
    button.setAttribute("aria-pressed", String(!selection.isIsolated));
    button.addEventListener("click", () => {
      selection.showAll();
      onChange();
    });
    container.append(button);
  }
}

function renderTrend(container, { rows, series, format = formatCount, tableFormat = format, chart = "line", caption, showTable = true, summary = [], tableContainer = container, tooltipDetail, zeroLine = false }) {
  const defined = series.map((item, index) => ({ ...item, color: item.color || COLORS[index % COLORS.length] }));
  const selection = createSeriesSelection(defined.map((item) => item.key));
  const legend = element("div", "chart-legend");
  container.append(legend);
  const chartNode = element("div", "trend-chart");
  container.append(chartNode);
  const tableNode = showTable ? element("div", "trend-table") : null;
  if (tableNode) tableContainer.append(tableNode);
  const linked = summary.filter(item => item.control && item.seriesKeys.every(key => defined.some(series => series.key === key)));
  const paint = () => {
    const visibleKeys = selection.visibleKeys;
    const visible = defined.filter((item) => visibleKeys.includes(item.key));
    renderLegend(legend, defined, selection, paint);
    linked.forEach(({ control, seriesKeys }) => control.setAttribute("aria-pressed", String(
      selection.isIsolated && seriesKeys.length === visibleKeys.length && seriesKeys.every(key => visibleKeys.includes(key)),
    )));
    (chart === "bar" ? renderBarChart : renderLineChart)(chartNode, {
      rows, series: visible, valueFormatter: format, label: caption, tooltipDetail, zeroLine,
    });
    if (tableNode) {
      const open = tableNode.querySelector("details")?.open || false;
      renderDailyTable(tableNode, {
        rows,
        caption,
        columns: visible.map((item) => ({ key: item.key, label: item.label, format: (value, row) => tableFormat(value, row, item) })),
      });
      tableNode.querySelector("details").open = open;
    }
  };
  linked.forEach(({ control, seriesKeys }) => control.addEventListener("click", () => {
    selection.toggleOnly(seriesKeys);
    paint();
  }));
  paint();
}

function renderSourceStates(container, country) {
  const block = element("div", "source-states");
  block.append(element("h3", null, "데이터 출처·최신일"));
  const states = Object.entries(country?.sourceStates || {});
  if (!states.length) {
    block.append(element("p", "source-empty", "출처 상태 연결 대기"));
  } else {
    const list = element("ul");
    states.forEach(([code, state]) => {
      const label = state.status === "latest" ? "최신" : state.status === "estimated" ? "잠정" : state.status === "not_connected" ? "미연동" : "확인 필요";
      const item = element("li");
      item.append(
        element("strong", null, SOURCE_LABELS[code] || code),
        element("span", `status status-${state.status}`, label),
        document.createTextNode(state.latestDate || "날짜 없음"),
      );
      list.append(item);
    });
    block.append(list);
  }
  container.append(block);
}

function renderFinanceBasis(container, month) {
  const state = month?.sourceStates?.finance_close;
  const closed = state?.status === "latest";
  const note = element("div", `finance-basis ${closed ? "is-closed" : "is-open"}`);
  note.append(
    element("strong", null, closed ? "정산 확정" : "월 마감 전"),
    element("span", null, closed
      ? "월 손익 원장 확정값과 일별 상세 합계를 맞췄습니다."
      : "확인된 금액만 합산한 잠정 손익이며, 미확정 원천이 들어오면 달라질 수 있습니다."),
  );
  container.append(note);
}

function renderProfit(container, { month, rows, country }) {
  const summary = month.summary;
  const closed = month?.sourceStates?.finance_close?.status === "latest";
  const totals = value => closed ? value : {
    ...value,
    revenueKrw: value.revenueKrw ?? (value.knownRevenueKrw || null),
    operatingSpendKrw: value.operatingSpendKrw ?? (value.knownOperatingSpendKrw || null),
    operatingProfitKrw: value.operatingProfitKrw ?? (value.knownRevenueKrw ? value.knownOperatingProfitKrw : null),
    operatingMarginPct: value.operatingMarginPct ?? value.knownOperatingMarginPct,
    cumulativeProfitKrw: value.cumulativeProfitKrw ?? value.knownCumulativeProfitKrw,
  };
  const displayed = totals(summary);
  const label = (actual, partial) => closed ? actual : partial;
  if (rows.length) container.append(element("p","monthly-status",`원장 기준: ${formatDate(rows[0].date)}~${formatDate(rows.at(-1).date)}${closed ? "" : " · 확인된 항목만"}`));
  renderFacts(container, [
    { label: label("월 매출","확인 매출"), value: displayed.revenueKrw, format: formatKrw },
    { label: label("월 지출","확인 지출"), value: displayed.operatingSpendKrw, format: formatKrw },
    { label: label("월 손익","확인 항목 차액"), value: displayed.operatingProfitKrw, format: formatKrw },
    { label: "영업이익률", value: displayed.operatingMarginPct, format: formatPercent },
    { label: "누적 손익", value: displayed.cumulativeProfitKrw, format: formatKrw },
  ]);
  renderFinanceBasis(container, month);
  renderTrend(container, {
    rows: rows.map(totals),
    series: [
      { key: "revenueKrw", label: label("매출","확인 매출") },
      { key: "operatingSpendKrw", label: label("지출","확인 지출") },
      { key: "operatingProfitKrw", label: label("손익","확인 항목 차액") },
    ],
    format: formatKrw,
    caption: label("일별 매출·지출·손익","일별 확인 매출·지출·차액"),
    showTable: false,
  });
  renderSourceStates(container, { sourceStates: month.sourceStates || country?.sourceStates });
}

function renderForecast(container, { country, selection }) {
  const forecastRows = country?.forecastRows || [];
  const forecastMeta = country?.forecastMeta || {};
  if (!forecastRows.length) {
    const empty = element("div", "empty-state");
    empty.append(element("strong", null, "예측 데이터 연결 대기"));
    empty.append(element("span", null, "검증된 6개월 시나리오가 만들어질 때까지 브라우저에서 임의 예측하지 않습니다."));
    container.append(empty);
    return;
  }
  let scenario = "base";
  let view = "cumulative";
  const paint = () => {
    container.replaceChildren();
    const basis=forecastMeta.sourceThrough || forecastMeta.completeSourceThrough;
    const forecastMonth=forecastMeta.currentMonthProjection?.month;
    container.append(element("p","monthly-status",[
      basis ? `기존 예측의 실적 기준일: ${basis}` : "기존 예측 기준일 미표시",
      selection?.month ? `선택 월: ${formatMonth(selection.month)}` : "",
      "실제 손익과 별도입니다."
    ].filter(Boolean).join(" · ")));
    renderForecastControls(container, {
      scenario,
      view,
      meta: forecastMeta,
      onSelect: (next) => { scenario = next; paint(); },
      onViewSelect: (next) => { view = next; paint(); },
    });
    const projection = forecastMonth===selection?.month
      ? forecastMeta.currentMonthProjection
      : forecastRows.find(row=>row.month===selection?.month);
    const projected = projection?.scenarios?.[scenario] || {};
    const timeline = buildCumulativeTimeline(
      country?.months, forecastMeta.currentMonthProjection, forecastRows, scenario,
    );
    const breakEven = summarizeBreakEven(timeline, forecastMeta.currentMonthProjection, scenario);
    const breakEvenLabel = breakEven.alreadyProfitable
      ? "이미 누적 흑자"
      : breakEven.recoveryMonth
        ? formatMonth(breakEven.recoveryMonth)
        : breakEven.target12Krw === null ? "산정 불가" : "6개월 내 미도달";
    renderFacts(container, [
      { label: "누적 흑자 전환 예상 월", value: breakEvenLabel, format: (value) => value },
      { label: "12개월 흑자 목표 월 손익", value: breakEven.target12Krw, format: formatKrw },
      { label: "24개월 흑자 목표 월 손익", value: breakEven.target24Krw, format: formatKrw },
      { label: "기준월 예상 매출", value: forecastMeta.dataStatus === "conditional" && projected.revenueKrw === 0 ? null : projected.revenueKrw, format: formatKrw },
      { label: "기준월 예상 지출", value: projected.operatingSpendKrw, format: formatKrw },
      { label: "기준월 예상 손익", value: projected.operatingProfitKrw, format: formatKrw },
      { label: "예상 영업이익률", value: projected.operatingMarginPct, format: formatPercent },
      { label: "기준월 말 누적 손익", value: projected.cumulativeProfitKrw, format: formatKrw },
    ]);
    if (country?.openingBalanceKrw !== null && country?.openingBalanceKrw !== undefined) {
      container.append(element("p", "forecast-note", `${formatMonth(Object.keys(country.months || {}).sort()[0])}부터 누적 · ${formatDate(country.openingBalanceDate)} 이월 ${formatKrw(country.openingBalanceKrw)} 포함`));
    }
    if (forecastMeta.dataStatus === "conditional") {
      container.append(element("p", "review-note", "최신 확인 실적을 연장한 조건부 예측입니다. TNK 미수집 수익·일부 실제 비용이 미확정이며 입금 예정액이 아닙니다."));
    }
    if (forecastMeta.sourceThrough && country?.latestCompleteDate && forecastMeta.sourceThrough < country.latestCompleteDate) {
      container.append(element("p", "forecast-note", `원천 지연으로 현재 예측은 참고용 · ${formatDate(forecastMeta.sourceThrough)}까지 확인된 원천 기준, 이후 데이터 미반영`));
    }
    const cumulative = view === "cumulative";
    renderTrend(container, {
      rows: cumulative ? timeline : selectForecastChartRows(
        forecastRows,
        scenario,
        forecastMeta.currentMonthProjection,
        view,
      ),
      series: cumulative
        ? [
          { key: "actualCumulativeKrw", label: "집계 누적 손익", color: "#c78619" },
          { key: "forecastCumulativeKrw", label: "예측 누적 손익", color: "#c78619", borderDash: [6, 4] },
        ]
        : [
          { key: "revenueKrw", label: "예측 매출" },
          { key: "operatingSpendKrw", label: "예측 지출" },
          { key: "operatingProfitKrw", label: "예측 손익" },
        ],
      format: formatKrw,
      caption: cumulative ? "4월부터 집계한 누적 손익과 향후 6개월 예측" : "이번 달부터 향후 6개월 월별 예측",
      showTable: false,
      zeroLine: cumulative,
    });
    if (cumulative) renderCumulativeHistoryTable(container, timeline);
    renderForecastTable(container, {
      rows: forecastRows,
      scenario,
      recoveryMonth: breakEven.recoveryMonth,
    });
  };
  paint();
}

function renderRevenue(container, { rows, month, selection }) {
  if (rows[0]?.date?.startsWith("2026-09") && rows.some(row => row.metrics?.app_ad_revenue_krw > 0)) {
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = "9월 광고 매출은 보전금·정산 원천 차이가 있어 일반 반복 수익과 구분해야 합니다. 10월과의 단순 매출 증감은 운영 개선·악화 효과를 뜻하지 않습니다.";
    container.appendChild(note);
  }
  const summary = renderSectionSummary(container, "revenue", month);
  renderTrend(container, {
    rows, summary,
    series: [
      { key: "app_ad_revenue_krw", label: "앱 광고 수익 (전환 전 위탁 수수료 반영)" },
      { key: "tnk_revenue_krw", label: "TNK 오퍼월 매출" },
      { key: "cpx_revenue_krw", label: "CPX 설문 매출" },
      { key: "adjoe_revenue_krw", label: "Adjoe 게임 매출" },
      { key: "giftcard_margin_observed_krw", label: "기프티콘 원가 절감(포인트 비용 반영)" },
    ],
    format: formatKrw,
    caption: "매출 항목별 일별 값",
    showTable: false,
  });
}

function renderSpend(container, { rows, month }) {
  if (rows.length) {
    const states=[["net_reward_points_krw","포인트 순비용"],["google_ads_cost_krw","Google Ads"],["paid_offerwall_cost_krw","TNK 유입비"],["other_ad_cost_krw","기타 광고비"],["infra_cost_krw","서버비"],["gold_prize_cost_krw","경품비"]];
    const missing=states.filter(([k])=>!rows.some(r=>r[k]!=null)).map(([,label])=>label);
    const upto=formatDate(rows.at(-1).date);
    const known=month.summary?.operatingSpendKrw ?? month.summary?.knownOperatingSpendKrw;
    const headline=Number.isFinite(known) && (known!==0 || !missing.length) ? `확인 지출 ${formatKrw(known)} · ${upto}까지` : `지출 원장 ${upto}까지`;
    container.append(element("p","monthly-status",headline));
    if (missing.length) container.append(element("p","monthly-missing",`미집계: ${missing.join(" · ")}`));
  }
  if (rows.some(row => row.metrics?.point_ledger_earned != null)) {
    const note = document.createElement("p");
    note.className = "muted";
    note.textContent = "포인트 비용은 전체 원장 지급에서 만료·탈퇴 회수·기프티콘 원가 차액을 뺀 잠정값입니다. 실제 현금 지출과 다르며, 환불·승계·취소 분류와 최종 정산 확인이 남아 있습니다.";
    container.appendChild(note);
  }
  const summary = renderSectionSummary(container, "spend", month);
  renderTrend(container, {
    rows, summary,
    series: [
      { key: "net_reward_points_krw", label: "순지급 포인트" },
      { key: "google_ads_cost_krw", label: "Google Ads 회원 유입비" },
      { key: "paid_offerwall_cost_krw", label: "TNK 유료 참여 캠페인비" },
      { key: "other_ad_cost_krw", label: "기타 광고비" },
      { key: "infra_cost_krw", label: "서버·호스팅비" },
      { key: "gold_prize_cost_krw", label: "금 경품비" },
    ],
    format: formatKrw,
    chart: "bar",
    caption: "지출 항목별 일별 값",
    showTable: false,
  });
}

function renderMembers(container, { rows, month, refreshedMembers }) {
  let summary = [];
  if (refreshedMembers) {
    const metrics = [
      ["guest_created_count", "게스트 생성", false],
      ["actual_new_member_count", "실제 신규 회원", false],
      ["new_participants_first_ad", "신규 참여자", false],
      ["active_users", "평균 일간 활성", true],
    ];
    const facts = metrics.map(([key, label, average]) => {
      const available = rows.filter((row) => Number.isFinite(row[key]));
      const total = available.reduce((sum, row) => sum + row[key], 0);
      const value = available.length ? total / (average ? available.length : 1) : null;
      const through = available.at(-1)?.date;
      return {label: through ? `${label} · ${formatDate(through)}까지 (${available.length}일)` : label,
        value,format:(count) => formatCount(count, "명")};
    });
    renderFacts(container, facts);
    container.querySelector(".fact-grid")?.classList.add("registered-member-facts");
  } else {
    summary = renderSectionSummary(container, "members", month);
  }
  renderTrend(container, {
    rows, summary,
    series: [
      { key: "actual_new_member_count", label: "실제 신규 회원" },
      { key: "new_participants_first_ad", label: "신규 참여자" },
      { key: "active_users", label: "활성 이용자" },
      { key: "guest_created_count", label: "게스트 생성" },
    ],
    format: (value) => formatCount(value, "명"),
    caption: "실제 신규 회원은 직접 가입과 게스트 승계를 합산합니다. 신규 참여자는 처음 리워드 광고에 참여한 회원입니다. 세 지표는 중복될 수 있습니다.",
    showTable: false,
  });
}

function renderAdEfficiency(container, context) {
  const { rows, month, selection } = context;
  container.append(element("h3", null, "기존 앱 광고 원장 추이"));
  if (selection.country === "KR" && selection.month === "2026-10") {
    container.append(element("p", "forecast-note", "10월 11일까지는 위탁 집계이며 12일부터는 직접 AdMob 집계입니다."));
  }
  const summary = renderSectionSummary(container, "adEfficiency", month);
  renderTrend(container, {
    rows, summary, showTable: false,
    series: [{ key: "app_ad_revenue_krw", label: "앱 광고 수익" }],
    format: formatKrw,
    caption: "앱 광고 일별 수익",
  });
  renderTrend(container, {
    rows, summary, showTable: false,
    series: [
      { key: "app_ad_gross_ecpm_usd", label: "전체 eCPM" },
      { key: "app_ad_gross_ecpm_iv_usd", label: "전면 eCPM" },
      { key: "app_ad_gross_ecpm_rv_usd", label: "보상형 eCPM" },
      { key: "app_ad_gross_ecpm_banner_usd", label: "배너 eCPM" },
    ],
    format: formatUsd,
    tableFormat: formatUsd,
    caption: "앱 광고 형식별 eCPM (US$) · 수수료 차감 전, 노출 1,000회당",
  });
  renderTrend(container, {
    rows, summary, showTable: false,
    series: [
      { key: "adpopcorn_impression_count", label: "전체 노출" },
      { key: "adpopcorn_impression_count_iv", label: "전면 노출" },
      { key: "adpopcorn_impression_count_rv", label: "보상형 노출" },
      { key: "adpopcorn_impression_count_banner", label: "배너 노출" },
    ],
    format: (value) => formatCount(value, "회"),
    chart: "bar",
    caption: "앱 광고 형식별 노출",
  });
  const fillRows = rows.map((row) => {
    const request = Number(row.adpopcorn_request_count);
    const impression = Number(row.adpopcorn_impression_count);
    const overallValid = row.adpopcorn_request_count !== null && row.adpopcorn_request_count !== undefined
      && Number.isFinite(request) && Number.isFinite(impression)
      && request > 0 && impression >= 0 && impression <= request;
    const validPlacement = (value) => value !== null && value !== undefined
      && Number.isFinite(Number(value)) && Number(value) > 0 && Number(value) <= 100;
    return {
      ...row,
      adpopcorn_fill_rate: overallValid ? Math.round(impression / request * 10000) / 100 : null,
      adpopcorn_fill_rate_iv: validPlacement(row.adpopcorn_fill_rate_iv) ? row.adpopcorn_fill_rate_iv : null,
      adpopcorn_fill_rate_rv: validPlacement(row.adpopcorn_fill_rate_rv) ? row.adpopcorn_fill_rate_rv : null,
      adpopcorn_fill_rate_banner: validPlacement(row.adpopcorn_fill_rate_banner) ? row.adpopcorn_fill_rate_banner : null,
    };
  });
  const formatFillRate = (value) => value === null || value === undefined
    ? "집계 확인 필요"
    : `${new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 }).format(Number(value))}%`;
  container.append(element("h3", null, "일별 요청 대비 노출률"));
  container.append(element("p", "forecast-note", "노출수 ÷ 광고 요청수 · AdMob 일치율과 다른 지표입니다."));
  renderTrend(container, {
    rows: fillRows,
    series: [
      { key: "adpopcorn_fill_rate", label: "전체" },
      { key: "adpopcorn_fill_rate_iv", label: "전면" },
      { key: "adpopcorn_fill_rate_rv", label: "보상형" },
      { key: "adpopcorn_fill_rate_banner", label: "배너" },
    ],
    format: formatFillRate,
    caption: "앱 광고 일별 요청 대비 노출률",
    showTable: false,
    tooltipDetail: (row, item) => item.dataset.label === "전체" && row
      ? ` · 요청 ${formatCount(row.adpopcorn_request_count, "건")} · 노출 ${formatCount(row.adpopcorn_impression_count, "회")}`
      : "",
  });
  const history = element("div", "trend-table");
  container.append(history);
  renderDailyTable(history, {
    rows: fillRows,
    caption: "기존 앱 광고 일별 원장",
    columns: [
      { key: "adpopcorn_request_count", label: "요청", format: (value) => formatCount(value) },
      { key: "adpopcorn_impression_count", label: "노출", format: (value) => formatCount(value) },
      { key: "adpopcorn_fill_rate", label: "요청 대비 노출률", format: formatFillRate },
      { key: "app_ad_gross_ecpm_iv_usd", label: "전면 eCPM", format: formatUsd },
      { key: "app_ad_revenue_krw", label: "수익", format: formatKrw },
    ],
  });
  history.querySelector("details").open = true;
}

const PARTNER_SERIES = {
  revenue: [
    { key: "tnk_revenue_krw", label: "TNK 오퍼월 매출" },
    { key: "cpx_revenue_krw", label: "CPX 설문 매출" },
    { key: "adjoe_revenue_krw", label: "Adjoe 게임 매출" },
  ],
  participation: [
    { key: "tnk_completion_count", label: "TNK 완료" },
    { key: "cpx_completion_count", label: "CPX 완료" },
  ],
};

function renderPartners(container, { rows, month, selection, onPartnerViewChange }) {
  const active = selection.partnerView || "revenue";
  const tabs = element("div", "view-tabs partner-view-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", "제휴 성과 보기");
  [["revenue", "수익"], ["participation", "참여 수"]].forEach(([key, label]) => {
    const button = element("button", "view-tab", label);
    button.type = "button";
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", String(key === active));
    button.addEventListener("click", () => onPartnerViewChange?.(key));
    tabs.append(button);
  });
  container.append(tabs);
  const summary = renderSectionSummary(container, active === "revenue" ? "partnerRevenue" : "partnerParticipation", month);
  renderTrend(container, {
    rows, summary,
    series: PARTNER_SERIES[active],
    format: active === "revenue" ? formatKrw : (value) => formatCount(value, "건"),
    caption: active === "revenue" ? "제휴 채널 일별 수익" : "제휴 채널 일별 참여 수",
  });
}

function renderReferral(container, { rows, month }) {
  const summary = renderSectionSummary(container, "referral", month);
  renderTrend(container, {
    rows, summary,
    series: [
      { key: "referral_rewarded_customers", label: "보상 고객" },
      { key: "referral_reward_events", label: "보상 건수" },
      { key: "referral_reward_points_total", label: "지급 포인트" },
    ],
    format: formatCount,
    caption: "친구초대 보상 일별 값",
  });
}

function renderGiftcards(container, { rows, month }) {
  const summary = renderSectionSummary(container, "giftcards", month);
  renderTrend(container, {
    rows, summary,
    series: [
      { key: "giftcard_order_count_total", label: "주문 건수" },
      { key: "repeat_giftcard_orderer_count", label: "반복 주문자" },
      { key: "giftcard_point_amount_total", label: "사용 포인트" },
    ],
    format: formatCount,
    caption: "기프티콘 주문과 반복 이용",
  });
  container.append(element("p", "review-note", "반복 주문 신호는 자동 차단이 아니라 운영 검토 대상으로만 표시합니다."));
}

function renderLedger(container, { rows }) {
  if (!rows.length) return;
  const historical = element("section", "ledger-details");
  historical.id = "ledger-historical";
  historical.append(
    element("h3", null, "월 원장 · 재무·회원·운영"),
    element("p", "monthly-status", "기존 재무 원장과 등록된 회원·운영 집계입니다. 위 표와 중복되는 금액은 합산하지 않습니다."),
  );
  const formatLedgerKrw = (value) => Number.isFinite(value) ? formatKrw(value) : "미집계";
  const formatLedgerCount = (value) => Number.isFinite(value) ? formatCount(value) : "미집계";
  const historicalRows = [...rows].reverse().map((row) => ({
    ...row,
    ledgerRevenue: row.revenueKrw ?? row.knownRevenueKrw,
    ledgerSpend: row.operatingSpendKrw ?? row.knownOperatingSpendKrw,
    ledgerProfit: row.operatingProfitKrw ?? (row.knownRevenueKrw ? row.knownOperatingProfitKrw : null),
  }));
  const table = element("div");
  renderDailyTable(table, {
    rows: historicalRows,
    caption: "기존 일별 재무·회원 원장",
    expanded: true,
    columns: [
      { key: "ledgerRevenue", label: "원장 매출", format: formatLedgerKrw },
      { key: "ledgerSpend", label: "원장 지출", format: formatLedgerKrw },
      { key: "ledgerProfit", label: "원장 손익", format: formatLedgerKrw },
      { key: "app_ad_revenue_krw", label: "기존 앱 광고", format: formatLedgerKrw },
      { key: "cpx_revenue_krw", label: "CPX", format: formatLedgerKrw },
      { key: "tnk_revenue_krw", label: "TNK", format: formatLedgerKrw },
      { key: "google_ads_cost_krw", label: "Google Ads 지출", format: formatLedgerKrw },
      { key: "net_reward_points_krw", label: "포인트 순비용", format: formatLedgerKrw },
      { key: "guest_created_count", label: "게스트 생성", format: formatLedgerCount },
      { key: "actual_new_member_count", label: "실제 신규 회원", format: formatLedgerCount },
      { key: "drive_signup_count", label: "Drive 가입 수", format: formatLedgerCount },
      { key: "new_participants_first_ad", label: "첫 참여", format: formatLedgerCount },
      { key: "active_users", label: "활성 이용자", format: formatLedgerCount },
      { key: "giftcard_order_count_total", label: "기프티콘 완료", format: formatLedgerCount },
      { key: "giftcard_purchase_krw", label: "기프티콘 구매비", format: formatLedgerKrw },
      { key: "withdrawal_count_total", label: "출금 신청", format: formatLedgerCount },
    ],
  });
  const scroll = table.querySelector(".table-scroll");
  scroll.tabIndex = 0;
  scroll.setAttribute("role", "region");
  scroll.setAttribute("aria-label", "기존 월 원장 표");
  scroll.querySelector("table").classList.add("readable-ledger", "historical-ledger");
  historical.append(table);
  container.append(historical);
}

export const SECTION_RENDERERS = {
  profit: renderProfit,
  forecast: renderForecast,
  revenue: renderRevenue,
  spend: renderSpend,
  members: renderMembers,
  retention: renderRetention,
  "ad-efficiency": renderAdEfficiency,
  partners: renderPartners,
  referral: renderReferral,
  giftcards: renderGiftcards,
  "daily-ledger": renderLedger,
};

export function renderDashboard({ payload, selection, registeredRows = [], onPartnerViewChange, operationalMonth, verifiedRevenue, provisionalProfit, verifiedSpend }) {
  const country = payload.countries?.[selection.country];
  const month = country?.months?.[selection.month];
  const refreshedMembers = registeredRows.some((row) => row.registered);
  const registeredContext = { country, selection, month, rows:flatRows({days:registeredRows}), refreshedMembers };
  document.querySelectorAll("[data-section-body]").forEach((node) => node.replaceChildren());
  if (!month) {
    const missing = {
      profit:"선택 월 손익 미집계", revenue:"선택 월 전체 매출 미집계", spend:"선택 월 전체 지출 미집계",
      members:operationalMonth?"선택 월 가입·활성 회원 원장 미연결":"선택 월 회원·참여 미집계",
      "ad-efficiency":operationalMonth?null:"선택 월 광고 집계 미확인",
      partners:"선택 월 전체 제휴 원장 미집계", referral:"선택 월 친구초대 미집계",
      giftcards:"선택 월 기프티콘·환불 원장 미집계", "daily-ledger":"기존 월 원장은 아직 미집계입니다.",
    };
    for (const [id,renderer] of Object.entries(SECTION_RENDERERS)) {
      const target=document.querySelector(`#${id} [data-section-body]`);
      if (!target) continue;
      if (id==="forecast" || id==="retention") { renderer(target,{country,selection}); continue; }
      if (refreshedMembers && (id==="members" || id==="daily-ledger")) { renderer(target,registeredContext); continue; }
      if ((id === "revenue" && verifiedRevenue) || (id === "profit" && provisionalProfit) || (id === "spend" && verifiedSpend)) continue;
      if(missing[id]) target.append(element("p","monthly-missing",missing[id]));
    }
    return;
  }
  const rows = flatRows(month);
  const context = { payload, selection, country, month, rows, onPartnerViewChange };
  Object.entries(SECTION_RENDERERS).forEach(([sectionId, renderer]) => {
    const container = document.querySelector(`#${sectionId} [data-section-body]`);
    if (!container) return;
    if ((sectionId === "ad-efficiency" && !rows.some(row => Number.isFinite(row.adpopcorn_impression_count)))
      || (verifiedRevenue && sectionId === "revenue")
      || (verifiedSpend && sectionId === "spend")
      || (provisionalProfit && sectionId === "profit")) return;
    if (sectionId === "members" && document.querySelector("#monthly-participation .monthly-key")) {
      container.append(element("h3", null, "가입·활성 이용자"));
      renderMembers(container, refreshedMembers ? registeredContext : context);
      return;
    }
    renderer(container, refreshedMembers && (sectionId==="members" || sectionId==="daily-ledger") ? registeredContext : context);
  });
}
