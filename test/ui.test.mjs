// Renders the real client component with a mocked Paseo host and drives it
// like a user: click chips, type paths, assert the commands it sends and
// that every color comes from the host theme. Run: npm run test:ui
import assert from "node:assert/strict";
import { build } from "esbuild";
import { JSDOM } from "jsdom";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const mocks = path.join(here, "ui", "mocks.tsx");

const bundle = await build({
  entryPoints: [path.join(here, "ui", "entry.tsx")],
  bundle: true,
  write: false,
  format: "cjs",
  platform: "browser",
  jsx: "automatic",
  plugins: [
    {
      name: "host-mocks",
      setup(b) {
        b.onResolve({ filter: /^(react-native|@getpaseo\/plugin\/client(\/ui)?)$/ }, () => ({
          path: mocks,
        }));
      },
    },
  ],
});

const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost" });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Node = dom.window.Node;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const code = bundle.outputFiles[0].text;
new Function("module", "exports", "require", code)({ exports: {} }, {}, () => {
  throw new Error("bundle must be self-contained");
});

const act = globalThis.__act;
const renderField = globalThis.__renderField;

const LIGHT = { colors: { surface0: "#ffffff", surface1: "#f5f5f5", surface2: "#e8e8e8", border: "#d0d0d0", foreground: "#111111", foregroundMuted: "#666666", accent: "#0066cc", accentForeground: "#ffffff", statusSuccess: "#1a7f37", statusWarning: "#9a6700", statusDanger: "#cf222e" } };
const DARK = { colors: { surface0: "#16161a", surface1: "#1f1f24", surface2: "#2a2a31", border: "#3a3a42", foreground: "#ececf1", foregroundMuted: "#9a9aa5", accent: "#7c5cff", accentForeground: "#ffffff", statusSuccess: "#3fb950", statusWarning: "#d29922", statusDanger: "#f85149" } };

const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

async function mount(theme, favorites, hostExtra = {}) {
  globalThis.__host = { favorites, calls: [], ...hostExtra };
  const view = renderField(theme);
  await act(async () => view.render());
  return view;
}
const inputs = (c) => [...c.querySelectorAll("input")];
const chips = (c) => [...c.querySelectorAll("button[data-selected]")];
const lastIntent = () =>
  [...globalThis.__host.calls].reverse().find(([name]) => name === "setMetadata")?.[1]?.["venom.worktree"];
async function type(input, value) {
  const setter = Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value").set;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
}
async function click(el) {
  await act(async () => el.click());
}

// 0. Local directory / existing worktree (both isolation "local") and PR
// checkout: plugin renders nothing and sends no intent.
for (const hostExtra of [
  { isolation: "local" },
  { isolation: "worktree", baseRef: { type: "change-request", number: 42 } },
]) {
  const { container, unmount } = await mount(LIGHT, ["D:\\worktrees"], hostExtra);
  assert.equal(container.innerHTML, "", `hidden for ${JSON.stringify(hostExtra)}`);
  assert.equal(lastIntent(), null, "no intent when hidden");
  assert.ok(
    !globalThis.__host.calls.some(([name]) => name === "setIsolation"),
    "never forces isolation",
  );
  await act(async () => unmount());
}

