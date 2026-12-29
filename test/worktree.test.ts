import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import {
  folderNameFromTemplate,
  isAbsolutePathLike,
  joinPreview,
  remoteFromBaseRef,
  worktreeSlug,
} from "../shared/naming.ts";
import { parseIntent } from "../shared/intent-core.ts";
import {
  workspaceCreateBefore,
  worktreeCreateAfter,
  worktreeCreateBefore,
} from "../server/worktree.ts";

function run(cwd: string, args: string[]) {
  return execFileSync("git", args, { cwd, encoding: "utf8" });
}

test("naming: repo + branch slug, Windows and POSIX previews", () => {
  assert.equal(folderNameFromTemplate("{branch}", "my-app", "feature/user auth"), "feature-user-auth");
  assert.equal(folderNameFromTemplate("{repo}.{branch}", "my-app", "feature/user auth"), "feature-user-auth", "legacy default migrates");
  assert.equal(folderNameFromTemplate("{repo}-{branch}", "my-app", "feature/x"), "my-app-feature-x", "custom template still works");
  assert.equal(joinPreview("D:\\worktrees", "my-app.feature-x"), "D:\\worktrees\\my-app.feature-x");
  assert.equal(joinPreview("/Users/venom/worktrees/", "my-app.feature-x"), "/Users/venom/worktrees/my-app.feature-x");
  assert.equal(isAbsolutePathLike("C:\\dev"), true);
  assert.equal(isAbsolutePathLike("relative/path"), false);
  assert.equal(remoteFromBaseRef("refs/remotes/origin/main", ["origin"]), "origin");
  assert.equal(remoteFromBaseRef("origin/main", ["origin"]), "origin");
  assert.equal(remoteFromBaseRef("refs/heads/main", ["origin"]), null);
});

test("intent: incomplete enabled intent fails closed", () => {
  assert.throws(
    () => parseIntent({ enabled: true, parentDirectory: "relative", newBranch: "feature/x" }),
    /绝对路径/,
  );
  // Empty newBranch is allowed: Paseo picks the name, folder derives from it.
  assert.equal(parseIntent({ enabled: true, parentDirectory: "/tmp", newBranch: "" })?.newBranch, "");
  assert.equal(parseIntent({ enabled: false }), null);
});

