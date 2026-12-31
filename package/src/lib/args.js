import { Stop } from "./ui.js";

export function parse(args, spec) {
  const opts = {}, rest = [];
  const byShort = Object.fromEntries(Object.entries(spec).filter(([, s]) => s.short).map(([k, s]) => [s.short, k]));
  const queue = [...args];
  while (queue.length) {
    const a = queue.shift();
    if (a === "--") { rest.push(...queue); break; }
    if (!a.startsWith("-") || a === "-") { rest.push(a); continue; }
    const long = a.startsWith("--"), at = a.indexOf("="), name = long ? a.slice(2, at < 0 ? undefined : at) : byShort[a[1]];
    let inline = long ? (at < 0 ? undefined : a.slice(at + 1)) : a.slice(2) || undefined;
    if (!name || !Object.hasOwn(spec, name)) throw new Stop(`Unknown option ${a}`, "Add --help to see the options");
    if (!spec[name].value) {
      opts[name] = true;
      if (!long && inline) queue.unshift(`-${inline}`);
      continue;
    }
    inline ??= queue.shift();
    if (inline === undefined) throw new Stop(`${a} needs a value`);
    opts[name] = opts[name] === undefined ? inline : `${opts[name]}\n\n${inline}`;
  }
  return { opts, rest };
}
