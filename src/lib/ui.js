const tty = Boolean(process.stdout.isTTY);
const dumb = process.env.TERM === "dumb";
const color = tty && !process.env.NO_COLOR && !dumb;
const unicode = process.platform !== "win32" || Boolean(process.env.WT_SESSION || process.env.TERM_PROGRAM || process.env.TERMINAL_EMULATOR || process.env.ConEmuTask || process.env.MSYSTEM);

const paint = (...codes) => (s) => (color ? `\x1b[${codes.join(";")}m${s}\x1b[0m` : String(s));
export const bold = paint(1), dim = paint(2), red = paint(31), green = paint(32), yellow = paint(33), blue = paint(34), cyan = paint(36);
export const brand = paint(38, 5, 99), purple = paint(35), plain = (s) => String(s);
export const strong = paint(1, 38, 5, 99);

const pick = (modern, basic) => (unicode ? modern : basic);
export const SIGN = {
  ok: pick("✓", "√"), bad: pick("✗", "×"), warn: pick("▲", "!"), dot: pick("●", "*"), ring: pick("○", "o"), logo: pick("◆", "*"),
  arrow: pick("→", "->"), up: pick("↑", "^"), down: pick("↓", "v"), bar: pick("│", "|"), point: pick("❯", ">"), more: pick("…", "..."), minus: pick("−", "-"),
};
const FRAMES = pick(["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"], ["|", "/", "-", "\\"]);
const BOX = pick(["╭", "─", "╮", "│", "╰", "╯"], ["+", "-", "+", "|", "+", "+"]);
const FULL = pick("█", "#"), EMPTY = pick("░", ".");

export class Stop extends Error {
  constructor(message, hint) { super(message); this.hint = hint; }
}

export const clean = (s) => String(s ?? "").replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, "");
const WIDE = /[\p{Emoji_Presentation}\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/u;
const ZERO = /[\p{Mn}\p{Me}\p{Cf}]/u;
const cell = (ch) => (ZERO.test(ch) ? 0 : WIDE.test(ch) ? 2 : 1);
export function width(s) {
  let n = 0;
  for (const ch of String(s).replace(/\x1b\[[\d;]*m/g, "")) n += cell(ch);
  return n;
}
export function fit(s, max) {
  if (width(s) <= max) return s;
  const room = Math.max(max - width(SIGN.more), 0);
  let n = 0, kept = "";
  for (const ch of s) {
    n += cell(ch);
    if (n > room) break;
    kept += ch;
  }
  return kept.trimEnd() + SIGN.more;
}
export const padEnd = (s, size) => s + " ".repeat(Math.max(size - width(s), 0));

const MARGIN = tty ? "  " : "";
export const columns = () => (tty ? Math.max((process.stdout.columns || 80) - MARGIN.length * 2, 30) : Infinity);
const indent = (s) => String(s).split("\n").map((l) => (l ? MARGIN + l : l)).join("\n");

export const code = (s) => String(s).replace(/`([^`\n]+)`/g, (all, command) => (color ? cyan(command) : all));
export const say = (s = "") => console.log(indent(s));
export const gap = () => console.log();
export const done = (s, detail) => say(`${green(SIGN.ok)} ${s}${detail ? `  ${dim(detail)}` : ""}`);
export const note = (s) => say(`${dim(SIGN.ring)} ${s}`);
export const next = (command, why) => say(`  ${dim(why ? `${why}:` : "Next:")} ${cyan(command)}`);
export const warn = (s) => console.error(indent(`${yellow(SIGN.warn)} ${code(s)}`));
export function fail({ message, hint }) {
  const [first, ...rest] = code(message).split("\n");
  console.error(indent([`${red(SIGN.bad)} ${bold(first)}`, ...rest.map((l) => `  ${l}`), ...(hint ? code(hint).split("\n").map((l) => `  ${l}`) : [])].join("\n")));
}

export const heading = (title, detail) => say(`${bold(title)}${detail ? `  ${dim(detail)}` : ""}`);
export const quote = (s, by = dim) => clean(s).split("\n").map((l) => `${by(SIGN.bar)} ${l}`).join("\n");
export function box(text) {
  const [a, line, b, side, c, d] = BOX, edge = line.repeat(width(text) + 6);
  return [`${brand(a + edge + b)}`, `${brand(side)}   ${bold(text)}   ${brand(side)}`, `${brand(c + edge + d)}`].join("\n");
}
export function meter(percent, size = 10) {
  const full = Math.round((Math.min(Math.max(percent, 0), 100) / 100) * size);
  return `${(percent >= 100 ? green : brand)(FULL.repeat(full))}${dim(EMPTY.repeat(size - full))} ${String(percent).padStart(3)}%`;
}

const NARROWEST = 14;
export function table(head, rows, flex) {
  const all = rows.map((row) => row.map((c) => (Array.isArray(c) ? c : [c, plain])));
  const natural = head.map((h, i) => Math.max(width(h), ...all.map((row) => width(row[i][0]))));
  let sizes = [...natural];
  const over = () => sizes.reduce((a, b) => a + b, 0) + (sizes.length - 1) * 2 > columns();
  while (over()) {
    const widest = flex.filter((i) => i < sizes.length && sizes[i] > NARROWEST).sort((a, b) => sizes[b] - sizes[a])[0];
    if (widest !== undefined) sizes[widest]--;
    else if (sizes.length > 2) sizes = natural.slice(0, sizes.length - 1);
    else break;
  }
  const line = (cells) => sizes.map((size, i) => {
    const [text, by] = cells[i], short = flex.includes(i) ? fit(text, size) : text;
    return by(short) + (i === sizes.length - 1 ? "" : " ".repeat(Math.max(size - width(short), 0) + 2));
  }).join("").trimEnd();
  if (tty) say(line(head.map((h) => [h, dim])));
  for (const row of all) say(line(row));
}

export function spin(label) {
  if (!process.stderr.isTTY || dumb) return { text() {}, stop() {} };
  let text = label, frame = 0, shown = false, timer;
  const write = (s) => process.stderr.write(s);
  const draw = () => {
    if (!shown) { shown = true; write("\x1b[?25l"); }
    write(`\r\x1b[2K${MARGIN}${brand(FRAMES[frame++ % FRAMES.length])} ${fit(text, columns() - 4)}`);
  };
  const stop = () => {
    clearInterval(timer);
    process.off("SIGINT", quit);
    if (shown) { shown = false; write("\r\x1b[2K\x1b[?25h"); }
  };
  const quit = () => { stop(); process.exit(130); };
  process.on("SIGINT", quit);
  timer = setTimeout(() => { draw(); timer = setInterval(draw, 80); }, 120);
  return { text(s) { text = s; }, stop };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
export { plural };
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" });
export const date = (at) => day.format(new Date(at));
export function ago(at) {
  const min = Math.round((Date.now() - new Date(at).getTime()) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${plural(min, "minute")} ago`;
  if (min < 1440) return `${plural(Math.floor(min / 60), "hour")} ago`;
  if (min < 43_200) return `${plural(Math.floor(min / 1440), "day")} ago`;
  return date(at);
}
