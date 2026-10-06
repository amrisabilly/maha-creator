// Pure preview helpers, safe to import into browser components.
export function mergeFields(body: string, vars: Record<string, string>) {
  return body.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`);
}

/** Named fields follow the positional order in the approved Meta template. */
export function waParams(body: string, vars: Record<string, string>) {
  return [...body.matchAll(/\{\{(\w+)\}\}/g)].map(([, k]) => vars[k] || "-");
}
