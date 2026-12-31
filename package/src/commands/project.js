import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { get } from "../lib/api.js";
import { parse } from "../lib/args.js";
import { openBrowser } from "../lib/browser.js";
import { serverUrl } from "../lib/config.js";
import { configure, linked, must, mustTransfer, out } from "../lib/git.js";
import { choose, interactive } from "../lib/prompt.js";
import { blue, bold, brand, clean, dim, done, gap, green, heading, meter, next, note, plain, say, SIGN, Stop, table, yellow } from "../lib/ui.js";

const STATUS = {
  PROPOSED: ["Waiting for advisor", yellow], ACTIVE: ["Active", green], ON_HOLD: ["On hold", dim], COMPLETED: ["Completed", brand], CANCELLED: ["Cancelled", dim],
};
const ROLE = { LEAD: "Lead", MEMBER: "Member", ADVISOR: "Advisor", CO_ADVISOR: "Co-advisor" };

async function projects() {
  const list = await get("projects", "Loading projects");
  if (!list.length) return note("You have no projects yet. Create one on the website");
  gap();
  heading("Your projects", String(list.length));
  gap();
  table(["CODE", "TITLE", "STATUS", "PROGRESS", "ROLE"], list.map((p) => {
    const [status, by] = STATUS[p.status] ?? [clean(p.status), plain];
    return [[p.code, bold], clean(p.title), [`${SIGN.dot} ${status}`, by], meter(p.progress), [ROLE[p.role] ?? clean(p.role), dim]];
  }), [1]);
  gap();
}

const project = (code) => get(`projects/${encodeURIComponent(code)}`, `Looking up ${code}`);

async function pickProject(question, example) {
  const list = interactive() ? await get("projects", "Loading projects") : [];
  if (!list.length) throw new Stop("Add a project code", `For example \`${example}\`. Find the code with \`dsrc projects\``);
  return choose(question, list.map((p) => ({ label: p.code, detail: p.title, value: p.code })));
}

const IGNORE = `# Python
__pycache__/
*.py[cod]
.venv/
venv/
.ipynb_checkpoints/

# Node
node_modules/

# Secrets and local files
.env
.env.*
!.env.example
.DS_Store
Thumbs.db

# Large data and models (remove a line to keep those files in the repo)
*.zip
*.tar.gz
*.h5
*.pt
*.pth
*.ckpt
*.safetensors
`;

async function clone(args) {
  const { rest: [given, dir] } = parse(args, {});
  const p = await project(given ?? await pickProject("Which project do you want to download?", "dsrc clone P69-001")), target = dir ?? p.code;
  if (existsSync(path.join(target, ".git"))) throw new Stop(`${target} already has a repository`, "Open that folder and run `dsrc pull` to update it");
  await mustTransfer(`Downloading ${p.code}`, `Could not download ${p.code}`, "clone", "--progress", "--", p.git, target);
  configure(target);
  const empty = !out("-C", target, "rev-parse", "-q", "--verify", "HEAD");
  if (empty && !existsSync(path.join(target, ".gitignore"))) writeFileSync(path.join(target, ".gitignore"), IGNORE);
  done(`Downloaded ${bold(p.code)} to ${bold(target)}`);
  say(`  ${dim(clean(p.title))}`);
  if (empty) say(`  ${dim("No code yet. Put your files in the folder, then commit and push")}`);
  next(`cd ${/[\s'"]/.test(target) ? `"${target}"` : target}`);
}

async function link(args) {
  const { opts, rest: [given] } = parse(args, { force: { short: "f" } });
  const p = await project(given ?? await pickProject("Which project is this folder for?", "dsrc link P69-001"));
  if (out("rev-parse", "--is-inside-work-tree") !== "true") must("init", "-q", "-b", "main");
  const root = out("rev-parse", "--show-toplevel"), origin = out("remote", "get-url", "origin");
  const ours = (url) => url?.startsWith(`${serverUrl()}/git/`);
  const remote = !origin || ours(origin) ? "origin" : "dsrc", now = out("remote", "get-url", remote);
  if (now && now !== p.git && !opts.force) throw new Stop(`This folder is already linked to ${now}`, "Add --force to change it");
  if (now) must("remote", "set-url", remote, p.git); else must("remote", "add", remote, p.git);
  configure(root);
  const ignore = path.join(root, ".gitignore"), added = !existsSync(ignore);
  if (added) writeFileSync(ignore, IGNORE);
  await mustTransfer(`Checking ${p.code}`, `Could not read ${p.code}`, "fetch", "--progress", remote);
  done(`Linked this folder to ${bold(p.code)}`, remote === "origin" ? "" : `remote: ${remote}`);
  say(`  ${dim(clean(p.title))}`);
  if (added) say(`  ${dim("Added .gitignore, so .venv, node_modules, .env and model files stay out of the repo")}`);
  next('dsrc commit -m "message"');
}

async function open() {
  let url = serverUrl();
  try { url = (await project(linked().code)).url; } catch (err) { if (!(err instanceof Stop)) throw err; }
  say(`${brand(SIGN.arrow)} ${blue(url)}`);
  openBrowser(url);
}

export const projectCommands = {
  title: "Projects",
  help: [
    { use: "projects", about: "List your projects and their codes" },
    { use: "clone", args: "[code] [folder]", about: "Download a project", more: "Without a code, you choose from a list." },
    { use: "link", args: "[code]", about: "Connect this folder to a project", more: "Without a code, you choose from a list.", options: [["-f, --force", "Replace an existing link"]] },
    { use: "open", about: "Open the project page in your browser" },
  ],
  commands: { projects, clone, link, open },
  alias: { project: "projects", init: "link" },
};
