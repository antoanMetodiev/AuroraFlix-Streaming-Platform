/**
 * Worker "aurora-failover" (deploy/failover/wrangler.jsonc). Logic and tests
 * are in failover.ts / lib/failover.test.ts. Logs: npx wrangler tail aurora-failover
 */
import { run, type Env } from "./failover.ts";

export default {
  async scheduled(_controller: unknown, env: Env): Promise<void> {
    const { log } = await run(env);
    console.log(log);
  },
};
