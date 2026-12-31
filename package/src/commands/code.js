import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { parse } from "../lib/args.js";
import { changes, currentBranch, findLink, linked, mainOf, must, needBranch, needRepo, out, refusal, show, transfer, withLogin } from "../lib/git.js";
import { bold, brand, cyan, dim, done, gap, green, next, note, plural, purple, red, say, SIGN, Stop, yellow } from "../lib/ui.js";

const BIG_FILE = 50 * 1024 * 1024;
const LISTED = 40;
const FIX = "Open each file and keep the parts you want.\nDelete the <<<<<<<, ======= and >>>>>>> lines.";
const GIT = ["add", "branch", "checkout", "diff", "fetch", "log", "merge", "rebase", "reset", "restore", "show", "stash", "tag"];

const unmerged = () => (out("diff", "--name-only", "--diff-filter=U", "-z") ?? "").split("\0").filter(Boolean);
const sizeOf = ({ files, added, removed }) => [
  files && plural(files, "file"), [added && green(`+${added}`), removed && red(`${SIGN.minus}${removed}`)].filter(Boolean).join(" "),
].filter(Boolean).join("  ");
const syncOf = (s) => [
  s.ahead && green(`${SIGN.up} ${s.ahead} to push`), s.behind && yellow(`${SIGN.down} ${s.behind} to pull`), s.born && !s.upstream && dim("not on the server yet"),
].filter(Boolean).join("  ");

function commit(args) {
  const { opts, rest } = parse(args, { message: { short: "m", value: true }, amend: {}, all: { short: "a" }, "allow-empty": {} });
  needRepo();
  const root = out("rev-parse", "--show-toplevel"), merging = Boolean(out("rev-parse", "-q", "--verify", "MERGE_HEAD"));
  if (!opts.message && !opts.amend && !merging) throw new Stop("Add a message", 'For example `dsrc commit -m "Add result chart"`');
  const left = unmerged().filter((f) => { try { return /^(<{7}|>{7}) /m.test(readFileSync(path.join(root, f), "utf8")); } catch { return false; } });
  if (left.length) throw new Stop(`These files still have conflicts: ${left.join(", ")}`, FIX);
  const staged = out("diff", "--cached", "--name-only", "-z");
  if (rest.length || opts.all || merging || !staged) {
    const scope = rest.length && !merging ? rest : [path.relative(process.cwd(), root) || "."];
    const files = (out("ls-files", "-z", "--others", "--modified", "--exclude-standard", "--full-name", "--", ...scope) ?? "").split("\0").filter(Boolean);
    const big = files.filter((f) => statSync(path.join(root, f), { throwIfNoEntry: false })?.size > BIG_FILE);
    if (big.length) throw new Stop(`Files over 50 MB: ${big.slice(0, 5).join(", ")}`, "Add them to .gitignore. To keep them in the repo, run `dsrc add <file>` and commit again");
    must("add", "-A", "--", ...scope);
  }
  if (!opts.amend && !opts["allow-empty"] && !merging && !out("diff", "--cached", "--name-only")) return note("Nothing to commit. No files have changed");
  must("commit", "-q", ...(opts.message ? ["-m", opts.message] : ["--no-edit"]), ...(opts.amend ? ["--amend"] : []), ...(opts["allow-empty"] ? ["--allow-empty"] : []));
  done(`Committed to ${bold(currentBranch() ?? "HEAD")}  ${brand(out("rev-parse", "--short", "HEAD"))}  ${sizeOf(changes("show", "--format=", "HEAD"))}`.trimEnd());
  if (staged && out("status", "--porcelain")) say(`  ${dim("Only the files you added were committed. To include the rest, use")} ${cyan("dsrc commit -a -m")}`);
  else if (findLink()) next("dsrc push");
}

export async function pushBranch(remote, branch, extra = []) {
  if (!out("rev-parse", "-q", "--verify", "HEAD")) throw new Stop("There are no commits yet", 'Run `dsrc commit -m "message"` first');
  const ref = `refs/remotes/${remote}/${branch}`, before = out("rev-parse", "-q", "--verify", ref);
  const { ok, lines } = await transfer(`Pushing ${branch}`, "push", "--progress", "-u", ...extra, remote, `refs/heads/${branch}:refs/heads/${branch}`);
  if (!ok) throw refusal(lines, `Could not push ${branch}`);
  const after = out("rev-parse", "-q", "--verify", ref);
  return { fresh: !before, moved: before !== after, commits: before ? Number(out("rev-list", "--count", `${before}..${after}`) ?? 0) : 0 };
}

async function push(args) {
  const { opts, rest } = parse(args, { force: { short: "f" }, tags: {} });
  const { remote } = linked(), branch = rest[0] ?? needBranch();
  const { fresh, moved, commits } = await pushBranch(remote, branch, [...(opts.force ? ["--force-with-lease"] : []), ...(opts.tags ? ["--tags"] : [])]);
  if (moved) done(`Pushed ${bold(branch)}`, fresh ? "new branch" : plural(commits, "commit"));
  else note(`${bold(branch)} is already up to date on the server`);
  if (out("status", "--porcelain")) say(`  ${dim("Some changed files are not committed yet. See")} ${cyan("dsrc status")}`);
  if (branch !== mainOf(remote)) next("dsrc pr create", "To ask for a review");
}

