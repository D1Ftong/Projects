#!/usr/bin/env node
/**
 * Удаляет локальную SQLite и legacy JSON в каталоге данных API.
 * Использование: из apps/api — `npm run data:clear`
 * Каталог: API_DATA_DIR или ./data относительно cwd.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.resolve(__dirname, "..");

const dataDir = process.env.API_DATA_DIR
  ? path.resolve(process.env.API_DATA_DIR)
  : path.join(apiRoot, "data");

const toRemove = [
  path.join(dataDir, "messenger.db"),
  path.join(dataDir, "messenger.db-wal"),
  path.join(dataDir, "messenger.db-shm"),
  path.join(dataDir, "messenger-state.json"),
];

let removed = 0;
for (const p of toRemove) {
  try {
    fs.unlinkSync(p);
    console.log("removed", p);
    removed++;
  } catch (e) {
    if (/** @type {NodeJS.ErrnoException} */ (e).code !== "ENOENT") {
      console.error("failed", p, e);
      process.exitCode = 1;
    }
  }
}

if (removed === 0) {
  console.log("nothing to remove in", dataDir);
} else {
  console.log(`done (${removed} file(s))`);
}
