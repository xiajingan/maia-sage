// TC-SAGE-016
import { effectScope, h, ref, shallowRef } from "vue";
import { renderToString } from "vue/server-renderer";
import { expect, it } from "vitest";
import TaskAccountName from "../src/features/tasks/TaskAccountName.vue";
import { useTaskAccountNames } from "../src/features/tasks/task-account-names";

it("keeps distinct fallback labels across pages and review without exposing terminal names or IDs", async () => {
  const scope = effectScope();
  const ids = ref(["125", "126"]);
  const names = scope.run(() =>
    useTaskAccountNames(
      {
        controller: { state: {} } as Parameters<
          typeof useTaskAccountNames
        >[0]["controller"],
      },
      () => ids.value,
      () => null,
    ),
  )!;
  const render = (accountId: string) =>
    renderToString(h(TaskAccountName, { names, accountId }));
  try {
    expect(await render("125")).toContain("企微账号 1");
    expect(await render("126")).toContain("企微账号 2");
    ids.value = ["126", "301"];
    expect(await render("301")).toContain("企微账号 3");
    ids.value = ["126"];
    expect(await render("126")).toContain("企微账号 2");
  } finally {
    scope.stop();
  }
});

it("renders only the protected WeCom name when the reference is available", async () => {
  const names = {
    reference: () => ({ userId: "synthetic", type: "userName" }),
    config: shallowRef({ corpId: "example" }),
  } as unknown as ReturnType<typeof useTaskAccountNames>;
  const html = await renderToString(
    h(TaskAccountName, { names, accountId: "125", label: "研发电脑" }),
  );
  expect(html).toContain('openid="synthetic"');
  expect(html).not.toMatch(/研发电脑|企微账号|125/);
});
