// A line of text cut to a width: between words, and inside a word wider than a
// line (a hash, a long name), so nothing runs off or is lost. A character is
// never cut in two.
export function wrapped(
  text: string,
  width: number,
  widthOf: (line: string) => number,
): string[] {
  const fits = (line: string) => widthOf(line) <= width;
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const joined = line ? `${line} ${word}` : word;
    if (fits(joined)) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const character of word) {
      if (line && !fits(line + character)) {
        lines.push(line);
        line = "";
      }
      line += character;
    }
  }
  return [...lines, line];
}
