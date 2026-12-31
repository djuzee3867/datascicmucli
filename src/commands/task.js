import { get, post } from "../lib/api.js";
import { parse } from "../lib/args.js";
import { linked } from "../lib/git.js";
import { ask } from "../lib/prompt.js";
import { blue, bold, clean, date, dim, done, gap, green, heading, note, red, SIGN, Stop, table } from "../lib/ui.js";

const TASK = { TODO: [`${SIGN.ring} To do`, dim], DOING: [`${SIGN.dot} In progress`, blue], BLOCKED: [`${SIGN.bad} Blocked`, red], DONE: [`${SIGN.ok} Done`, green] };
const HEALTH = { ok: "ON_TRACK", risk: "AT_RISK", blocked: "BLOCKED" };
const tasksOf = (code) => get(`projects/${code}/tasks`, "Loading tasks");
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Bangkok" }).format(new Date());

async function taskList(args) {
  const { opts } = parse(args, { all: { short: "a" }, mine: {} });
  const { code } = linked(), list = (await tasksOf(code)).filter((t) => (opts.all || t.status !== "DONE") && (!opts.mine || t.mine));
  if (!list.length) return note("There are no open tasks");
  const due = (t) => (t.dueDate ? [date(t.dueDate), t.status !== "DONE" && t.dueDate < today() ? red : dim] : "");
  gap();
  heading(opts.mine ? "Your tasks" : "Tasks", `${code}  ${list.length}`);
  gap();
  table(["ID", "TITLE", "STATUS", "DUE", "ASSIGNED TO"], list.map((t) => [[t.id.slice(0, 6), bold], clean(t.title), TASK[t.status], due(t), [t.assignees.map(clean).join(", "), dim]]), [1, 4]);
  gap();
}

async function taskAdd(args) {
  const { opts, rest } = parse(args, { mine: {}, due: { value: true }, detail: { short: "d", value: true } });
  const { code } = linked(), title = rest.join(" ").trim() || await ask("Task title");
  if (!title) throw new Stop("Add a title", 'For example `dsrc task add "Clean the data"`');
  await post(`projects/${code}/tasks`, { title, detail: opts.detail ?? "", dueDate: opts.due ?? "", mine: Boolean(opts.mine) });
  done(`Added ${bold(title)}`, opts.due ? `due ${date(opts.due)}` : "");
}

const move = (status) => async ([id]) => {
  const { code } = linked(), list = await tasksOf(code), found = id ? list.filter((t) => t.id.startsWith(id.toLowerCase())) : [];
  if (found.length !== 1) throw new Stop(found.length ? `${id} matches more than one task. Use a longer ID` : id ? `There is no task ${id}` : "Add a task ID", "Find the ID with `dsrc task list`");
  await post(`projects/${code}/tasks/${found[0].id}`, { status });
  const [label, by] = TASK[status];
  done(`${bold(clean(found[0].title))}  ${by(label)}`);
};

async function update(args) {
  const { opts, rest } = parse(args, { message: { short: "m", value: true }, next: { value: true }, blockers: { value: true }, status: { value: true }, review: {} });
  const health = HEALTH[opts.status ?? (opts.blockers ? "blocked" : "ok")];
  if (!health) throw new Stop(`Unknown status "${opts.status}"`, "Use ok, risk or blocked");
  const { code } = linked(), body = opts.message ?? (rest.join(" ") || await ask("What have you done"));
  if (!body) throw new Stop("Add a message", 'For example `dsrc update -m "Trained the first model"`');
  await post(`projects/${code}/updates`, { kind: "PROGRESS", health, body, nextSteps: opts.next ?? "", blockers: opts.blockers ?? "", milestoneId: "", askReview: Boolean(opts.review) }, "Posting");
  done(`Posted a progress report to ${bold(code)}`, opts.review ? "review requested" : "");
}

export const taskCommands = {
  title: "Tasks and reports",
  help: [
    { use: "task list", about: "List open tasks and their IDs", options: [["-a, --all", "Include finished tasks"], ["--mine", "Only tasks assigned to you"]] },
    { use: "task add", args: '"title"', about: "Add a task", options: [["--mine", "Assign it to yourself"], ["--due <YYYY-MM-DD>", "Due date"], ["-d, --detail <text>", "Details"]] },
    { use: "task start", args: "<id>", about: "Mark a task as in progress" },
    { use: "task done", args: "<id>", about: "Mark a task as done" },
    { use: "task block", args: "<id>", about: "Mark a task as blocked" },
    { use: "update", args: '-m "message"', about: "Post a progress report", options: [["-m, --message <text>", "What you have done"], ["--next <text>", "Next steps"], ["--blockers <text>", "Problems"], ["--status <ok|risk|blocked>", "Overall status"], ["--review", "Ask your advisors for a review"]] },
  ],
  examples: ['dsrc task add "Clean the data" --mine --due 2027-01-31', 'dsrc update -m "Trained the first model" --next "Tune it" --review'],
  commands: { task: { list: taskList, ls: taskList, add: taskAdd, start: move("DOING"), done: move("DONE"), block: move("BLOCKED"), todo: move("TODO") }, update },
  alias: { tasks: "task" },
};
