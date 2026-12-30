// The instructions an MCP client shows its model once, at the start: how to
// work the queue of the signed-in user's organisation with the three generic
// GraphQL tools. Short, English, kept beside the tools it describes.
export const instructions = `# pulsarix over MCP

Three tools reach the pulsarix GraphQL API as the signed-in user, in one organisation:
- \`graphql_schema\`: call it FIRST. With no input it lists the operations you may use; with \`search\` (a word) or \`types\` it prints their SDL. A name it does not show is not available to you.
- \`graphql_query\`: reads.
- \`graphql_mutate\`: writes. A token with the \`mcp:read\` scope alone cannot call it.

Everything is scoped to one organisation, chosen by the connector URL (\`/mcp?organization=<id>\`). \`myOrganisations\` lists the ids. Without one the API applies the account's default organisation; to work in another, ask the user which, then reconnect with it.

## Working the queue

1. Triage the intake: \`clientReports\` lists the requests reporters sent (\`clientReportCounts\` gives the numbers per state). Read one with \`clientReport\`; to see an attachment, read \`files { downloadUrl }\`, download that link (it needs no header and lasts 10 minutes) and open the image, or, without a shell, call \`report_file\` with \`reportId\` and \`fileId\` to get it as an image (\`size\` \`preview\` by default, \`full\` for detail); then make its ticket (\`createIssuesFromClientReport\`), decline it (\`declineClientReport\`) or answer the reporter (\`replyToClientReport\`).
2. Turn a request into work: \`createIssue\`, or \`createIssuesFromClientReport\`; \`linkClientReport\` attaches a request to an existing issue.
   Requests carry the form they were sent with (\`form { formId name processing }\`): filter by \`filter: { formIds, builtInForm, defaultTab }\`, and \`clientReportTabs\` gives a project's tabs with their counts. A request of a \`request\` form needs no ticket: \`acceptClientReportWithoutIssue\`, then \`completeClientReport\` once done.
3. Work the issues: \`issues\` and \`issue\` read them; \`updateIssue\` changes a title, text, assignee or priority, and with \`statusId\` its status in the same call; \`moveIssue\` changes the status and the place in the column (the statuses of its project come from \`projects\`); \`planIssues\` puts issues in a sprint.
4. Comment with \`addComment\`, with \`format: markdown\` when the text is formatted (\`comments\` reads the thread).
5. Time, when the organisation tracks it: \`logTime\` on a ticket, or \`startTimer\` and \`stopTimer\` (\`myTimer\` reads the running one); correct with \`updateTimeEntry\`. Read it with \`myWeek\`, \`timeEntries\`, \`timeSummary\` (totals per ticket) and \`timeCsv\`. Use these, not \`logIssueTime\`, \`startIssueTimer\` or \`stopIssueTimer\`, which write to the linked outside time app and are being retired.

Rules: read before you write, change one thing per call, and never invent an id: take it from a previous result. Account, sign-in, members, invitations and widget keys are not reachable over MCP. A refused call returns an error code with its reason: read it, do not retry the same call.`;
