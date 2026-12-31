import { load, serverUrl } from "./config.js";
import { clean, spin, Stop } from "./ui.js";

export async function api(path, { method = "GET", body, auth = true, raw = false, label = "Loading" } = {}) {
  const server = serverUrl(), headers = { Accept: "application/json", "User-Agent": "dsrc-cli" };
  if (auth) {
    const config = load();
    if (!config.token || config.server !== server) throw new Stop("You are not signed in", "Run `dsrc login` first");
    headers.Authorization = `Bearer ${config.token}`;
  }
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const spinner = label && spin(label);
  try {
    const res = await fetch(`${server}/api/cli/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(60_000) });
    if (raw && res.ok) return await res.text();
    const data = await res.json().catch(() => null);
    if (!data) throw new Stop(res.status === 503 ? "The project tracker is closed for now" : `Unexpected answer from the server (${res.status})`, "Try again later");
    if (!data.ok) throw new Stop(...clean(data.message || `Request failed (${res.status})`).split(/\n(.*)/s));
    return data;
  } catch (err) {
    if (err instanceof Stop) throw err;
    throw new Stop(`Cannot reach ${server}`, err.name === "TimeoutError" ? "The server took too long to answer. Try again" : "Connect to the university network or its VPN, then try again");
  } finally {
    if (spinner) spinner.stop();
  }
}
export const get = async (path, label) => (await api(path, { label })).data;
export const post = (path, body = {}, label = "Saving") => api(path, { method: "POST", body, label });
