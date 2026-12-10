const reports = [
  { id: "monthly", title: "월간 운영", path: "./" },
  { id: "ads", title: "광고 운영", path: "./japan-ad-operations/" },
  { id: "comparison", title: "일본 전면 광고 전환 비교", path: "./japan-ad-comparison/" },
  { id: "japan-revenue", title: "일본 누적 수익", path: "./", fixedCountry: "JP", view: "legacy-jp" },
];

const reportRoot = new URL("../", import.meta.url);

export function reportLinks(location, page, root = reportRoot) {
  const fixedCountry = page === "comparison" ? "JP" : "KR";
  const country = location.searchParams.get("country") ?? fixedCountry;
  const legacy = page === "monthly" && country === "JP"
    && (location.searchParams.get("view") === "legacy-jp" || location.hash === "#jp-reconciled");
  return reports.map(report => {
    const link = new URL(report.path, root);
    if (report.id !== "comparison") link.searchParams.set("country", report.fixedCountry ?? (country === "JP" ? "JP" : "KR"));
    if (report.view) link.searchParams.set("view", report.view);
    return {...report, href: link.href, current: report.id === (legacy ? "japan-revenue" : page)};
  });
}

const menu = typeof document === "undefined" ? null : document.querySelector("[data-report-navigation]");
if (menu) {
  const summary = menu.querySelector("summary");
  const list = menu.querySelector("ul");

  function updateLinks() {
    const links = reportLinks(new URL(window.location.href), menu.dataset.reportNavigation);
    list.replaceChildren(...links.map(report => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = report.href;
      link.textContent = report.title;
      if (report.current) link.setAttribute("aria-current", "page");
      item.append(link);
      return item;
    }));
  }

  updateLinks();
  summary.addEventListener("click", updateLinks);
  menu.addEventListener("keydown", event => {
    if (event.key === "Escape" && menu.open) {
      menu.open = false;
      summary.focus();
    }
  });
}
