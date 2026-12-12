const ellipsis = '…';

export function fitRepositoryName(
  name: string,
  width: number,
  measure: (text: string) => number,
) {
  if (measure(name) <= width) return name;

  let best = measure(ellipsis) <= width ? ellipsis : '';
  let low = 1;
  let high = name.length - 1;
  while (low <= high) {
    const count = Math.floor((low + high) / 2);
    const half = Math.floor(count / 2);
    const middle = (prefix: number) =>
      name.slice(0, prefix) +
      ellipsis +
      name.slice(name.length - count + prefix);
    // Prefer the suffix for the extra character to distinguish shared prefixes,
    // but try the other balance if the glyphs at this end are too wide.
    const suffix = middle(half);
    if (measure(suffix) <= width) {
      best = suffix;
    } else if (count % 2 === 1) {
      const prefix = middle(half + 1);
      if (measure(prefix) <= width) {
        best = prefix;
      } else {
        high = count - 1;
        continue;
      }
    } else {
      high = count - 1;
      continue;
    }
    low = count + 1;
  }
  return best;
}
