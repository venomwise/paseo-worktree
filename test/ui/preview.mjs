import { build } from "esbuild";
import { JSDOM } from "jsdom";
import fs from "node:fs";
const bundle = await build({ entryPoints: ["test/ui/entry.tsx"], bundle: true, write: false, format: "cjs", platform: "browser", jsx: "automatic",
  plugins: [{ name: "m", setup(b){ b.onResolve({filter:/^(react-native|@getpaseo\/plugin\/client(\/ui)?)$/},()=>({path:process.cwd()+"/test/ui/mocks.tsx"})); } }] });
const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost" });
globalThis.window = dom.window; globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement; globalThis.Node = dom.window.Node;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
new Function("module","exports","require", bundle.outputFiles[0].text)({exports:{}},{},()=>{throw new Error("x")});
const act = globalThis.__act, renderField = globalThis.__renderField;
const LIGHT={colors:{surface0:"#ffffff",surface1:"#f5f5f5",surface2:"#e8e8e8",border:"#d0d0d0",foreground:"#111111",foregroundMuted:"#666666",accent:"#0066cc",accentForeground:"#fff",statusSuccess:"#1a7f37",statusWarning:"#9a6700",statusDanger:"#cf222e"}};
const DARK={colors:{surface0:"#16161a",surface1:"#1f1f24",surface2:"#2a2a31",border:"#3a3a42",foreground:"#ececf1",foregroundMuted:"#9a9aa5",accent:"#7c5cff",accentForeground:"#fff",statusSuccess:"#3fb950",statusWarning:"#d29922",statusDanger:"#f85149"}};
let sections="";
for (const [name,theme] of [["浅色主题（mock）",LIGHT],["深色主题（mock）",DARK]]) {
  globalThis.__host={favorites:["D:\\worktrees"],calls:[],
    workspaces:[
      {projectId:"p1",kind:"worktree",directory:"D:\\Workspace\\my-app.feature-a",ref:{id:"w1"}},
      {projectId:"p1",kind:"worktree",directory:"D:\\Workspace\\my-app.fix-b",ref:{id:"w2"}},
    ],
    projects:[{ref:{id:"p1"},rootPath:"D:\\src\\my-app"}]};
  const view=renderField(theme); await act(async()=>view.render());
  const badgeHtml=view.container.innerHTML;
  await act(async()=>view.container.querySelector("[data-action-badge]").click());
  // type branch to show preview line
  const branch=view.container.querySelectorAll("input")[1];
  const setter=Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value").set;
  await act(async()=>{ setter.call(branch,"feature/user-auth"); branch.dispatchEvent(new dom.window.Event("input",{bubbles:true})); });
  sections+=`<h3 style="font-family:sans-serif">${name}</h3><div style="background:${theme.colors.surface0};padding:16px;border:1px solid #8884;border-radius:12px;max-width:760px"><div style="font-family:sans-serif;margin-bottom:12px">badge 行里只有一个：${badgeHtml}</div>${view.container.innerHTML}</div>`;
  await act(async()=>view.unmount());
}
fs.mkdirSync("preview",{recursive:true});
fs.writeFileSync("preview/ui-preview.html",`<!doctype html><meta charset="utf-8"><body style="margin:24px">${sections}<p style="font-family:sans-serif;color:#888">mock 宿主渲染的真实组件；主题色为示例值，实际跟随 Paseo 主题。字体为浏览器默认，实际跟随宿主。</p></body>`);
console.log("preview written");
process.exit(0);