// 1. New worktree with existing worktrees: candidates grouped by parent.
{
  const { container, unmount } = await mount(LIGHT, [], {
    workspaces: [
      { projectId: "p1", kind: "worktree", directory: "D:\\Workspace\\my-app.feature-a", ref: { id: "w1" } },
      { projectId: "p1", kind: "worktree", directory: "D:\\Workspace\\my-app.fix-b", ref: { id: "w2" } },
      { projectId: "p1", kind: "worktree", directory: "E:\\trees\\my-app.spike", ref: { id: "w3" } },
      { projectId: "other", kind: "worktree", directory: "F:\\nope\\x.y", ref: { id: "w4" } },
      { projectId: "p1", kind: "local_checkout", directory: "D:\\src\\my-app", ref: { id: "w5" } },
    ],
    projects: [{ ref: { id: "p1" }, rootPath: "D:\\src\\my-app" }],
  });
  const badge = container.querySelector("[data-action-badge]");
  assert.ok(badge, "single action badge in the native row");
  assert.equal(badge.textContent, "默认目录");
  assert.equal(inputs(container).length, 0, "no form fields outside the modal");
  assert.equal(lastIntent(), null, "native flow sends null intent");
  await click(badge);
  assert.ok(container.querySelector("[data-modal]"), "modal opens");
  const rows = chips(container);
  assert.ok(rows.find((c) => c.textContent.includes("D:\\Workspace") && c.textContent.includes("2 个 worktree")), "grouped candidate with count");
  assert.ok(rows.find((c) => c.textContent.includes("E:\\trees")), "second parent candidate");
  assert.ok(!rows.find((c) => c.textContent.includes("F:\\nope")), "other project excluded");
  assert.ok(rows.find((c) => c.textContent.includes("D:\\src") && c.textContent.includes("项目目录的父级")), "project parent candidate");
  assert.equal(rows.find((c) => c.textContent.includes("默认目录")).dataset.selected, "true");

  // 2. Pick grouped candidate, type branch: specified mode with full intent.
  await click(rows.find((c) => c.textContent.includes("D:\\Workspace")));
  assert.equal(lastIntent(), null, "staged: nothing applies before 确认");
  // Selected style follows switching candidates.
  await click(chips(container).find((c) => c.textContent.includes("E:\\trees")));
  assert.equal(chips(container).find((c) => c.textContent.includes("E:\\trees")).dataset.selected, "true", "selected moves to clicked candidate");
  assert.equal(chips(container).find((c) => c.textContent.includes("D:\\Workspace")).dataset.selected, "false", "previous candidate deselects");
  await click(chips(container).find((c) => c.textContent.includes("D:\\Workspace")));
  assert.equal(inputs(container).length, 2, "search + branch inputs");
  await type(inputs(container)[1], "feature/user-auth");
  assert.ok(container.textContent.includes("D:\\Workspace\\feature-user-auth"), "preview path");
  assert.ok(container.textContent.includes("源分支 origin/master"), "base label shortened");
  await click(chips(container).find((c) => c.textContent.trim() === "确认"));
  assert.ok(!container.querySelector("[data-modal]"), "modal closes on confirm");
  assert.ok(
    globalThis.__host.calls.some(([n, m]) => n === "toast" && m.includes("D:\\Workspace")),
    "success toast on confirm",
  );
  assert.deepEqual(lastIntent(), {
    enabled: true,
    parentDirectory: "D:\\Workspace",
    newBranch: "feature/user-auth",
    folderTemplate: "{branch}",
    fetchRemote: true,
  });

  // Theme colors actually applied.
  await click(container.querySelector("[data-action-badge]"));
  const search = inputs(container)[0];
  assert.equal(search.style.borderColor, rgb(LIGHT.colors.border));
  assert.equal(search.style.backgroundColor, rgb(LIGHT.colors.surface1));
  assert.equal(search.style.color, rgb(LIGHT.colors.foreground));
  assert.equal(search.dataset.placeholderColor, LIGHT.colors.foregroundMuted);
  assert.ok(!container.innerHTML.includes("rgb(76, 154, 255)"), "no hardcoded #4c9aff");

  // 3. Search filters; typed absolute path offers custom candidate.
  await type(search, "trees");
  assert.ok(chips(container).find((c) => c.textContent.includes("E:\\trees")), "filter keeps match");
  assert.ok(!chips(container).find((c) => c.textContent.includes("D:\\Workspace")), "filter drops others");
  await type(search, "G:\\custom");
  const custom = chips(container).find((c) => c.textContent.includes("使用自定义目录"));
  assert.ok(custom, "custom path candidate");
  await click(custom);
  assert.equal(lastIntent().parentDirectory, "D:\\Workspace", "custom path staged only");
  await click(chips(container).find((c) => c.textContent.trim() === "取消"));
  assert.equal(lastIntent().parentDirectory, "D:\\Workspace", "cancel discards staged change");
  await click(container.querySelector("[data-action-badge]"));

  // 4. Back to default directory: branch input stays, intent null, branch applies.
  await click(chips(container).find((c) => c.textContent.includes("默认目录")));
  assert.equal(inputs(container).length, 2, "branch input available in default mode");
  await type(inputs(container)[1], "fix/default-dir-branch");
  await click(chips(container).find((c) => c.textContent.trim() === "确认"));
  assert.equal(lastIntent(), null, "default directory sends no intent");
  assert.ok(
    globalThis.__host.calls.some(([n, v]) => n === "setBranch" && v === "fix/default-dir-branch"),
    "custom branch applies in default mode",
  );
  await act(async () => unmount());
}

