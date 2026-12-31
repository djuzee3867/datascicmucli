import { hostname, userInfo } from "node:os";
import { parse } from "../lib/args.js";
import { api, get } from "../lib/api.js";
import { openBrowser } from "../lib/browser.js";
import { forget, load, save, serverUrl } from "../lib/config.js";
import { interactive } from "../lib/prompt.js";
import { blue, bold, box, clean, dim, done, gap, green, heading, next, note, say, SIGN, spin, Stop, warn } from "../lib/ui.js";

async function login(args) {
  const { opts } = parse(args, { server: { value: true }, "no-browser": {} });
  if (opts.server) {
    if (!/^https?:\/\//.test(opts.server) || !URL.canParse(opts.server)) throw new Stop("--server must be a web address", "For example http://10.4.14.80:30006/projecttracker");
    process.env.DSRC_SERVER = opts.server;
  }
  const { data } = await api("login", { method: "POST", auth: false, body: { name: `${userInfo().username} @ ${hostname()}` }, label: "Contacting the server" });
  gap();
  heading("Sign in to the DSRC project tracker");
  gap();
  say(`${dim("1.")} Open this link  ${blue(data.url)}`);
  say(`${dim("2.")} Check that the page shows this code`);
  gap();
  say(box(data.userCode));
  gap();
  say(`${dim("3.")} Approve it in the browser`);
  gap();
  if (!opts["no-browser"] && interactive()) openBrowser(data.url);
  const token = await approval(data), server = serverUrl();
  save({ server, token });
  const user = await get("me", "Signing in");
  save({ server, token, user });
  done(`Signed in as ${bold(clean(user.name))}`);
  next("dsrc projects");
  gap();
}

async function approval({ deviceCode, expiresIn, interval }) {
  const until = Date.now() + expiresIn * 1000, spinner = spin("Waiting for approval. Press Ctrl+C to cancel");
  if (!interactive()) say("Waiting for approval");
  try {
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, interval * 1000));
      const { data } = await api("login/token", { method: "POST", auth: false, body: { deviceCode }, label: "" });
      if (!data.waiting) return data.token;
    }
  } finally {
    spinner.stop();
  }
  throw new Stop("The code has expired", "Run `dsrc login` again");
}

async function logout() {
  if (!load().token) return note("You are not signed in");
  try { await api("me", { method: "DELETE", label: "Signing out" }); }
  catch (err) { warn(`Could not cancel access on the server: ${err.message}. You can remove it on the website, in the account menu`); }
  forget();
  done("Signed out");
}

async function whoami() {
  const me = await get("me");
  say(`${green(SIGN.dot)} ${bold(clean(me.name))}`);
  say(`  ${clean(me.email)}`);
  say(`  ${dim(serverUrl())}`);
}

async function credential([action]) {
  if (action !== "get") return;
  let input = "";
  for await (const b of process.stdin) input += b;
  const q = Object.fromEntries(input.split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
  const { token, server } = load();
  if (token && server && `${q.protocol}://${q.host}` === new URL(server).origin) process.stdout.write(`username=dsrc\npassword=${token}\n`);
}

export const accountCommands = {
  title: "Account",
  help: [
    { use: "login", about: "Sign in through your browser", options: [["--no-browser", "Print the link without opening it"], ["--server <url>", "Use another project tracker server"]] },
    { use: "whoami", about: "Show the signed-in account" },
    { use: "logout", about: "Sign out on this computer" },
  ],
  commands: { login, logout, whoami, credential },
};
