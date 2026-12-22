// The total of some counts.
export const sumOf = (counts: Iterable<number>) =>
  [...counts].reduce((total, n) => total + n, 0);