// 5. Browse: native dialog selected.
{
  const { container, unmount } = await mount(LIGHT, [], {
    rpc: {
      "venom-worktree.pick-directory-native": async () => ({ status: "selected", path: "H:\\picked" }),
    },
  });
  await click(container.querySelector("[data-action-badge]"));
  await click(chips(container).find((c) => c.textContent.trim() === "Browse"));
  assert.equal(lastIntent(), null, "native pick staged only");
  await click(chips(container).find((c) => c.textContent.trim() === "确认"));
  assert.equal(lastIntent().parentDirectory, "H:\\picked", "native pick applied on confirm");
  await act(async () => unmount());
}

// 6. Browse: native cancelled keeps selection; unsupported falls back in-app.
{
  const { container, unmount } = await mount(LIGHT, ["D:\\worktrees"], {
    rpc: {
      "venom-worktree.pick-directory-native": async () => ({ status: "cancelled", path: null }),
    },
  });
  await click(container.querySelector("[data-action-badge]"));
  await click(chips(container).find((c) => c.textContent.trim() === "Browse"));
  assert.equal(lastIntent().parentDirectory, "D:\\worktrees", "native cancel keeps selection");
  await act(async () => unmount());
}
{
  const listings = {
    "D:\\worktrees": { path: "D:\\worktrees", parent: "D:\\", entries: [{ name: "sub", path: "D:\\worktrees\\sub" }] },
    "D:\\worktrees\\sub": { path: "D:\\worktrees\\sub", parent: "D:\\worktrees", entries: [] },
  };
  const { container, unmount } = await mount(LIGHT, ["D:\\worktrees"], {
    rpc: {
      "venom-worktree.pick-directory-native": async () => ({ status: "unsupported", path: null }),
      "venom-worktree.list-directories": async ({ path }) => listings[path],
    },
  });
  await click(container.querySelector("[data-action-badge]"));
  await click(chips(container).find((c) => c.textContent.trim() === "Browse"));
  assert.ok(container.textContent.includes("选择此目录"), "in-app browser fallback opens");
  await click(chips(container).find((c) => c.textContent.includes("sub")));
  assert.ok(container.textContent.includes("D:\\worktrees\\sub"), "navigated into subdir");
  await click(chips(container).find((c) => c.textContent.trim() === "选择此目录"));
  assert.equal(lastIntent().parentDirectory, "D:\\worktrees", "in-app pick staged only");
  await click(chips(container).find((c) => c.textContent.trim() === "确认"));
  assert.equal(lastIntent().parentDirectory, "D:\\worktrees\\sub", "in-app pick applied on confirm");
  await act(async () => unmount());
}

// 7. Favorite seeded, dark theme: specified mode, accent on selected row.
{
  const { container, unmount } = await mount(DARK, ["D:\\worktrees"]);
  assert.equal(container.querySelector("[data-action-badge]").textContent, "指定目录", "badge title is state-only");
  assert.equal(lastIntent().parentDirectory, "D:\\worktrees", "seeded favorite applies without opening modal");
  assert.equal(lastIntent().newBranch, "", "branch optional");
  await click(container.querySelector("[data-action-badge]"));
  assert.equal(inputs(container).length, 2, "search + branch inputs");
  const fav = chips(container).find((c) => c.textContent.includes("D:\\worktrees"));
  assert.equal(fav.dataset.selected, "true");
  assert.equal(fav.style.borderColor, rgb(DARK.colors.accent));
  assert.equal(inputs(container)[0].style.backgroundColor, rgb(DARK.colors.surface1));
  await act(async () => unmount());
}

