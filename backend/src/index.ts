import { env } from "./config/env.js";
import { createApp } from "./app.js";
import "./db/index.js";

const app = createApp();

app.listen(env.port, () => {
  console.log(`Backend listening on port ${env.port}`);
});
