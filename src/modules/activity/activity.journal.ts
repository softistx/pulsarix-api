import { realtime } from "../../config/redis";
import {
  type AfterCommit,
  runAfterCommit,
} from "../../core/shared/after-commit";
import { registerCommentChange } from "../comments/public";
import { type IssueChange, registerIssueChange } from "../issues/public";
import type { ActivityDocument } from "./activity.model";
import {
  type ActivityRecorded,
  activitiesRecorded,
  activityRecorded,
} from "./activity.usage";
import { eventOf } from "./activity.utils";
import { journalOnIssue, recordActivities, recordActivity } from "./services";

const entryOf = ({ issue, actorId, verb, changes }: IssueChange) => ({
  projectId: issue.projectId,
  issueId: issue._id,
  issueKey: issue.key,
  actorId,
  verb,
  changes,
});

const recordedOf = (
  { issue, organisationId, changes }: IssueChange,
  activity: ActivityDocument,
): ActivityRecorded => ({
  activity,
  organisationId,
  issue,
  comment: null,
  changes,
});

// To the board and to the issue's topic.
function publishing({
  organisationId,
  issue,
  activity,
}: ActivityRecorded): AfterCommit {
  const event = eventOf(organisationId, activity, {
    statusId: issue.statusId.toHexString(),
    rank: issue.rank,
    parentId: issue.parentId?.toHexString() ?? null,
  });
  return async () => {
    await Promise.all([
      realtime.channels.projectBoard.publish(event),
      realtime.channels.issueChanged.publish(event),
    ]);
  };
}

// An issue's change is journalled inside the writing transaction and
// published once it has committed. Each piece then fails alone: a lost publish
// does not skip the notifications.
registerIssueChange(
  async (mongo, change) => {
    const activity = await recordActivity(mongo, entryOf(change));
    const recorded = recordedOf(change, activity);
    const downstream = await activityRecorded(mongo, recorded);
    const publish = publishing(recorded);
    return () => runAfterCommit([publish, ...downstream]);
  },
  async (mongo, changes) => {
    const rows = await recordActivities(mongo, changes.map(entryOf));
    const recorded = changes.map((change, index) =>
      recordedOf(change, rows[index] as ActivityDocument),
    );
    const downstream = await activitiesRecorded(mongo, recorded);
    return [...recorded.map(publishing), ...downstream];
  },
);

// A comment is journalled on its issue, and published to the issue's topic
// only (the board shows no comments).
registerCommentChange(
  async (mongo, { comment, actorId, organisationId, verb }) => {
    const issue = await mongo.db.issues.findById(comment.issueId);
    // The issue is going in the same transaction: its own deletion is journalled.
    if (!issue) return undefined;
    return journalOnIssue(mongo, {
      issue,
      organisationId,
      actorId,
      verb,
      comment,
    });
  },
);
