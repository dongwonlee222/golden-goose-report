import { adAggregate } from "./monthly-operations.js?v=20261211-summary-report";
import { formatKrw, formatUsd } from "./format.js?v=20261210-revenue-original";

const number = new Intl.NumberFormat("ko-KR");
const percent = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const shortDate = (date) => date?.slice(5).replace("-", "/");
const isAmount = Number.isFinite;
const money = (value) => isAmount(value) ? formatKrw(value) : "미집계";
const people = (value) => isAmount(value) ? number.format(value) + "명" : "미집계";
const rate = (value) => isAmount(value) ? percent.format(value) + "%" : "미집계";

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function sourceUsd(revenue) {
  if (!isAmount(revenue?.usd)) return "";
  return (revenue.hasWonSource ? "달러 원천분 " : "") + formatUsd(revenue.usd);
}

function metric(grid, label, value, date, original = "") {
  const item = element("div");
  item.append(element("span", label), element("strong", value));
  if (original) item.append(element("small", original, "monthly-original"));
  item.append(element("small", date));
  grid.append(item);
}

function summarySection(title, href) {
  const section = element("section", "", "summary-section");
  const heading = element("div", "", "summary-section-heading");
  heading.append(element("h3", title));
  if (href) {
    const link = element("a", "자세히", "monthly-inline-link");
    link.href = href;
    link.setAttribute("aria-label", title + " 자세히");
    heading.append(link);
  }
  section.append(heading);
  return section;
}

function summaryRows(section, rows) {
  const list = element("dl", "", "summary-rows");
  rows.forEach(([label, value, context = ""]) => {
    const row = element("div");
    const term = element("dt", label);
    if (context) term.append(element("small", context));
    row.append(term, element("dd", value));
    list.append(row);
  });
  section.append(list);
}

function coveragePeriod(days) {
  const first = shortDate(days[0].d);
  const last = shortDate(days.at(-1).d);
  const period = first === last ? first : `${first}~${last}`;
  return `${period} · ${days.length}일`;
}

function pointExpiryRow(rows) {
  const days = rows.filter(({ db }) => isAmount(db?.pointsEarned) && isAmount(db?.pointsExpired));
  const earned = days.reduce((sum, { db }) => sum + db.pointsEarned, 0);
  if (earned <= 0) return ["포인트 소멸률", "미집계"];
  const expired = days.reduce((sum, { db }) => sum + db.pointsExpired, 0);
  return ["포인트 소멸률", rate(expired / earned * 100), coveragePeriod(days) + " · 만료 ÷ 지급"];
}

export function summarizeNetworks(monthRows) {
  const maxRows = monthRows.filter((row) => row.max?.iv);
  const latest = maxRows.at(-1)?.date;
  if (!latest) return null;
  const start = new Date(Date.parse(latest + "T00:00:00Z") - 6 * 86400000).toISOString().slice(0, 10);
  const totals = new Map();
  const coverage = [];
  for (const row of maxRows.filter((row) => row.date >= start)) {
    const { impressions, networks } = row.max.iv;
    if (!networks || typeof networks !== "object") continue;
    const entries = Object.entries(networks);
    if (entries.some(([, count]) => !Number.isSafeInteger(count) || count < 0) ||
      entries.reduce((sum, [, count]) => sum + count, 0) !== impressions) continue;
    coverage.push(row.date);
    for (const [label, count] of entries) totals.set(label, (totals.get(label) ?? 0) + count);
  }
  const impressions = [...totals.values()].reduce((sum, count) => sum + count, 0);
  const ranked = [...totals].filter(([, count]) => count > 0)
    .sort(([aLabel, a], [bLabel, b]) => b - a || aLabel.localeCompare(bLabel));
  return { latest, start, coverage, impressions, ranked };
}

function renderNetworkSummary(section, media) {
  if (!media?.coverage.length) {
    section.append(element("p", "선택한 월에 확인된 MAX 전면 매체 실적이 없습니다.", "monthly-status"));
    return;
  }
  const { start, latest, coverage, impressions, ranked } = media;
  const first = coverage[0];
  const last = coverage.at(-1);
  const consecutive = (Date.parse(last) - Date.parse(first)) / 86400000 + 1 === coverage.length;
  const dates = consecutive ? `${shortDate(first)}~${shortDate(last)}` : coverage.map(shortDate).join(", ");
  section.append(element("p", `MAX 전면 · 최근 7일 범위 ${shortDate(start)}~${shortDate(latest)}`, "summary-note"));
  section.append(element("p", `실제 집계 ${dates} · ${coverage.length}일 · ${number.format(impressions)}회`, "summary-note"));
  if (!impressions) return;
  const list = element("ol", "", "summary-networks");
  const top = ranked.slice(0, 5);
  if (ranked.length > top.length) top.push(["그 외 매체 합계", ranked.slice(top.length).reduce((sum, [, count]) => sum + count, 0)]);
  for (const [label, count] of top) {
    const share = count / impressions * 100;
    const item = element("li");
    const bar = element("span", "", "network-track");
    const fill = element("span");
    fill.style.width = share + "%";
    bar.setAttribute("aria-hidden", "true");
    bar.append(fill);
    item.append(element("strong", label), bar, element("span", `${rate(share)} · ${number.format(count)}회`, "summary-network-value"));
    list.append(item);
  }
  const google = ranked.find(([label]) => label === "Google Bidding")?.[1] ?? 0;
  const split = element("p", `Google Bidding ${rate(google / impressions * 100)} · 그 외 ${rate((impressions - google) / impressions * 100)}`, "summary-note");
  const link = element("a", "광고 매체 탭에서 자세히 보기", "monthly-inline-link");
  link.href = "#network-mix";
  section.append(list, split, link);
}