// 8. Browse pending: button shows progress and repeat clicks don't stack dialogs.
{
  let pickCalls = 0;
  let resolvePick;
  const { container, unmount } = await mount(LIGHT, [], {
    rpc: {
      "venom-worktree.pick-directory-native": () => {
        pickCalls += 1;
        return new Promise((resolve) => {
          resolvePick = resolve;
        });
      },
    },
  });
  await click(container.querySelector("[data-action-badge]"));
  await click(chips(container).find((c) => c.textContent.trim() === "Browse"));
  const pending = chips(container).find((c) => c.textContent.trim() === "打开中…");
  assert.ok(pending, "Browse shows pending label while dialog is open");
  await click(pending);
  assert.equal(pickCalls, 1, "repeat click does not open another dialog");
  await act(async () => resolvePick({ status: "cancelled", path: null }));
  assert.ok(
    chips(container).some((c) => c.textContent.trim() === "Browse"),
    "Browse label restored after cancel",
  );
  await act(async () => unmount());
}

// 8. Long leaf name: badge title truncated to a fixed width.
{
  const { container, unmount } = await mount(LIGHT, [
    "D:\\Workspace\\catbox-worktree\\ubtechinc-user-service-v2",
  ]);
  assert.equal(
    container.querySelector("[data-action-badge]").textContent,
    "指定目录",
    "badge title stays narrow regardless of leaf length",
  );
  await act(async () => unmount());
}


// 9. Typed absolute path + 确认 without clicking the custom candidate applies it.
{
  const { container, unmount } = await mount(LIGHT, []);
  await click(container.querySelector("[data-action-badge]"));
  await type(inputs(container)[0], "G:\\typed-direct");
  await click(chips(container).find((c) => c.textContent.trim() === "确认"));
  assert.equal(lastIntent()?.parentDirectory, "G:\\typed-direct", "typed path applies on confirm");
  await act(async () => unmount());
}

// 10. Invalid branch name blocks confirm, modal stays open with error.
{
  const { container, unmount } = await mount(LIGHT, []);
  await click(container.querySelector("[data-action-badge]"));
  await type(inputs(container)[1], "feature/bad name..x");
  await click(chips(container).find((c) => c.textContent.trim() === "确认"));
  assert.ok(container.querySelector("[data-modal]"), "modal stays open on invalid branch");
  assert.ok(container.textContent.includes("分支名不合法"), "branch error shown");
  assert.ok(
    !globalThis.__host.calls.some(([n, v]) => n === "setBranch" && v === "feature/bad name..x"),
    "invalid branch never sent",
  );
  await act(async () => unmount());
}

// 11. Search with no matches shows an empty state, not a blank list.
{
  const { container, unmount } = await mount(LIGHT, []);
  await click(container.querySelector("[data-action-badge]"));
  await type(inputs(container)[0], "zzz-no-match");
  assert.ok(container.textContent.includes("没有匹配"), "empty search state shown");
  await act(async () => unmount());
}

// 12. Nonexistent parent directory blocks confirm via server check.
{
  const { container, unmount } = await mount(LIGHT, [], {
    rpc: {
      "venom-worktree.list-directories": async ({ path }) => ({
        path, parent: null, entries: [], error: "ENOENT: no such directory",
      }),
    },
  });
  await click(container.querySelector("[data-action-badge]"));
  await type(inputs(container)[0], "G:\\does-not-exist");
  await click(chips(container).find((c) => c.textContent.trim() === "确认"));
  assert.ok(container.querySelector("[data-modal]"), "modal stays open for missing directory");
  assert.ok(container.textContent.includes("不存在或无法访问"), "missing directory error shown");
  assert.equal(lastIntent(), null, "missing directory never applied");
  await act(async () => unmount());
}

