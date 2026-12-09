"use strict";

require("dotenv").config();
const mongoose = require("mongoose");
const { clearLegacyProfilePhotos } = require("../server");

async function run() {
  const uri =
    process.env.MONGO_URI || "mongodb://127.0.0.1:27017/knowledge_quest";
  await mongoose.connect(uri);
  const result = await clearLegacyProfilePhotos();
  console.log(
    `Profile photo cleanup complete: ${result.executives} executives, ${result.faculty} faculty entries updated.`,
  );
}

run()
  .catch((error) => {
    console.error("Profile photo cleanup failed:", error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
