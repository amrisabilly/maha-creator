/** person_id → display name of the tier on their most recent order ({{tier}}). */
export function latestTierByPerson(
  orders: { id: string; person_id: string; purchased_at: string }[],
  tickets: { order_id: string; tier_id: string | null }[],
  tiers: { id: string; display_name: string }[],
) {
  const tierName = new Map(tiers.map((t) => [t.id, t.display_name]));
  const tierOfOrder = new Map<string, string>();
  for (const t of tickets) {
    const name = t.tier_id ? tierName.get(t.tier_id) : undefined;
    if (name && !tierOfOrder.has(t.order_id)) tierOfOrder.set(t.order_id, name);
  }

  const out = new Map<string, string>();
  const newestFirst = [...orders].sort((a, b) => Date.parse(b.purchased_at) - Date.parse(a.purchased_at));
  for (const o of newestFirst) {
    const name = tierOfOrder.get(o.id);
    if (name && !out.has(o.person_id)) out.set(o.person_id, name);
  }
  return out;
}
