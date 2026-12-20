import { computed, ref, watch, type Ref } from "vue";
import type {
  GetTerminalResponse,
  ListTerminalsResponse,
} from "maia-mud-client";
import { loginDeadline } from "../../api/terminal-observation";
import { terminalAccessState } from "./terminal-list-status";

export function canStartExit(row: GetTerminalResponse) {
  return (
    row.connection === "online" &&
    terminalAccessState(row) === "registered" &&
    row.wecomLogin?.state === "signed_in" &&
    loginDeadline(row.wecomLogin) > Date.now()
  );
}

// Keep historical timestamps visible, while removing stale window states from
// every consumer of this page, including open details and row actions.
export function useCurrentTerminals(
  raw: Ref<ListTerminalsResponse | undefined>,
  current: Readonly<Ref<boolean>>,
) {
  const now = ref(Date.now());
  const result = computed(() => {
    const page = raw.value;
    if (!page) return;
    const items = page.items.map((row) => {
      const login = row.wecomLogin;
      if (!login || (current.value && loginDeadline(login) > now.value))
        return row;
      return { ...row, wecomLogin: { ...login, state: "unknown" as const } };
    });
    return { ...page, items };
  });
  watch(
    [raw, current],
    ([page, live], _, onCleanup) => {
      let timer: ReturnType<typeof setTimeout>;
      const update = () => {
        clearTimeout(timer);
        now.value = Date.now();
        const deadlines =
          page?.items.flatMap(({ wecomLogin }) =>
            wecomLogin ? [loginDeadline(wecomLogin)] : [],
          ) ?? [];
        const next = Math.min(...deadlines.filter((at) => at > now.value));
        if (Number.isFinite(next)) timer = setTimeout(update, next - now.value);
      };
      if (!page || !live) return;
      update();
      globalThis.document?.addEventListener("visibilitychange", update);
      onCleanup(() => {
        clearTimeout(timer);
        globalThis.document?.removeEventListener("visibilitychange", update);
      });
    },
    { immediate: true, flush: "sync" },
  );
  return result;
}