// 13. Browse listing error: cannot select the broken directory.
{
  const { container, unmount } = await mount(LIGHT, ["D:\\gone"], {
    rpc: {
      "venom-worktree.pick-directory-native": async () => ({ status: "unsupported", path: null }),
      "venom-worktree.list-directories": async ({ path }) => ({
        path, parent: "D:\\", entries: [], error: "ENOENT",
      }),
    },
  });
  await click(container.querySelector("[data-action-badge]"));
  await click(chips(container).find((c) => c.textContent.trim() === "Browse"));
  assert.ok(container.textContent.includes("ENOENT"), "browse error shown");
  assert.ok(
    !chips(container).find((c) => c.textContent.trim() === "选择此目录"),
    "no select button for broken directory",
  );
  await act(async () => unmount());
}

// 14. Relative favorite in settings is not seeded as an enabled intent.
{
  const { container, unmount } = await mount(LIGHT, ["relative/path"]);
  assert.equal(container.querySelector("[data-action-badge]").textContent, "默认目录");
  assert.equal(lastIntent(), null, "relative favorite ignored");
  await act(async () => unmount());
}


// 15. Cancel discards draft; reopening shows committed selection again.
{
  const { container, unmount } = await mount(LIGHT, ["D:\\worktrees"]);
  await click(container.querySelector("[data-action-badge]"));
  await click(chips(container).find((c) => c.textContent.includes("默认目录")));
  await type(inputs(container)[1], "feature/discarded");
  await click(chips(container).find((c) => c.textContent.trim() === "取消"));
  await click(container.querySelector("[data-action-badge]"));
  assert.equal(
    chips(container).find((c) => c.textContent.includes("D:\\worktrees")).dataset.selected,
    "true",
    "reopen shows committed parent",
  );
  assert.equal(inputs(container)[1].value, "", "reopen discards draft branch");
  await act(async () => unmount());
}

// 16. Search filter text on confirm keeps the staged selection.
{
  const { container, unmount } = await mount(LIGHT, ["D:\\worktrees"]);
  await click(container.querySelector("[data-action-badge]"));
  await type(inputs(container)[0], "work");
  await click(chips(container).find((c) => c.textContent.trim() === "确认"));
  assert.equal(lastIntent()?.parentDirectory, "D:\\worktrees", "filter text is not a path choice");
  await act(async () => unmount());
}

// 17. Typed relative path blocks confirm.
{
  const { container, unmount } = await mount(LIGHT, []);
  await click(container.querySelector("[data-action-badge]"));
  await type(inputs(container)[0], "relative/path");
  await click(chips(container).find((c) => c.textContent.trim() === "确认"));
  assert.ok(container.querySelector("[data-modal]"), "modal stays open for relative path");
  assert.ok(container.textContent.includes("绝对路径"), "relative path error shown");
  await act(async () => unmount());
}

// 18. Trailing-slash / case variants dedupe and select as one candidate.
{
  const { container, unmount } = await mount(LIGHT, ["d:\\WORKTREES\\"], {
    workspaces: [
      { projectId: "p1", kind: "worktree", directory: "D:\\worktrees\\app.x", ref: { id: "w1" } },
    ],
    projects: [{ ref: { id: "p1" }, rootPath: "D:\\src\\my-app" }],
  });
  await click(container.querySelector("[data-action-badge]"));
  const matches = chips(container).filter((c) => c.textContent.toLowerCase().includes("worktrees"));
  assert.equal(matches.length, 1, "case/trailing-slash variants deduped");
  assert.equal(matches[0].dataset.selected, "true", "seeded variant shows selected");
  await act(async () => unmount());
}

// 19. Long candidate paths render single-line (ellipsized), note not squeezed.
{
  const { container, unmount } = await mount(LIGHT, [
    "D:\\Workspace\\catbox-worktree\\ubtechinc-user-service-v2",
  ]);
  await click(container.querySelector("[data-action-badge]"));
  const label = [...container.querySelectorAll("span")].find((el) =>
    el.textContent.includes("ubtechinc-user-service-v2"),
  );
  assert.equal(label.dataset.lines, "1", "candidate label single line");
  await act(async () => unmount());
}


