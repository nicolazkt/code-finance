import type { Widget } from "./experience";

const preferredWidth: Record<Widget, number> = {
  wealth: 6,
  health: 6,
  cash: 7,
  categories: 5,
  history: 7,
  recent: 5,
  attention: 12,
  budgets: 6,
  goals: 6,
};

const spanClassByCols: Record<number, string> = {
  5: "xl:col-span-5",
  6: "xl:col-span-6",
  7: "xl:col-span-7",
  12: "xl:col-span-12",
};

/**
 * Computes responsive 12-column Bento Grid spans for the active widget list,
 * pairing complementary adjacent widgets and expanding orphan widgets to full
 * width so hiding or reordering never leaves empty holes.
 */
export function computeBentoSpans(
  widgets: readonly Widget[],
): Record<Widget, string> {
  const result = {} as Record<Widget, string>;
  let i = 0;

  while (i < widgets.length) {
    const current = widgets[i];
    const currentCols = preferredWidth[current];

    if (currentCols === 12 || i + 1 >= widgets.length) {
      result[current] = spanClassByCols[12];
      i += 1;
      continue;
    }

    const next = widgets[i + 1];
    const nextCols = preferredWidth[next];

    if (currentCols + nextCols === 12) {
      result[current] = spanClassByCols[currentCols];
      result[next] = spanClassByCols[nextCols];
      i += 2;
      continue;
    }

    if (currentCols < 12 && nextCols < 12) {
      result[current] = spanClassByCols[6];
      result[next] = spanClassByCols[6];
      i += 2;
      continue;
    }

    result[current] = spanClassByCols[12];
    i += 1;
  }

  return result;
}
