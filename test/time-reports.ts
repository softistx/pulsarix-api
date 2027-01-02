// The operations of the reads of logged time, for their specs.
export const List = `query($filter: TimeFilter, $first: Int, $after: String) {
  timeEntries(filter: $filter, first: $first, after: $after) {
    nodes { id issueId accountId date durationSeconds }
    endCursor hasNextPage
  }
}`;
export const Summary = `query($filter: TimeFilter) {
  timeSummary(filter: $filter) {
    rows { issueId seconds entries issue { key } }
    totalSeconds totalEntries ticketCount truncated
  }
}`;
export const Groups = `query($filter: TimeFilter, $groupBy: TimeGroupBy!) {
  timeSummaryGroups(filter: $filter, groupBy: $groupBy) {
    groups {
      groupId person { id name } project { id key } seconds entries ticketCount
      rows { issueId seconds entries issue { key } }
      truncated
    }
    totalSeconds totalEntries ticketCount truncated
  }
}`;
export const Week = `query($date: Date!) {
  myWeek(date: $date) {
    from to totalSeconds
    days { date seconds }
    rows { issueId totalSeconds issue { title }
      days { date seconds entries { id version durationSeconds } } }
    suggestions { issueId }
  }
}`;
export const Csv = `query($filter: TimeFilter, $groupBy: TimeGroupBy) {
  timeCsv(filter: $filter, groupBy: $groupBy) { fileName content rowCount truncated }
}`;

export interface Page {
  timeEntries: {
    nodes: {
      id: string;
      issueId: string;
      accountId: string;
      date: string;
      durationSeconds: number;
    }[];
    endCursor: string | null;
    hasNextPage: boolean;
  };
}
export interface SummaryData {
  timeSummary: {
    rows: {
      issueId: string;
      seconds: number;
      entries: number;
      issue: { key: string } | null;
    }[];
    totalSeconds: number;
    totalEntries: number;
    ticketCount: number;
    truncated: boolean;
  };
}
export interface GroupsData {
  timeSummaryGroups: Omit<SummaryData["timeSummary"], "rows"> & {
    groups: {
      groupId: string;
      person: { id: string; name: string } | null;
      project: { id: string; key: string } | null;
      seconds: number;
      entries: number;
      ticketCount: number;
      rows: SummaryData["timeSummary"]["rows"];
      truncated: boolean;
    }[];
  };
}
export interface WeekData {
  myWeek: {
    from: string;
    to: string;
    totalSeconds: number;
    days: { date: string; seconds: number }[];
    rows: {
      issueId: string;
      totalSeconds: number;
      issue: { title: string } | null;
      days: {
        date: string;
        seconds: number;
        entries: { id: string; version: number; durationSeconds: number }[];
      }[];
    }[];
    suggestions: { issueId: string }[];
  };
}
export interface CsvData {
  timeCsv: {
    fileName: string;
    content: string;
    rowCount: number;
    truncated: boolean;
  };
}
