import { createApp } from "./app.js";
import { createStudentStore } from "./store/studentStore.js";
import { config } from "./config.js";

const store = createStudentStore({
  dbPath: config.dbPath,
  seedPath: config.seedPath
});

// Fail fast: if the data cannot be loaded, do not start
await store.init();

const app = createApp({ store, clientOrigin: config.clientOrigin });

app.listen(config.port, () => {
  console.log("School API running at http://localhost:" + config.port);
});
