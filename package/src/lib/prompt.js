import { emitKeypressEvents } from "node:readline";
import { createInterface } from "node:readline/promises";
import { bold, brand, clean, columns, cyan, dim, fit, SIGN, Stop, width } from "./ui.js";

const ROWS = 10;
const KEYS = `${SIGN.up}${SIGN.down} to move, Enter to select, Esc to cancel`;
export const interactive = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);

export async function ask(question, fallback = "") {
  if (!interactive()) return fallback;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try { return (await rl.question(`  ${brand("?")} ${bold(question)} ${fallback ? dim(`(${clean(fallback)}) `) : ""}${dim(SIGN.point)} `)).trim() || fallback; }
  catch (err) { if (err.name === "AbortError") throw new Stop("Cancelled"); throw err; }
  finally { rl.close(); }
}

export function choose(question, items) {
  const { stdin, stdout } = process;
  let at = 0, drawn = 0;
  const erase = () => { if (drawn) stdout.write(`\x1b[${drawn}A\r\x1b[J`); drawn = 0; };
  const draw = () => {
    const from = Math.min(Math.max(at - ROWS + 1, 0), Math.max(items.length - ROWS, 0));
    const room = columns() - width(question) - 4;
    const lines = [`  ${brand("?")} ${bold(fit(question, columns() - 2))}${room >= width(KEYS) ? `  ${dim(KEYS)}` : ""}`];
    for (let i = from; i < Math.min(from + ROWS, items.length); i++) {
      const { label, detail } = items[i], text = fit(clean(detail), Math.max(columns() - width(label) - 6, 10));
      lines.push(`  ${i === at ? `${brand(SIGN.point)} ${cyan(label)}  ${text}` : `  ${label}  ${dim(text)}`}`);
    }
    if (items.length > ROWS) lines.push(`    ${dim(`${at + 1} of ${items.length}`)}`);
    erase();
    stdout.write(`${lines.join("\n")}\n`);
    drawn = lines.length;
  };
  return new Promise((resolve, reject) => {
    const end = (finish) => {
      stdin.off("keypress", press);
      stdin.setRawMode(false);
      stdin.pause();
      erase();
      stdout.write("\x1b[?25h");
      finish();
    };
    const press = (_, key) => {
      if (key.name === "up" || key.name === "k") at = (at + items.length - 1) % items.length;
      else if (key.name === "down" || key.name === "j") at = (at + 1) % items.length;
      else if (key.name === "return") return end(() => resolve(items[at].value));
      else if (key.name === "escape" || key.name === "q" || (key.ctrl && key.name === "c")) return end(() => reject(new Stop("Cancelled")));
      draw();
    };
    emitKeypressEvents(stdin);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.on("keypress", press);
    stdout.write("\x1b[?25l");
    draw();
  });
}
