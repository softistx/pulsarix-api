import { definePlugin } from "@softistx/graxia";
import { getOperationAST } from "graphql";

// Marks a mutation's context, so that the guards (core/access/guards.ts)
// refuse it in a suspended organisation. For /graphql and the MCP executor.
export const mutationMarker = definePlugin({
  name: "pulsarix-mutation-marker",
  onExecute: ({ args }) => {
    const operation = getOperationAST(args.document, args.operationName);
    if (operation?.operation !== "mutation") return;
    (args.contextValue as { mutating?: boolean }).mutating = true;
  },
});
