import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDefaultData } from "./defaultData.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, "../../data");
const storeFile = path.join(dataDir, "store.json");

function ensureStore() {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  if (!fs.existsSync(storeFile)) {
    fs.writeFileSync(storeFile, JSON.stringify(createDefaultData(), null, 2));
  }
}

export function readStore() {
  ensureStore();
  return JSON.parse(fs.readFileSync(storeFile, "utf8"));
}

export function writeStore(data) {
  ensureStore();
  fs.writeFileSync(storeFile, JSON.stringify(data, null, 2));
}

export function updateStore(updater) {
  const state = readStore();
  const result = updater(state) ?? state;
  writeStore(state);
  return result;
}
