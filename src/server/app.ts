import { loadConfig } from "./config.ts";
import { createApp } from "./create-app.ts";

const config = loadConfig();
const app = createApp(config);
app.listen(config.port, config.host, (error?: Error) => {
  if (error) throw new Error(`Could not listen on ${config.host}:${config.port}: ${error.message}`, { cause: error });
  console.log(`listening on http://${config.host}:${config.port}`);
});
