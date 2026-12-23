// Calendar days in an IANA time zone, for what "today" means to an
// organisation (its `timeZone`), not to the server.

// Milliseconds in a day (UTC calendar arithmetic only).
export const MS_PER_DAY = 86_400_000;

const formats = new Map<string, Intl.DateTimeFormat>();

function formatOf(timeZone: string) {
  let format = formats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formats.set(timeZone, format);
  }
  return format;
}

// The wall clock of `instant` in `timeZone`, read as if it were UTC.
function wallClockAsUtc(timeZone: string, instant: number): number {
  const part = new Map<string, number>();
  for (const { type, value } of formatOf(timeZone).formatToParts(instant)) {
    part.set(type, Number(value));
  }
  const at = (type: string) => part.get(type) ?? 0;
  return Date.UTC(
    at("year"),
    at("month") - 1,
    at("day"),
    at("hour"),
    at("minute"),
    at("second"),
  );
}

// How far the zone is ahead of UTC at `instant`, in milliseconds.
const offsetAt = (timeZone: string, instant: number) =>
  wallClockAsUtc(timeZone, instant) - Math.floor(instant / 1000) * 1000;

// The day `now` falls in, in `timeZone`, as `YYYY-MM-DD`.
export function dayIn(timeZone: string, now: Date): string {
  return new Date(wallClockAsUtc(timeZone, now.getTime()))
    .toISOString()
    .slice(0, 10);
}

// The instant the day `now` falls in began in `timeZone`: its local midnight.
// The offset is read twice, since the one at `now` may differ from the one at
// midnight when the clocks changed in between.
export function startOfDayIn(timeZone: string, now: Date): Date {
  const local = Date.parse(`${dayIn(timeZone, now)}T00:00:00Z`);
  const first = local - offsetAt(timeZone, now.getTime());
  return new Date(local - offsetAt(timeZone, first));
}

// The instant the `YYYY-MM-DD` day began in `timeZone`: its local midnight.
export function startOfDay(timeZone: string, day: string): Date {
  const local = Date.parse(`${day}T00:00:00Z`);
  const first = local - offsetAt(timeZone, local);
  return new Date(local - offsetAt(timeZone, first));
}

// The instant showing, `n` days later in `timeZone`, the wall-clock time that
// `from` shows there, however long those days lasted. A time shown twice (the
// clocks went back) takes the first one; a time skipped (they went forward)
// moves past the gap.
export function addDaysIn(timeZone: string, from: Date, n: number): Date {
  const local =
    wallClockAsUtc(timeZone, from.getTime()) +
    from.getUTCMilliseconds() +
    n * MS_PER_DAY;
  // The offsets in force a day before and a day after: the two around a change.
  const before = local - offsetAt(timeZone, local - MS_PER_DAY);
  const after = local - offsetAt(timeZone, local + MS_PER_DAY);
  const shows = (instant: number) =>
    instant + offsetAt(timeZone, instant) === local;
  return new Date(!shows(before) && shows(after) ? after : before);
}

// The day `n` days after (or before, when negative) a `YYYY-MM-DD` day.
export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * MS_PER_DAY)
    .toISOString()
    .slice(0, 10);
}

// The whole days from `from` to `to`, both `YYYY-MM-DD` (negative when `to`
// comes first).
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      MS_PER_DAY,
  );
}

// The earlier and the later of two `YYYY-MM-DD` days (they sort as text).
export const earlierDay = (a: string, b: string) => [a, b].sort()[0] as string;
export const laterDay = (a: string, b: string) => [a, b].sort()[1] as string;