export function renderMonthlySummary(container, rows, selection, historical, coverage, registeredRows = [], historicalEstimate) {
  container.replaceChildren();
  const month = Number(selection.month?.slice(5));
  const title = element("h2", month ? `${month}월 운영 요약` : "월간 운영 요약");
  const headline = element("div", "", "monthly-key summary-headline");
  const provisional = coverage.provisional;
  const history = historical?.summary;
  const estimate = !coverage.totalRevenue && !isAmount(history?.revenueKrw) && historicalEstimate?.revenue > 0
    ? historicalEstimate : null;
  const historicalRevenue = history?.revenueKrw ?? (estimate ? null : history?.knownRevenueKrw);
  const historicalSpend = coverage.actualSpend ?? history?.operatingSpendKrw ?? history?.knownOperatingSpendKrw;
  const monthlyCostTotal = (coverage.monthlyCosts ?? []).reduce((total, [, amount]) => total + amount, 0);
  const originalProfit = history?.knownOperatingProfitKrw;
  const historicalProfit = coverage.finalProfit ??
    (historicalRevenue && isAmount(originalProfit) ? originalProfit - monthlyCostTotal : null);
  const historicalBasis = historical?.days?.at(-1)?.date;
  const from = shortDate(provisional?.from ?? historical?.days?.[0]?.date);
  const through = shortDate(provisional?.through ?? historicalBasis);
  const basis = from && through ? `${from}~${through} · ${provisional ? "확인분" : "월 원장"}` : "집계 기간 미확인";
  const profit = provisional?.profit ?? historicalProfit;
  const leadRevenue = provisional?.revenue.krw ?? historicalRevenue ?? coverage.totalRevenue?.krw ?? estimate?.revenue;
  const leadSpend = provisional?.spend ?? historicalSpend ?? coverage.actualSpend;
  const confirmed = isAmount(coverage.finalProfit);
  metric(headline, confirmed ? "확정 손익" : "잠정 손익", money(profit), basis);
  metric(headline, estimate ? "매출 추정" : "확인 매출", money(leadRevenue),
    estimate ? "과거 일본 노출·제휴 대사" : basis === "집계 기간 미확인" && coverage.lastRevenue ? shortDate(coverage.lastRevenue) + "까지" : basis,
    sourceUsd(provisional?.revenue ?? (historicalRevenue == null ? coverage.totalRevenue : null)));
  metric(headline, "확인 지출", money(leadSpend), basis);
  container.append(title, headline);
  if (!provisional && coverage.adsRange && historicalBasis) {
    container.append(element("p","상단 손익은 기존 월 원장 기준입니다. 확인한 황금거위 캠페인 광고비는 아래 지출 구성과 일별 원장에 표시합니다.", "summary-note"));
  }
  if (provisional?.missingCosts.length) {
    container.append(element("p", "미집계 또는 부분 집계 지출 · " + provisional.missingCosts.join(", "), "summary-note"));
  }

  const sections = element("div", "", "summary-sections");
  const sales = summarySection("매출 구성", "#revenue");
  const observedSourceTotals = coverage.sourceTotals.filter(({ total }) => total);
  if (coverage.totalRevenue) {
    sales.append(element("p", `광고·제휴 확인 매출 ${money(coverage.totalRevenue.krw)} · ${shortDate(coverage.lastRevenue)}까지`, "summary-note"));
  }
  if (coverage.googleBid) {
    const b=coverage.googleBid;
    summaryRows(sales,[["Google Bidding",money(b.total.krw),sourceUsd(b.total)+" · "+shortDate(b.from)+"~"+shortDate(b.to)+" · MAX 내 구글 광고"]]);
  }
  if (estimate) {
    sales.append(element("p", "과거 추정 매출 " + money(estimate.revenue) + " · 이전 AdMob 일본 노출 포함", "summary-note"));
    summaryRows(sales, [["AdMob 일본 노출", estimate.admob], ["애드조 일본", estimate.adjoe], ["CPX 일본", estimate.cpx]]
      .filter(([, value]) => value > 0).map(([label, value]) => [label, money(value)]));
    const link = element("a", "일본 누적 수익 근거", "monthly-inline-link");
    link.href = "./?country=JP&view=legacy-jp";
    sales.append(link);
  } else {
    summaryRows(sales, observedSourceTotals.length ? observedSourceTotals.map(({ label, total, dates }) =>
      [label, money(total.krw), [sourceUsd(total), shortDate(dates.at(-1)?.d) + "까지"].filter(Boolean).join(" · ")])
      : [["월 원장 매출", money(historicalRevenue)]]);
  }

  const spending = summarySection("지출 구성", "#spend");
  const spendingDays = coverage.rows.filter((row) => row.costs.length);
  const costs = new Map();
  for (const { d: date, costs: dailyCosts } of spendingDays) {
    for (const [label, amount] of dailyCosts) {
      const total = costs.get(label)?.total ?? 0;
      costs.set(label, { total: total + amount, through: date });
    }
  }
  if (spendingDays.length) {
    spending.append(element("p", "지출 집계 기간 " + coveragePeriod(spendingDays), "summary-note"));
  }
  summaryRows(spending, costs.size ? [...costs].sort(([, a], [, b]) => b.total - a.total)
    .flatMap(([label, { total, through }]) => {
      const cost = [label, money(total), `${shortDate(through)}까지`];
      return label === "포인트 순비용" ? [pointExpiryRow(coverage.rows), cost] : [cost];
    })
    : [["월 원장 지출", money(historicalSpend)]]);

  const networks = summarizeNetworks(rows);
  const leading = networks?.ranked[0];
  const topNames = leading ? networks.ranked.filter(([, count]) => count === leading[1]).map(([label]) => label) : [];
  const ads = summarySection("광고 성과", "#ad-efficiency");
  const max = adAggregate(rows, "max", "iv");
  const direct = adAggregate(rows, "admob", "iv");
  const headlineAd = max.days ? max : direct;
  const adContext = headlineAd.days ? `${max.days ? "MAX" : "직접 AdMob"} · ${shortDate(headlineAd.first)}~${shortDate(headlineAd.last)}` : "";
  const requested = rows.flatMap((row) => row.max?.iv?.requests > 0 ? [row.max.iv] : []);
  const requestTotal = requested.reduce((sum, row) => sum + row.requests, 0);
  const responseRatio = requestTotal ? requested.reduce((sum, row) => sum + row.impressions, 0) / requestTotal * 100 : null;
  summaryRows(ads, [
    ["전면 eCPM", isAmount(headlineAd.ecpm) ? formatUsd(headlineAd.ecpm) : "미집계", adContext],
    ["전면 노출", headlineAd.days ? number.format(headlineAd.count) + "회" : "미집계", adContext],
    ["MAX 전면 요청 대비 노출률", rate(responseRatio), requested.length ? `요청이 확인된 ${requested.length}일` : ""],
    ...(leading ? [["최다 노출 매체", topNames.join(" · "), `최근 7일 범위 · ${topNames.length > 1 ? "각 " : ""}${rate(leading[1] / networks.impressions * 100)}`]] : []),
  ]);

  const members = summarySection("회원·참여", "#members");
  const participation = rows.filter((row) => isAmount(row.participation?.participants)).at(-1);
  const dailyHistory = registeredRows.length ? registeredRows : historical?.days ?? [];
  const throughSignup = dailyHistory.filter((day) => isAmount(day.metrics?.actual_new_member_count)).at(-1)?.date;
  const sumMember = (key) => {
    const values = dailyHistory.map((day) => day.metrics?.[key]).filter(isAmount);
    return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
  };
  const retention = historical?.retention?.events?.all_participation?.cumulativeRepeat?.["30"];
  summaryRows(members, [
    ["최근 일 참여자", people(participation?.participation?.participants), shortDate(participation?.date)],
    ["최근 일 첫 참여자", people(participation?.participation?.first), shortDate(participation?.date)],
    ["신규 가입", people(sumMember("actual_new_member_count")), throughSignup ? shortDate(throughSignup) + "까지 · 회원 원장" : ""],
    ["30일 내 재참여율", retention?.state === "observing" ? "관찰 중" : rate(retention?.ratePct),
      retention?.state === "complete" && historical?.retention?.anchorDate ? shortDate(historical.retention.anchorDate) + " 기준" : ""],
  ]);

  const media = summarySection("MAX에서 실제 노출된 매체");
  media.classList.add("summary-media");
  renderNetworkSummary(media, networks);
  sections.append(sales, spending, ads, members, media);
  container.append(sections);
}
