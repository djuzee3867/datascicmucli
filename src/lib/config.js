import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export const DEFAULT_SERVER = "http://10.4.14.80:30006/projecttracker";

const dir = process.env.DSRC_CONFIG_DIR || (process.platform === "win32"
  ? path.join(process.env.APPDATA || path.join(homedir(), "AppData", "Roaming"), "dsrc")
  : path.join(process.env.XDG_CONFIG_HOME || path.join(homedir(), ".config"), "dsrc"));
const file = path.join(dir, "config.json");

export function load() {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return {}; }
}
export function save(config) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}`;
  writeFileSync(temp, JSON.stringify(config, null, 2), { mode: 0o600 });
  if (process.platform !== "win32") chmodSync(temp, 0o600);
  renameSync(temp, file);
}
export const forget = () => rmSync(file, { force: true });

export const serverUrl = () => (process.env.DSRC_SERVER || load().server || DEFAULT_SERVER).replace(/\/+$/, "");