// 20. Last choice was default directory: favorite must not re-enable specified mode.
{
  const { container, unmount } = await mount(LIGHT, ["D:\\worktrees"], { lastParent: "" });
  assert.equal(container.querySelector("[data-action-badge]").textContent, "默认目录");
  assert.equal(lastIntent(), null);
  await act(async () => unmount());
}

// 21. Custom branch is visible on the badge even in default-directory mode.
{
  const { container, unmount } = await mount(LIGHT, [], { lastParent: "" });
  await click(container.querySelector("[data-action-badge]"));
  await type(inputs(container)[1], "feature/visible");
  await click(chips(container).find((c) => c.textContent.trim() === "确认"));
  assert.ok(
    container.querySelector("[data-action-badge]").textContent.includes("分支"),
    "badge marks custom branch",
  );
  await act(async () => unmount());
}

// 22. Branch equal to source branch blocks confirm.
{
  const { container, unmount } = await mount(LIGHT, [], { lastParent: "" });
  await click(container.querySelector("[data-action-badge]"));
  await type(inputs(container)[1], "master");
  await click(chips(container).find((c) => c.textContent.trim() === "确认"));
  assert.ok(container.querySelector("[data-modal]"), "modal stays open");
  assert.ok(container.textContent.includes("源分支相同"), "same-branch error shown");
  await act(async () => unmount());
}

// 23. Confirm writes intent before reporting success (metadata call precedes toast).
{
  const { container, unmount } = await mount(LIGHT, [], { lastParent: "" });
  await click(container.querySelector("[data-action-badge]"));
  await type(inputs(container)[0], "G:\\awaited");
  await click(chips(container).find((c) => c.textContent.trim() === "确认"));
  const calls = globalThis.__host.calls;
  const intentAt = calls.findIndex(
    ([n, v]) => n === "setMetadata" && JSON.stringify(v).includes("awaited"),
  );
  const toastAt = calls.findIndex(([n]) => n === "toast");
  assert.ok(intentAt >= 0 && intentAt < toastAt, "intent written before toast");
  await act(async () => unmount());
}


// 24. Typed custom path: exactly one row selected, preview follows typed path.
{
  const { container, unmount } = await mount(LIGHT, [], { lastParent: "" });
  await click(container.querySelector("[data-action-badge]"));
  await type(inputs(container)[0], "G:\\typed-selected");
  await type(inputs(container)[1], "feature/x");
  const selected = chips(container).filter((c) => c.dataset.selected === "true");
  assert.equal(selected.length, 1, "exactly one selected row");
  assert.ok(selected[0].textContent.includes("typed-selected"), "typed row is the selected one");
  assert.ok(container.textContent.includes("G:\\typed-selected\\feature-x"), "preview follows typed path");
  await act(async () => unmount());
}

// 25. Current parent not among candidates still shows as a selected row.
{
  const { container, unmount } = await mount(LIGHT, [], { lastParent: "H:\\elsewhere" });
  await click(container.querySelector("[data-action-badge]"));
  const row = chips(container).find((c) => c.textContent.includes("H:\\elsewhere"));
  assert.ok(row, "current parent row present");
  assert.equal(row.dataset.selected, "true", "current parent row selected");
  await act(async () => unmount());
}

// 26. Filtering hides the selected row, but a summary line keeps it visible.
{
  const { container, unmount } = await mount(LIGHT, ["D:\\worktrees"], { lastParent: "D:\\worktrees" });
  await click(container.querySelector("[data-action-badge]"));
  await type(inputs(container)[0], "zzz-no-match");
  assert.ok(container.textContent.includes("已选：D:\\worktrees"), "selected summary visible while filtering");
  await act(async () => unmount());
}

console.log("ui.test: all assertions passed");

process.exit(0);
