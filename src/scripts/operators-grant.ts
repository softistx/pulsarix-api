// Makes an account an operator of the platform, or changes its role: the only way
// to the first owner. `bun run operators:grant --email
// <address> [--role owner|admin|viewer]` (docs/deployment.md).
import { operatorsGrant } from "@softistx/alxia-operators";
import { serverAuth } from "../config/auth";
import { closeDatabases } from "../config/db";
import { createPlatformOperators } from "../config/operators";

const auth = serverAuth();
const operators = createPlatformOperators({
  auth,
  // A grant restores nothing.
  restored: async () => {},
});
try {
  await operators.prepare();
  await operators.log.prepare();
  process.exitCode = await operatorsGrant(Bun.argv.slice(2), {
    operators,
    print: (line) => console.log(line),
  });
} finally {
  await closeDatabases();
}