test("hooks: parent directory, fetch, exact branch, upstream removed", async () => {
  const root = mkdtempSync(join(tmpdir(), "venom-worktree-"));
  try {
    const remote = join(root, "remote.git");
    const seed = join(root, "seed");
    const repo = join(root, "my-app");
    const parent = join(root, "chosen-parent");
    mkdirSync(parent);
    run(root, ["init", "--bare", remote]);
    run(root, ["init", "-b", "main", seed]);
    run(seed, ["config", "user.email", "test@example.com"]);
    run(seed, ["config", "user.name", "Test"]);
    writeFileSync(join(seed, "README.md"), "hello\n");
    run(seed, ["add", "."]);
    run(seed, ["commit", "-m", "init"]);
    run(seed, ["remote", "add", "origin", remote]);
    run(seed, ["push", "-u", "origin", "main"]);
    run(root, ["clone", remote, repo]);

    const intent = {
      enabled: true,
      parentDirectory: parent,
      newBranch: "feature/user-auth",
      folderTemplate: "{branch}",
      fetchRemote: true,
    };
    await workspaceCreateBefore({
      request: {
        source: { kind: "worktree", cwd: repo, action: "branch-off" },
        metadata: { "venom.worktree": intent },
      },
    });
    const transformed = await worktreeCreateBefore({
      request: {
        kind: "branch-off",
        branch: "feature/user-auth",
        baseRef: "refs/remotes/origin/main",
        slug: "whatever",
        path: join(root, "default", "whatever"),
        repoRoot: repo,
        sourceCheckout: repo,
      },
    });
    assert.equal(transformed.path, join(parent, "feature-user-auth"));
    assert.equal(transformed.branch, "feature/user-auth");
    // Host slug rules: lowercase alphanumeric, hyphens, slashes only.
    assert.equal(transformed.slug, "feature/user-auth");
    assert.match(transformed.slug, /^[a-z0-9-/]+$/);

    // Simulate a host/Git configuration that sets upstream to origin/main.
    run(repo, ["worktree", "add", "-b", "feature/user-auth", transformed.path, "origin/main"]);
    const before = run(repo, ["config", "--get", "branch.feature/user-auth.remote"]).trim();
    assert.equal(before, "origin");

    await worktreeCreateAfter({
      worktree: { path: transformed.path, branch: "feature/user-auth", sourceCheckout: repo },
    });
    assert.throws(() => run(repo, ["config", "--get", "branch.feature/user-auth.remote"]));
    assert.throws(() => run(repo, ["config", "--get", "branch.feature/user-auth.merge"]));

    // Existing branch must not be reset or reused silently.
    await workspaceCreateBefore({
      request: {
        source: { kind: "worktree", cwd: repo, action: "branch-off" },
        metadata: { "venom.worktree": intent },
      },
    });
    await assert.rejects(
      worktreeCreateBefore({
        request: {
          kind: "branch-off",
          branch: "feature/user-auth",
          baseRef: "refs/remotes/origin/main",
          slug: "x",
          path: join(root, "default2"),
          repoRoot: repo,
          sourceCheckout: repo,
        },
      }),
      /目标目录已存在|分支已存在/,
    );
    // Auto branch: intent leaves the name to Paseo, folder derives from it.
    await workspaceCreateBefore({
      request: {
        source: { kind: "worktree", cwd: repo, action: "branch-off" },
        metadata: { "venom.worktree": { ...intent, newBranch: "" } },
      },
    });
    const auto = await worktreeCreateBefore({
      request: {
        kind: "branch-off",
        branch: "auto-branch-1",
        baseRef: "refs/remotes/origin/main",
        slug: "whatever",
        path: join(root, "default", "whatever"),
        repoRoot: repo,
        sourceCheckout: repo,
      },
    });
    assert.equal(auto.path, join(parent, "auto-branch-1"));
    assert.equal(auto.branch, "auto-branch-1");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

import { listDirectories, pickDirectoryNative, windowsPickScript } from "../server/directories.ts";
import { parentDirectoryOf } from "../shared/naming.ts";

test("parentDirectoryOf handles windows and posix paths", () => {
  assert.equal(parentDirectoryOf("D:\\Workspace\\my-app.feature-a"), "D:\\Workspace");
  assert.equal(parentDirectoryOf("D:\\my-app"), "D:\\");
  assert.equal(parentDirectoryOf("/home/venom/trees/my-app.x"), "/home/venom/trees");
  assert.equal(parentDirectoryOf("/my-app"), "/");
  assert.equal(parentDirectoryOf("relative"), null);
});

test("listDirectories lists subdirectories only and reports errors", () => {
  const root = mkdtempSync(join(tmpdir(), "venom-dirs-"));
  mkdirSync(join(root, "alpha"));
  mkdirSync(join(root, "beta"));
  writeFileSync(join(root, "file.txt"), "x");
  symlinkSync(join(root, "alpha"), join(root, "linked"));
  symlinkSync(join(root, "file.txt"), join(root, "file-link"));
  const listing = listDirectories(root);
  assert.deepEqual(listing.entries.map((e) => e.name), ["alpha", "beta", "linked"]);
  assert.equal(listing.parent, dirname(root));
  const missing = listDirectories(join(root, "nope"));
  assert.ok(missing.error, "missing path reports error");
  assert.deepEqual(missing.entries, []);
});

test("windowsPickScript owns the dialog with a TopMost form and escapes quotes", () => {
  const script = windowsPickScript("D:\\o'brien");
  assert.ok(script.includes("$owner.TopMost = $true"));
  assert.ok(script.includes("$dialog.ShowDialog($owner)"));
  assert.ok(script.includes("$dialog.SelectedPath = 'D:\\o''brien'"));
  assert.ok(!windowsPickScript("").includes("SelectedPath ="));
});

test("pickDirectoryNative is unsupported on linux", async () => {
  const result = await pickDirectoryNative("", "linux");
  assert.equal(result.status, "unsupported");
  assert.equal(result.path, null);
});


test("worktreeSlug satisfies host slug rules for dotted/uppercase branches", () => {
  assert.equal(worktreeSlug("Feature/User.Auth_v2"), "feature/user-auth-v2");
  assert.equal(worktreeSlug("fix--double..dots"), "fix-double-dots");
  assert.match(worktreeSlug("Release/2026.12"), /^[a-z0-9-/]+$/);
});

test("slug: truncation never leaves trailing slash or hyphen", () => {
  const branch = `${"a".repeat(99)}/b`;
  assert.ok(!/[-/]$/.test(worktreeSlug(branch)));
  assert.ok(worktreeSlug(branch).length <= 100);
});