async function pull(args) {
  const { remote } = linked(), mine = needBranch(), branch = args[0] ?? mine;
  const how = args.some((a) => /^--(no-)?rebase|^--ff|^-r$/.test(a)) ? [] : ["--no-rebase"];
  const before = out("rev-parse", "-q", "--verify", "HEAD"), direct = args.length > 1 || branch.startsWith("-");
  const { ok, lines } = await transfer(`Pulling ${direct ? mine : branch}`, "pull", "--progress", ...how, ...(direct ? args : ["--no-edit", remote, branch]));
  if (ok) {
    const after = out("rev-parse", "-q", "--verify", "HEAD");
    if (before === after) return done(`${bold(mine)} is up to date`);
    return done(`Updated ${bold(mine)}${!direct && branch !== mine ? ` with ${bold(branch)}` : ""}  ${before ? sizeOf(changes("diff", before, after)) : ""}`.trimEnd());
  }
  const files = unmerged();
  if (files.length) throw new Stop(`Conflicts in ${plural(files.length, "file")}: ${files.join(", ")}`, `${FIX}\nThen run \`dsrc commit\` and \`dsrc push\`.\nTo cancel instead, run \`dsrc merge --abort\`.`);
  if (/couldn't find remote ref/.test(lines.join("\n"))) return note(`${bold(branch)} is not on the server yet`);
  throw refusal(lines, `Could not pull ${branch}`);
}

const LETTER = { A: green, M: yellow, D: red, R: purple, C: purple, T: yellow, U: red, "?": green };

function readStatus() {
  const head = {}, staged = [], changed = [], conflicts = [];
  const parts = (out("status", "--porcelain=v2", "--branch", "-z") ?? "").split("\0");
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.startsWith("# branch.")) { const [name, ...value] = p.slice(9).split(" "); head[name] = value.join(" "); continue; }
    if (p.startsWith("? ")) { changed.push(["?", p.slice(2)]); continue; }
    if (p.startsWith("u ")) { conflicts.push(["U", p.split(" ").slice(10).join(" ")]); continue; }
    if (!/^[12] /.test(p)) continue;
    const [kind, xy, ...more] = p.split(" "), file = more.slice(kind === "2" ? 7 : 6).join(" ");
    if (kind === "2") i++;
    if (xy[0] !== ".") staged.push([xy[0], file]);
    if (xy[1] !== ".") changed.push([xy[1], file]);
  }
  const [ahead = 0, behind = 0] = (head.ab ?? "").split(" ").map((n) => Math.abs(Number(n)));
  return { branch: head.head, upstream: head.upstream, born: head.oid !== "(initial)", ahead, behind, staged, changed, conflicts };
}

function status(args) {
  needRepo();
  if (args.length) return show("status", ...args);
  const s = readStatus(), link = findLink();
  const list = (title, files) => {
    if (!files.length) return;
    gap();
    say(`${bold(title)}  ${dim(String(files.length))}`);
    for (const [letter, file] of files.slice(0, LISTED)) say(`  ${(LETTER[letter] ?? dim)(letter)}  ${file}`);
    if (files.length > LISTED) say(`  ${dim(`and ${files.length - LISTED} more`)}`);
  };
  const sync = syncOf(s);
  gap();
  say(`${brand(SIGN.logo)} ${link ? `${bold(link.code)} ${dim(SIGN.arrow)} ` : ""}${bold(s.branch)}${sync ? `  ${sync}` : ""}`);
  list("Conflicts to fix", s.conflicts);
  list("Ready to commit", s.staged);
  list(s.staged.length ? "Changed, not added" : "Changed files", s.changed);
  if (!s.conflicts.length && !s.staged.length && !s.changed.length) note("No changed files");
  const step = s.conflicts.length ? ["dsrc commit", "After fixing the conflicts"]
    : s.staged.length || s.changed.length ? ['dsrc commit -m "message"']
    : link && s.behind ? ["dsrc pull"]
    : link && s.born && (s.ahead || !s.upstream) ? ["dsrc push"] : null;
  if (step) { gap(); next(...step); }
  gap();
}

function change(args) {
  needRepo();
  const known = new Set((out("for-each-ref", "--format=%(refname:short)", "refs/heads") ?? "").split("\n"));
  const code = show("switch", ...(currentBranch() ? ["-q"] : []), ...args);
  if (code) return code;
  const s = readStatus(), sync = syncOf(s);
  done(`Switched to ${bold(s.branch)}  ${known.has(s.branch) || s.branch === "(detached)" ? sync : dim("new branch")}`.trimEnd());
}

const viaGit = (name) => (args) => { needRepo(); return show(...withLogin(), name, ...args); };

export const codeCommands = {
  title: "Code",
  help: [
    { use: "status", about: "Show the branch and changed files" },
    { use: "commit", args: '-m "message" [files]', about: "Save your changes", more: "Without files, every change is saved. After dsrc add, only the files you added are.", options: [["-m, --message <text>", "Commit message"], ["-a, --all", "Include every change, even if you ran dsrc add"], ["--amend", "Change the last commit"], ["--allow-empty", "Allow a commit without changes"]] },
    { use: "push", about: "Send your commits to the server", options: [["-f, --force", "Replace the branch, unless someone else pushed"], ["--tags", "Send tags too"]] },
    { use: "pull", args: "[branch]", about: "Get the latest commits", more: "Add a branch name to merge that branch into yours." },
    { use: "switch", args: "-c <name>", about: "Create a branch and switch to it" },
    { use: GIT.join(", "), short: "add, diff, log, ...", about: "Work the same as in git", git: true },
  ],
  examples: ['dsrc commit -m "Add result chart"', "dsrc push", "dsrc pull main"],
  commands: { commit, push, pull, status, switch: change, ...Object.fromEntries(GIT.map((name) => [name, viaGit(name)])) },
  ownHelp: [...GIT, "switch"],
};
