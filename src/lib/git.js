import { spawn, spawnSync } from "node:child_process";
import { load, serverUrl } from "./config.js";
import { clean, spin, Stop } from "./ui.js";

const BASE = ["-c", "core.quotepath=off"];
const missing = () => new Stop("git is not installed", "Get it from https://git-scm.com/downloads, then open a new terminal");

function run(args, opts) {
  const r = spawnSync("git", [...BASE, ...args], { maxBuffer: 256 * 1024 * 1024, ...opts });
  if (r.error?.code === "ENOENT") throw missing();
  if (r.error) throw r.error;
  return r;
}

export function out(...args) {
  const r = run(args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return r.status === 0 ? r.stdout.replace(/\r?\n$/, "") : null;
}

export const show = (...args) => run(args, { stdio: "inherit" }).status ?? 1;

export function must(...args) {
  if (!show(...args)) return;
  let i = 0;
  while (args[i] === "-c" || args[i] === "-C") i += 2;
  throw new Stop(`git ${args[i] ?? ""} failed`);
}

const scope = () => `credential.${new URL(serverUrl()).origin}`;
const quote = (s) => `"${s.replace(/\\/g, "/")}"`;
export const withLogin = () => ["-c", `${scope()}.helper=`, "-c", `${scope()}.helper=!${quote(process.execPath)} ${quote(process.argv[1])} credential`];

const NOISE = /^(remote: )?(Enumerating|Counting|Compressing|Writing|Receiving|Resolving|Unpacking|Updating|Filtering|Delta compression|Total|Cloning into|From |To |POST |Everything up-to-date)|^ (\* |  \w+\.\.|\+ \w+\.\.)/;

export function transfer(label, ...args) {
  const spinner = spin(label);
  return new Promise((resolve, reject) => {
    const child = spawn("git", [...BASE, ...withLogin(), ...args], { stdio: ["inherit", "pipe", "pipe"], env: { ...process.env, LC_ALL: "C.UTF-8", GIT_TERMINAL_PROMPT: "0" } });
    let errors = "";
    child.stdout.resume();
    child.stderr.setEncoding("utf8").on("data", (chunk) => {
      errors += chunk;
      const step = [...chunk.matchAll(/(?:Writing|Receiving) objects:\s+(\d+)%[^\r\n]*?(?:, ([\d.]+ \w+))?(?= \||[\r\n]|$)/g)].at(-1);
      if (step) spinner.text(`${label}  ${step[1]}%${step[2] ? `  ${step[2]}` : ""}`);
    });
    child.on("error", (err) => { spinner.stop(); reject(err.code === "ENOENT" ? missing() : err); });
    child.on("close", (status) => {
      spinner.stop();
      resolve({ ok: status === 0, lines: errors.split(/[\r\n]+/).map((l) => clean(l).trimEnd()).filter((l) => l && !NOISE.test(l)) });
    });
  });
}

export function refusal(lines, fallback) {
  const all = lines.join("\n");
  const remote = lines.filter((l) => l.startsWith("remote:")).map((l) => l.slice(7).trim()).filter(Boolean);
  if (/Authentication failed|could not read (Username|Password)/.test(all)) return new Stop("Your sign-in is missing or has expired", "Run `dsrc login`, then try again");
  if (remote.length) return new Stop(remote[0].replace(/^✗ /, ""), remote.slice(1).join("\n"));
  if (/non-fast-forward|fetch first|stale info/.test(all)) return new Stop("The server has newer commits on this branch", "Run `dsrc pull` first, then push again");
  if (/Could not resolve host|Failed to connect|Connection (refused|timed out|reset)|Couldn't connect/i.test(all)) return new Stop(`Cannot reach ${serverUrl()}`, "Connect to the university network or its VPN, then try again");
  if (/would be overwritten by merge/.test(all)) {
    return new Stop("You have uncommitted changes in files that this update touches", [...lines.filter((l) => l.startsWith("\t")).map((l) => l.trim()), 'Run `dsrc commit -m "message"` first, then try again'].join("\n"));
  }
  return new Stop(fallback, lines.map((l) => l.replace(/^(fatal|error): /, "")).join("\n"));
}

export async function mustTransfer(label, fallback, ...args) {
  const { ok, lines } = await transfer(label, ...args);
  if (!ok) throw refusal(lines, fallback);
}

export function configure(dir) {
  const at = ["-C", dir, "config", "--local"];
  out(...at, "--unset-all", `${scope()}.helper`);
  must(...at, "--add", `${scope()}.helper`, "");
  must(...at, "--add", `${scope()}.helper`, "!dsrc credential");
  const { user } = load();
  if (user && !out("-C", dir, "config", "user.email")) {
    must(...at, "user.name", user.name);
    must(...at, "user.email", user.email);
  }
}

export function needRepo() {
  if (out("rev-parse", "--is-inside-work-tree") !== "true") throw new Stop("This folder is not a project yet", "Run `dsrc clone <code>` to download one, or `dsrc link <code>` to use this folder");
}

export function findLink() {
  const base = `${serverUrl()}/git/`;
  for (const l of (out("remote", "-v") ?? "").split("\n")) {
    const [remote, url] = l.split(/\s+/);
    if (url?.startsWith(base)) return { remote, code: url.slice(base.length).replace(/\.git$/, "") };
  }
  return null;
}

export function linked() {
  needRepo();
  const found = findLink();
  if (!found) throw new Stop("This folder is not linked to a project", "Run `dsrc link <code>`. Find the code with `dsrc projects`");
  return found;
}

export const currentBranch = () => out("symbolic-ref", "--short", "-q", "HEAD");

export function needBranch() {
  const b = currentBranch();
  if (!b) throw new Stop("You are not on a branch", "Run `dsrc switch -c <name>` to create one here");
  return b;
}

export const mainOf = (remote) => out("symbolic-ref", "--short", "-q", `refs/remotes/${remote}/HEAD`)?.slice(remote.length + 1) ?? "main";

export function changes(...args) {
  const text = out(...args, "--shortstat") ?? "", find = (re) => Number(re.exec(text)?.[1] ?? 0);
  return { files: find(/(\d+) files? changed/), added: find(/(\d+) insertion/), removed: find(/(\d+) deletion/) };
}
