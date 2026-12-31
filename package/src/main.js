import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { accountCommands } from "./commands/account.js";
import { codeCommands } from "./commands/code.js";
import { prCommands } from "./commands/pr.js";
import { projectCommands } from "./commands/project.js";
import { taskCommands } from "./commands/task.js";
import { load } from "./lib/config.js";
import { bold, brand, clean, cyan, dim, done, fail, gap, green, padEnd, say, SIGN, Stop, strong, width } from "./lib/ui.js";

const { name: PACKAGE, version: VERSION } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

function upgrade() {
  const child = spawn(`npm install -g ${PACKAGE}@latest`, { stdio: "inherit", shell: true });
  return new Promise((resolve) => child.on("close", (exit) => {
    if (!exit) done("dsrc is on the latest version");
    resolve(exit ?? 1);
  }));
}

const general = {
  title: "Other",
  help: [
    { use: "upgrade", about: "Install the latest version" },
    { use: "version", about: "Show the installed version" },
    { use: "help", args: "[command]", about: "Show help", more: "You can also add --help to any command." },
  ],
  commands: { upgrade, version: () => console.log(VERSION), help: ([name, verb]) => (name ? detail(name, verb) : overview()) },
  alias: { "--version": "version", "-v": "version", "--help": "help", "-h": "help" },
};

const MODULES = [accountCommands, projectCommands, codeCommands, prCommands, taskCommands, general];
const COMMANDS = new Map(MODULES.flatMap((module) => Object.entries(module.commands).map(([name, run]) => [name, { run, module }])));
const ALIAS = new Map(MODULES.flatMap((module) => Object.entries(module.alias ?? {})));

const usage = (row, name) => `${cyan(name)}${row.args ? ` ${dim(row.args)}` : ""}`;

function overview() {
  const { user, token } = load(), size = Math.max(...MODULES.flatMap((m) => m.help.map((row) => width(usage(row, row.short ?? row.use)))));
  gap();
  say(`${strong(`${SIGN.logo} dsrc`)}  ${dim(VERSION)}`);
  say(dim("Data Science Research Center, Chiang Mai University"));
  gap();
  say(token ? `${green(SIGN.dot)} Signed in as ${bold(clean(user?.name))}` : `${dim(SIGN.ring)} Not signed in. Start with ${cyan("dsrc login")}`);
  gap();
  say(`${bold("Usage")}  dsrc <command> [options]`);
  for (const { title, help } of MODULES) {
    console.log();
    say(bold(title));
    for (const row of help) say(`  ${padEnd(usage(row, row.short ?? row.use), size)}   ${row.about}`);
  }
  gap();
}

function detail(name, verb) {
  const found = COMMANDS.get(ALIAS.get(name) ?? name);
  if (!found) throw unknown(name);
  const { module } = found, main = ALIAS.get(name) ?? name;
  const exact = module.help.filter((row) => row.use === (verb ? `${main} ${verb}` : main));
  const rows = exact.length ? exact : module.help.filter((row) => row.git ? row.use.split(", ").includes(main) : row.use.split(" ")[0] === main);
  const shown = rows.length ? rows : module.help, size = Math.max(...shown.flatMap((row) => (row.options ?? []).map(([flag]) => width(flag))), 0);
  gap();
  if (shown.length > 1) { say(bold(module.title)); gap(); }
  shown.forEach((row, i) => {
    if (i) gap();
    say(`${brand(SIGN.point)} dsrc ${usage(row, row.git ? main : row.use)}`);
    say(`  ${row.about}`);
    if (row.more) say(`  ${dim(row.more)}`);
    for (const [flag, about] of row.options ?? []) say(`    ${padEnd(green(flag), size)}   ${about}`);
  });
  if (module.footer && shown.length > 1) { gap(); say(module.footer); }
  const examples = (module.examples ?? []).filter((e) => shown.some((row) => e.startsWith(`dsrc ${row.use}`)));
  if (examples.length) {
    gap();
    say(bold(examples.length > 1 ? "Examples" : "Example"));
    for (const e of examples) say(`  ${dim("$")} ${e}`);
  }
  gap();
}

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const nextRow = [i];
    for (let j = 1; j <= b.length; j++) nextRow[j] = Math.min(row[j] + 1, nextRow[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = nextRow;
  }
  return row[b.length];
}
const closest = (typed, names) => names.map((name) => [distance(typed, name), name]).filter(([d, name]) => d <= Math.min(2, name.length - 1)).sort((a, b) => a[0] - b[0])[0]?.[1];

function unknown(typed) {
  const like = closest(typed, [...COMMANDS.keys()].filter((name) => name !== "credential"));
  return new Stop(`There is no command "${clean(typed)}"`, like ? `Did you mean \`dsrc ${like}\`?` : "See every command with `dsrc help`");
}

function subcommand(name, verbs, [verb = "list", ...args]) {
  if (Object.hasOwn(verbs, verb)) return verbs[verb](args);
  const names = Object.keys(verbs).filter((v) => v !== "ls"), like = closest(verb, names);
  throw new Stop(`There is no command "${clean(`${name} ${verb}`)}"`, like ? `Did you mean \`dsrc ${name} ${like}\`?` : `Use one of: ${names.join(", ")}`);
}

export async function main([typed = "help", ...args]) {
  const name = ALIAS.get(typed) ?? typed;
  try {
    const command = COMMANDS.get(name);
    if (!command) throw unknown(typed);
    const { run, module } = command;
    if (!module.ownHelp?.includes(name) && args.some((a) => a === "--help" || a === "-h")) return void detail(name, args.find((a) => !a.startsWith("-")));
    return await (typeof run === "function" ? run(args) : subcommand(name, run, args));
  } catch (err) {
    if (err instanceof Stop) fail(err);
    else console.error(err);
    return 1;
  }
}
