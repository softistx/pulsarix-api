import { say } from "../../../i18n/say";
import { issuesByIds, splitIssueKey } from "../../issues/public";
import { labelsByIds } from "../../projects/public";
import type { TimeEntryDocument } from "../time-tracking.model";
import {
  entryMatch,
  type TimeFilter,
  type TimeViewer,
} from "../time-tracking.search";
import {
  csvFileName,
  csvText,
  decimalHours,
  inGroupOrder,
  labelNames,
} from "../time-tracking.utils";
import { groupOrder, type TimeGroupBy } from "./time-groups.service";
import type { TimeTrackingMongo } from "./time-tracking.service";

// The most entries one file holds: the newest are kept.
export const MAX_CSV_ROWS = 5000;

export interface TimeCsvView {
  fileName: string;
  content: string;
  rowCount: number;
  truncated: boolean;
}

// The display name of each of these accounts.
export type NamesOf = (accountIds: string[]) => Promise<Map<string, string>>;

const COLUMNS = [
  "date",
  "project",
  "ticket",
  "title",
  "labels",
  "person",
  "hours",
  "note",
  "source",
];

export class TimeExportService {
  constructor(
    private readonly mongo: TimeTrackingMongo,
    private readonly viewer: TimeViewer,
    private readonly namesOf: NamesOf,
  ) {}

  // The entries of the filter as a CSV file, worded in `locale`; `groupBy`
  // only orders the lines.
  async csv(
    filter: TimeFilter | null | undefined,
    locale: string,
    groupBy?: TimeGroupBy | null,
  ): Promise<TimeCsvView> {
    const match = await entryMatch(this.mongo, this.viewer, filter ?? {});
    const found = await this.mongo.db.timeEntries.findMany({
      filter: match as never,
      sort: { date: -1, _id: -1 },
      limit: MAX_CSV_ROWS + 1,
    });
    const newest = found.slice(0, MAX_CSV_ROWS);
    const entries = groupBy
      ? await this.grouped(newest, match, groupBy)
      : newest;
    const word = (key: string) => say(`time.csv.${key}`, locale);
    const rows = await this.rows(entries, word, say("notice.someone", locale));
    return {
      fileName: csvFileName(word("file"), filter?.from, filter?.to),
      content: csvText([COLUMNS.map(word), ...rows]),
      rowCount: entries.length,
      truncated: found.length > entries.length,
    };
  }

  // The kept entries, one person or project after the other, in the order of
  // the summary; the newest stay first within each.
  private async grouped(
    entries: TimeEntryDocument[],
    match: Record<string, unknown>,
    groupBy: TimeGroupBy,
  ) {
    const order = await groupOrder(this.mongo, match, groupBy);
    return inGroupOrder(entries, order, (entry) =>
      groupBy === "person" ? entry.accountId : entry.projectId.toHexString(),
    );
  }

  private async rows(
    entries: TimeEntryDocument[],
    word: (key: string) => string,
    someone: string,
  ): Promise<string[][]> {
    const issueIds = new Map(
      entries.map((entry) => [entry.issueId.toHexString(), entry.issueId]),
    );
    const found = await issuesByIds(this.mongo, [...issueIds.values()]);
    const issues = new Map(found.map((issue) => [issue.id, issue]));
    const labels = await labelsByIds(
      this.mongo,
      found.flatMap((issue) => issue.labelIds),
    );
    const names = await this.namesOf([
      ...new Set(entries.map((entry) => entry.accountId)),
    ]);
    return entries.map((entry) => {
      const issue = issues.get(entry.issueId.toHexString());
      const key = issue?.key ?? "";
      return [
        entry.date,
        splitIssueKey(key)?.projectKey ?? "",
        key,
        issue?.title ?? "",
        labelNames(labels, issue?.labelIds ?? []),
        names.get(entry.accountId) || someone,
        decimalHours(entry.durationSeconds),
        entry.note ?? "",
        word(entry.source),
      ];
    });
  }
}
