// Minimal query engine mirroring the Paseo client semantics used by the plugin:
// where / orderBy ("name" | [field, dir] | comparator) / groupBy (string | {key,title}).
export type Ref = { kind: string; hostId: string; id: string; key: string };

export function runQuery<T>(items: readonly T[], query: any): any {
  let out = items.filter(query?.where ?? (() => true));
  const orderBy = query?.orderBy;
  if (orderBy === "name") {
    out = [...out].sort((a, b) => String(a.name).localeCompare(String(b.name)));
  } else if (Array.isArray(orderBy)) {
    const [field, dir] = orderBy;
    out = [...out].sort((a: any, b: any) => {
      const av = String(a[field] ?? "");
      const bv = String(b[field] ?? "");
      return dir === "desc" ? bv.localeCompare(av) : av.localeCompare(bv);
    });
  } else if (typeof orderBy === "function") {
    out = [...out].sort(orderBy);
  }
  const groupBy = query?.groupBy;
  if (!groupBy) return out.map((item: any) => item.ref);
  const groups = new Map<string, { key: string; title: string | null; color: string | null; items: Ref[] }>();
  for (const item of out as any[]) {
    const produced = groupBy(item);
    for (const entry of [].concat(produced)) {
      const key = typeof entry === "string" ? entry : entry.key;
      const title = typeof entry === "string" ? null : entry.title ?? null;
      if (!groups.has(key)) groups.set(key, { key, title, color: null, items: [] });
      groups.get(key)!.items.push(item.ref);
    }
  }
  return [...groups.values()];
}
