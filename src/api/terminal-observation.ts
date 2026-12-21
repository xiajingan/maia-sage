import type { GetTerminalResponse } from "maia-mud-client";

type Login = NonNullable<GetTerminalResponse["wecomLogin"]>;
const lifetimeMs = 45_000;
const deadlines = new WeakMap<Login, number>();

// HTTP Date has second precision. Use its upper bound and start the countdown
// before the request so clock skew and network latency cannot renew a sample.
export function recordLoginTime(
  terminal: GetTerminalResponse,
  date: string | null,
  started: number,
) {
  const login = terminal.wecomLogin;
  if (!login) return;
  const server = Date.parse(date ?? "");
  const now = Number.isFinite(server) ? server + 1000 : Date.now();
  const age = now - Date.parse(login.observedAt);
  deadlines.set(login, age >= 0 ? started + lifetimeMs - age : 0);
}

export function loginDeadline(login: Login) {
  const observed = Date.parse(login.observedAt);
  return (
    deadlines.get(login) ?? (observed <= Date.now() ? observed + lifetimeMs : 0)
  );
}

export function freshLoginAfter(login: Login, after: number) {
  const deadline = loginDeadline(login);
  return deadline > Date.now() && deadline - lifetimeMs > after;
}
