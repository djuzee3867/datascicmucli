import { api, get, post } from "../lib/api.js";
import { parse } from "../lib/args.js";
import { currentBranch, linked, mainOf, must, mustTransfer, needBranch, out, transfer } from "../lib/git.js";
import { ask } from "../lib/prompt.js";
import { ago, blue, bold, brand, clean, cyan, dim, done, gap, green, heading, next, note, plural, purple, quote, red, say, SIGN, Stop, table, warn, yellow } from "../lib/ui.js";
import { pushBranch } from "./code.js";

const STATE = { OPEN: ["Open", green], MERGED: ["Merged", purple], CLOSED: ["Closed", red] };
const state = (name) => STATE[name][1](`${SIGN.dot} ${STATE[name][0]}`);
const nobody = "Deleted user";

async function findPull(code, number) {
  if (number !== undefined) {
    const n = Number(String(number).replace(/^#/, ""));
    if (!Number.isInteger(n) || n < 1) throw new Stop(`"${number}" is not a pull request number`, "Find the number with `dsrc pr list`");
    return n;
  }
  const branch = needBranch(), mine = (await get(`projects/${code}/pulls`, "Loading pull requests")).filter((p) => p.headBranch === branch);
  if (!mine.length) throw new Stop(`${branch} has no open pull request`, "Run `dsrc pr create` to open one, or add a pull request number");
  return mine[0].number;
}

const load = (code, n) => get(`projects/${code}/pulls/${n}`, `Loading #${n}`);

async function prCreate(args) {
  const { opts } = parse(args, { title: { short: "t", value: true }, body: { short: "b", value: true }, base: { value: true } });
  const { remote, code } = linked(), branch = needBranch(), base = opts.base ?? mainOf(remote);
  if (branch === base) throw new Stop(`You are on ${base}. Create a branch before opening a pull request`, "Run `dsrc switch -c <name>`, then `dsrc pr create` again. Commits you have not pushed come along");
  if (out("status", "--porcelain")) warn("Some changed files are not committed, so this pull request will not include them");
  await pushBranch(remote, branch);
  const subjects = (out("log", "--format=%s", "--reverse", `refs/remotes/${remote}/${base}..HEAD`) ?? "").split("\n").filter(Boolean);
  const guess = subjects.length === 1 ? subjects[0] : branch.replace(/^[^/]*\//, "").replace(/[-_]+/g, " ");
  const title = opts.title ?? await ask("Title", guess);
  const body = opts.body ?? await ask("Description (optional)");
  const { data } = await post(`projects/${code}/pulls`, { title, body: body || (subjects.length > 1 ? subjects.map((s) => `- ${s}`).join("\n") : ""), head: branch, base }, "Opening the pull request");
  done(`Opened ${bold(`#${data.number}`)} ${clean(title)}`);
  say(`  ${cyan(branch)} ${dim(SIGN.arrow)} ${cyan(base)}`);
  say(`  ${blue(data.url)}`);
}

async function prList(args) {
  const { opts } = parse(args, { all: { short: "a" } });
  const { code } = linked(), list = await get(`projects/${code}/pulls${opts.all ? "?all=1" : ""}`, "Loading pull requests");
  if (!list.length) return note(opts.all ? "There are no pull requests yet" : "There are no open pull requests");
  const review = (p) => (p.state !== "OPEN" ? "" : p.changes ? [`${SIGN.bad} Changes requested`, red] : p.approved ? [`${SIGN.ok} Approved`, green] : [`${SIGN.ring} Waiting`, dim]);
  gap();
  heading(opts.all ? "All pull requests" : "Open pull requests", `${code}  ${list.length}`);
  gap();
  table(["#", "TITLE", ...(opts.all ? ["STATE"] : []), "REVIEW", "BRANCH", "AUTHOR", "UPDATED"], list.map((p) => [
    [`#${p.number}`, bold], clean(p.title), ...(opts.all ? [[`${SIGN.dot} ${STATE[p.state][0]}`, STATE[p.state][1]]] : []), review(p),
    [clean(p.headBranch), cyan], clean(p.author ?? nobody), [ago(p.updatedAt), dim],
  ]), opts.all ? [1, 4, 5] : [1, 3, 4]);
  gap();
}

const EVENT = {
  COMMENT: ["commented", dim], APPROVED: ["approved", green], CHANGES: ["requested changes", red], PUSH: ["pushed new commits", dim],
  MERGED: ["merged", purple], CLOSED: ["closed", red], REOPENED: ["reopened", green],
};

function mergeState({ headBranch, baseBranch, merge: { conflicts, block } }) {
  if (conflicts.length) {
    say(`${red(SIGN.bad)} ${bold("Conflicts")}: ${conflicts.map(clean).join(", ")}`);
    next(`dsrc pull ${clean(baseBranch)}`, `On ${clean(headBranch)}`);
  } else if (block) say(`${yellow(SIGN.warn)} ${clean(block)}`);
  else say(`${green(SIGN.ok)} Ready to merge`);
}

async function prView([number]) {
  const { code } = linked(), p = await load(code, await findPull(code, number));
  gap();
  say(`${bold(`#${p.number} ${clean(p.title)}`)}  ${state(p.state)}`);
  say(`${cyan(clean(p.headBranch))} ${dim(SIGN.arrow)} ${cyan(clean(p.baseBranch))}  ${dim(`${plural(p.commitCount, "commit")}, ${clean(p.author ?? nobody)}, ${ago(p.createdAt)}`)}`);
  if (p.body) { gap(); say(quote(p.body, brand)); }
  if (p.items.length) { gap(); heading("Activity"); }
  for (const i of p.items) {
    const [verb, by] = EVENT[i.kind] ?? EVENT.COMMENT;
    say(`${by(SIGN.dot)} ${bold(clean(i.author ?? nobody))} ${by === dim ? verb : by(verb)}  ${dim(ago(i.createdAt))}${i.at ? `  ${cyan(`${clean(i.at.path)}:${i.at.line}`)}` : ""}`);
    if (i.body) say(quote(i.body));
  }
  gap();
  if (p.merge) mergeState(p);
  say(`${brand(SIGN.arrow)} ${blue(p.url)}`);
  gap();
}

function paintDiff(text) {
  let header = false;
  return text.replace(/\n$/, "").split("\n").map((raw) => {
    const l = clean(raw);
    if (l.startsWith("diff ")) { header = true; return bold(l); }
    if (l.startsWith("@@")) { header = false; return cyan(l); }
    if (header) return dim(l);
    return l.startsWith("+") ? green(l) : l.startsWith("-") ? red(l) : l;
  }).join("\n");
}

async function prDiff([number]) {
  const { code } = linked(), n = await findPull(code, number), text = await api(`projects/${code}/pulls/${n}/diff`, { raw: true, label: `Loading #${n}` });
  if (!text) return note("No differences");
  console.log(paintDiff(text));
}

async function prCheckout([number]) {
  const { remote, code } = linked();
  if (number === undefined) throw new Stop("Add a pull request number", "For example `dsrc pr checkout 3`");
  const p = await load(code, await findPull(code, number)), head = p.headBranch, tracking = `refs/remotes/${remote}/${head}`;
  const fetch = (ref) => mustTransfer(`Downloading #${p.number}`, `Could not download #${p.number}`, "fetch", "--progress", remote, ref);
  if (p.headExists) {
    await fetch(`+refs/heads/${head}:${tracking}`);
    if (out("rev-parse", "-q", "--verify", `refs/heads/${head}`)) { must("switch", "-q", head); must("merge", "-q", "--ff-only", tracking); }
    else must("switch", "-q", "-c", head, "--track", `${remote}/${head}`);
  } else {
    await fetch(`refs/pull/${p.number}/head`);
    must("switch", "-q", "--detach", "FETCH_HEAD");
  }
  done(`Switched to ${bold(`#${p.number}`)} ${clean(p.title)}`, clean(head));
}

async function prComment(args) {
  const { opts, rest } = parse(args, { message: { short: "m", value: true } });
  const { code } = linked(), n = await findPull(code, rest[0]), body = opts.message ?? await ask("Comment");
  if (!body) throw new Stop("Add a comment", `For example \`dsrc pr comment ${n} -m "Looks good"\``);
  await post(`projects/${code}/pulls/${n}/comments`, { body }, "Sending");
  done(`Commented on ${bold(`#${n}`)}`);
}

async function prReview(args) {
  const { opts, rest } = parse(args, { approve: { short: "a" }, changes: { short: "r" }, message: { short: "m", value: true } });
  if (Boolean(opts.approve) === Boolean(opts.changes)) throw new Stop("Choose one result", "Use --approve or --changes");
  const { code } = linked(), n = await findPull(code, rest[0]), p = await load(code, n);
  const body = opts.message ?? (opts.changes ? await ask("What needs to change") : "");
  await post(`projects/${code}/pulls/${n}/reviews`, { approve: Boolean(opts.approve), body, sha: p.headSha }, "Sending");
  done(`${opts.approve ? "Approved" : "Requested changes on"} ${bold(`#${n}`)} ${clean(p.title)}`);
}

async function prMerge(args) {
  const { opts, rest } = parse(args, { squash: { short: "s" }, "keep-branch": {} });
  const { remote, code } = linked(), n = await findPull(code, rest[0]), p = await load(code, n);
  await post(`projects/${code}/pulls/${n}/merge`, { squash: Boolean(opts.squash), deleteBranch: !opts["keep-branch"] }, `Merging #${n}`);
  done(`Merged ${bold(`#${n}`)} into ${bold(clean(p.baseBranch))}  ${clean(p.title)}`);
  await transfer("Updating", "fetch", "--prune", remote);
  if (currentBranch() === p.headBranch) {
    next(`dsrc switch ${p.baseBranch}`);
    next("dsrc pull", "Then");
  }
}

const change = (verb, label, past) => async ([number]) => {
  const { code } = linked();
  if (verb === "reopen" && number === undefined) throw new Stop("Add a pull request number", "For example `dsrc pr reopen 3`");
  const n = await findPull(code, number);
  await post(`projects/${code}/pulls/${n}/${verb}`, {}, `${label} #${n}`);
  done(`${past} ${bold(`#${n}`)}`);
};

export const prCommands = {
  title: "Pull requests",
  help: [
    { use: "pr create", about: "Push the branch and open a pull request", options: [["-t, --title <text>", "Title"], ["-b, --body <text>", "Description"], ["--base <branch>", "Branch to merge into, main by default"]] },
    { use: "pr list", about: "List open pull requests", options: [["-a, --all", "Include merged and closed ones"]] },
    { use: "pr view", args: "[number]", about: "Show details, comments and merge status" },
    { use: "pr diff", args: "[number]", about: "Show the changes" },
    { use: "pr checkout", args: "<number>", about: "Download the branch to try it" },
    { use: "pr comment", args: "[number]", about: "Add a comment", options: [["-m, --message <text>", "Comment"]] },
    { use: "pr review", args: "[number]", about: "Approve or request changes", options: [["-a, --approve", "Approve"], ["-r, --changes", "Request changes"], ["-m, --message <text>", "What to change"]] },
    { use: "pr merge", args: "[number]", about: "Merge, then delete the branch", options: [["-s, --squash", "Combine all commits into one"], ["--keep-branch", "Keep the branch"]] },
    { use: "pr close", args: "[number]", about: "Close without merging" },
    { use: "pr reopen", args: "<number>", about: "Open a closed pull request again" },
  ],
  footer: "Without a number, the pull request of your current branch is used.",
  examples: ['dsrc pr create -t "Add result chart"', "dsrc pr review 3 --approve", "dsrc pr merge 3"],
  commands: {
    pr: {
      create: prCreate, list: prList, ls: prList, view: prView, diff: prDiff, checkout: prCheckout, comment: prComment, review: prReview, merge: prMerge,
      close: change("close", "Closing", "Closed"), reopen: change("reopen", "Reopening", "Reopened"),
    },
  },
  alias: { prs: "pr" },
};
