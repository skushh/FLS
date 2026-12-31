import { serve } from "@hono/node-server";

import { createApp } from "./app";
import { env } from "./env";
import { checkMailer } from "./lib/mailer";
import { startOverdueWatcher } from "./modules/loans/service";

const app = createApp();

serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`FLS API listening on http://localhost:${info.port}`);
  void checkMailer();
  startOverdueWatcher();
});
