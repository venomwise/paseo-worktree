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

async function mount(theme, favorites) {
  globalThis.__host = { favorites, calls: [] };
  const view = renderField(theme);
  await act(async () => view.render());
  return view;
}
const inputs = (c) => [...c.querySelectorAll("input")];
const chips = (c) => [...c.querySelectorAll("button")];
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

// 1. No favorites, light theme: default-directory mode, one input, null intent.
{
  const { container, unmount } = await mount(LIGHT, []);
  assert.equal(chips(container)[0].dataset.selected, "true", "默认目录 chip selected");
  assert.equal(inputs(container).length, 1, "only parent input in default mode");
  assert.equal(lastIntent(), null, "native flow sends null intent");

  // 2. Type a parent path and a branch: specified mode with full intent.
  await type(inputs(container)[0], "D:\\worktrees");
  assert.equal(inputs(container).length, 2, "branch input appears");
  await type(inputs(container)[1], "feature/user-auth");
  assert.deepEqual(lastIntent(), {
    enabled: true,
    parentDirectory: "D:\\worktrees",
    newBranch: "feature/user-auth",
    folderTemplate: "{repo}.{branch}",
    fetchRemote: true,
  });
  assert.ok(container.textContent.includes("D:\\worktrees\\my-app.feature-user-auth"), "preview path");
  assert.ok(container.textContent.includes("源分支 origin/master"), "base label shortened");

  // Theme colors actually applied, no hardcoded palette left.
  const parent = inputs(container)[0];
  assert.equal(parent.style.borderColor, rgb(LIGHT.colors.border));
  assert.equal(parent.style.backgroundColor, rgb(LIGHT.colors.surface1));
  assert.equal(parent.style.color, rgb(LIGHT.colors.foreground));
  assert.equal(parent.dataset.placeholderColor, LIGHT.colors.foregroundMuted);
  assert.ok(!container.innerHTML.includes("rgb(76, 154, 255)"), "no hardcoded #4c9aff");

  // 3. Back to default directory: branch input hides, intent null again.
  await click(chips(container)[0]);
  assert.equal(inputs(container).length, 1);
  assert.equal(lastIntent(), null);
  await act(async () => unmount());
}

// 4. Favorite seeded, dark theme: specified mode, accent on selected chip.
{
  const { container, unmount } = await mount(DARK, ["D:\\worktrees"]);
  assert.equal(inputs(container).length, 2, "seeded favorite enables specified mode");
  const fav = chips(container).find((c) => c.textContent.includes("D:\\worktrees"));
  assert.equal(fav.dataset.selected, "true");
  assert.equal(fav.style.borderColor, rgb(DARK.colors.accent));
  assert.equal(inputs(container)[0].style.backgroundColor, rgb(DARK.colors.surface1));
  await act(async () => unmount());
}

// 5. Relative parent path: themed error.
{
  const { container, unmount } = await mount(LIGHT, []);
  await type(inputs(container)[0], "relative/path");
  const err = [...container.querySelectorAll("span")].find((s) => s.textContent.includes("绝对路径"));
  assert.ok(err, "error shown");
  assert.equal(err.style.color, rgb(LIGHT.colors.statusDanger));
  await act(async () => unmount());
}

console.log("ui.test: all assertions passed");

process.exit(0);
