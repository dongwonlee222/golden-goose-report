const memberFields = ["guest_created_count", "actual_new_member_count", "new_participants_first_ad"];
const registeredFields = [
  "guest_created_count",
  "actual_new_member_count", "drive_signup_count", "active_users", "new_participants_first_ad",
  "withdrawal_count_total", "giftcard_order_count_total", "giftcard_purchase_krw", "net_reward_points_krw",
];

export function registeredLedgerRows(historical, dataset, { country, month }) {
  const rows = new Map((historical?.days ?? []).map((row) => [row.date, row]));
  if (dataset?.version !== 1 || !month) return [...rows.values()];
  const records = dataset.countries?.[country] ?? {};
  for (const [date, fields] of Object.entries(records)) {
    if (!date.startsWith(month + "-")) continue;
    const current = rows.get(date);
    const metrics = { ...current?.metrics };
    const add = registeredFields.filter((field) => (!Number.isFinite(metrics[field]) || (fields.member_ledger_verified === true && memberFields.includes(field)))
      && Number.isFinite(fields[field]) && (fields[field] >= 0 || field === "net_reward_points_krw"));
    if (!add.length) continue;
    for (const field of add) metrics[field] = fields[field];
    rows.set(date, { ...current, date, metrics, registered:true });
  }
  return [...rows.values()].sort((first, second) => first.date.localeCompare(second.date));
}
