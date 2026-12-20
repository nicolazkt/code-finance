export function buildPeriodToolbarUrl({
  action,
  fromParam = "inicio",
  toParam = "fim",
  from,
  to,
  hiddenParams = [],
}: {
  action: string;
  fromParam?: string;
  toParam?: string;
  from: string;
  to: string;
  hiddenParams?: readonly [string, string][];
}) {
  const params = new URLSearchParams();
  for (const [key, value] of hiddenParams) {
    if (value !== "") params.set(key, value);
  }
  params.set(fromParam, from);
  params.set(toParam, to);
  const query = params.toString();
  return query ? `${action}?${query}` : action;
}
