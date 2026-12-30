import { createApp } from "./app.js";
import { config } from "./config.js";
import { ensureCmsDefaults } from "./lib/cms.js";

const app = createApp();

ensureCmsDefaults()
  .catch((error) => {
    console.error("Could not prepare public language defaults", error);
  })
  .finally(() => {
    app.listen(config.port, "0.0.0.0", () => {
      console.log(`GBTF API listening on port ${config.port}`);
    });
  });
