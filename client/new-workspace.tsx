import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  useNewWorkspace,
  useProjects,
  useProject,
  useRpc,
  useSettings,
  useWorkspaces,
  type PluginNewWorkspaceItemProps,
} from "@getpaseo/plugin/client";
import { Action, Modal, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { METADATA_KEY, worktreeSettings } from "../shared/intent.ts";
import {
  DEFAULT_FOLDER_TEMPLATE,
  LEGACY_FOLDER_TEMPLATE,
  directoryKey,
  isValidBranchName,
  folderNameFromTemplate,
  isAbsolutePathLike,
  joinPreview,
  parentDirectoryOf,
  slugifyBranch,
} from "../shared/naming.ts";
import { listDirectoriesRpc, pickDirectoryNativeRpc } from "../shared/rpc.ts";

// On desktop the host draws plugin items inline in the native badge row, so
// the item is a single host Action badge showing the chosen directory; all
// fields live in a Modal. It only appears for a new worktree branched off a
// branch: local directory and existing-worktree choices reach the plugin as
// isolation "local", and a change-request checkout has a change-request
// baseRef; both render nothing and send no intent. The native source-branch
// badge cannot be hidden by a plugin, so source selection stays there and
// the modal only handles parent directory + new branch. Parent candidates
// come from the current project's existing worktrees, favorites and the
// project root's parent; Browse tries the OS folder dialog on the daemon
// first and falls back to an in-app directory browser. The new branch is
// optional; empty lets Paseo pick the name. Colors come from the host
// theme; no fontFamily is set, so text uses the host's font.

const inputStyle = {
  borderWidth: 1,
  borderRadius: 8,
  paddingHorizontal: 10,
  paddingVertical: 6,
  fontSize: 13,
} as const;

type ThemeColors = PluginNewWorkspaceItemProps["theme"]["colors"];

const FALLBACK_COLORS: ThemeColors = {
  surface0: "#1c1c1e",
  surface1: "#2c2c2e",
  surface2: "#3a3a3c",
  border: "#48484a",
  foreground: "#f2f2f7",
  foregroundMuted: "#aeaeb2",
  accent: "#0a84ff",
  accentForeground: "#ffffff",
  statusSuccess: "#30d158",
  statusWarning: "#ffd60a",
  statusDanger: "#ff453a",
};

interface Candidate {
  path: string; // "" means the Paseo default directory
  label: string;
  note: string;
}

function CandidateRow({
  candidate,
  selected,
  onPress,
  colors,
}: {
  candidate: Candidate;
  selected: boolean;
  onPress: () => void;
  colors: ThemeColors;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        borderWidth: 1,
        borderColor: selected ? colors.accent : colors.border,
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 7,
        backgroundColor: selected ? colors.surface2 : colors.surface1,
      }}
    >
      <Text style={{ fontSize: 13, color: colors.accent }}>{selected ? "✓" : " "}</Text>
      <Text
        selectable
        numberOfLines={1}
        ellipsizeMode="middle"
        style={{ flex: 1, fontSize: 13, color: colors.foreground }}
      >
        {candidate.label}
      </Text>
      {candidate.note ? (
        <Text numberOfLines={1} style={{ fontSize: 12, color: colors.foregroundMuted }}>
          {candidate.note}
        </Text>
      ) : null}
    </Pressable>
  );
}

interface Listing {
  path: string;
  parent: string | null;
  entries: { name: string; path: string }[];
  error?: string;
}

export function VenomWorktreeField(props: PluginNewWorkspaceItemProps) {
  const colors = props.theme?.colors ?? FALLBACK_COLORS;
  const newWorkspace = useNewWorkspace();
  const settings = useSettings(worktreeSettings);
  const toast = useToast();
  const listDirectories = useRpc(listDirectoriesRpc);
  const pickNative = useRpc(pickDirectoryNativeRpc);
  const [parentDirectory, setParentDirectory] = useState("");
  const [newBranch, setNewBranch] = useState("");
  const [folderTemplate, setFolderTemplate] = useState(DEFAULT_FOLDER_TEMPLATE);
  const [fetchRemote, setFetchRemote] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [browse, setBrowse] = useState<Listing | null>(null);
  const [browseError, setBrowseError] = useState<string | null>(null);
  // Modal edits are staged: nothing applies until 确认, 取消 discards.
  const [draftParent, setDraftParent] = useState("");
  const [draftBranch, setDraftBranch] = useState("");
  const [browsePending, setBrowsePending] = useState(false);
  const [confirmPending, setConfirmPending] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const branchConfirmed = useRef(false);
  const modalOpenRef = useRef(false);
  const browseSeq = useRef(0);
  const seededParent = useRef("");
  const prevProjectId = useRef<string | null>(null);
  const seeded = useRef(false);

  const projectId = newWorkspace.project?.id ?? null;
  const worktreeGroups = useWorkspaces({
    where: (w) => w.projectId === projectId && w.kind === "worktree",
    groupBy: (w) => parentDirectoryOf(w.directory) ?? w.directory,
  });
  const projectRefs = useProjects({ where: (p) => p.ref.id === projectId });
  const project = useProject(
    Array.isArray(projectRefs) && projectRefs[0]
      ? projectRefs[0]
      : { kind: "project", key: "", hostId: "", id: "" },
  );

  const themedInputStyle = {
    ...inputStyle,
    borderColor: colors.border,
    backgroundColor: colors.surface1,
    color: colors.foreground,
  } as const;
  const favorites = settings.status === "ready" ? settings.values.parentDirectories : [];
  const applicable =
    newWorkspace.isolation === "worktree" && newWorkspace.baseRef?.type !== "change-request";
  const enabled = applicable && parentDirectory.trim() !== "";
  const typedPath = isAbsolutePathLike(query.trim()) ? query.trim() : "";
  const effectiveDraftParent = typedPath || draftParent;
  const parentValid = isAbsolutePathLike(effectiveDraftParent);
  const draftEnabled = effectiveDraftParent.trim() !== "";

  useEffect(() => {
    if (settings.status !== "ready") return;
    setFolderTemplate(
      !settings.values.folderTemplate ||
        settings.values.folderTemplate === LEGACY_FOLDER_TEMPLATE
        ? DEFAULT_FOLDER_TEMPLATE
        : settings.values.folderTemplate,
    );
    setFetchRemote(settings.values.fetchRemote);
    if (seeded.current) return;
    seeded.current = true;
    // Last explicit choice wins, including "default directory" ("");
    // favorites only seed before any choice was ever remembered.
    const last = settings.values.lastParentDirectory;
    const initial =
      last !== null && last !== undefined
        ? isAbsolutePathLike(last)
          ? last
          : ""
        : (settings.values.parentDirectories.find((path) => isAbsolutePathLike(path)) ?? "");
    seededParent.current = initial;
    setParentDirectory(initial);
  }, [settings]);

  // Switching project must not carry a custom branch/parent from the last one.
  useEffect(() => {
    if (prevProjectId.current === null) {
      prevProjectId.current = projectId;
      return;
    }
    if (prevProjectId.current !== projectId) {
      prevProjectId.current = projectId;
      branchConfirmed.current = false;
      setNewBranch("");
      setParentDirectory(seededParent.current);
      setModalOpen(false);
      modalOpenRef.current = false;
    }
  }, [projectId]);

  const candidates = useMemo<Candidate[]>(() => {
    const seen = new Set<string>();
    const list: Candidate[] = [];
    const push = (path: string, note: string) => {
      const key = directoryKey(path);
      if (seen.has(key)) return;
      seen.add(key);
      list.push({ path, label: path || "默认目录", note });
    };
    const groups = Array.isArray(worktreeGroups) ? worktreeGroups : [];
    [...groups]
      .sort((a, b) => b.items.length - a.items.length)
      .forEach((group) => push(group.key, `当前项目 ${group.items.length} 个 worktree`));
    push("", "Paseo 默认位置");
    favorites.forEach((path) => push(path, "常用目录"));
    const rootParent = project?.rootPath ? parentDirectoryOf(project.rootPath) : null;
    if (rootParent) push(rootParent, "项目目录的父级");
    return list;
  }, [worktreeGroups, favorites, project?.rootPath]);

  const visibleCandidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? candidates.filter(
          (c) => c.label.toLowerCase().includes(q) || c.note.toLowerCase().includes(q),
        )
      : candidates;
    const custom = query.trim();
    if (
      custom &&
      isAbsolutePathLike(custom) &&
      !candidates.some((c) => directoryKey(c.path) === directoryKey(custom))
    ) {
      return [{ path: custom, label: custom, note: "使用自定义目录" }, ...filtered];
    }
    if (
      !custom &&
      draftParent.trim() &&
      !candidates.some((c) => directoryKey(c.path) === directoryKey(draftParent))
    ) {
      return [
        { path: draftParent.trim(), label: draftParent.trim(), note: "当前选择" },
        ...filtered,
      ];
    }
    return filtered;
  }, [candidates, query, draftParent]);

  const preview = useMemo(() => {
    if (!draftEnabled || !draftBranch.trim()) return null;
    try {
      const repoName = newWorkspace.project?.name || "repo";
      const folder = folderNameFromTemplate(folderTemplate, repoName, draftBranch);
      return joinPreview(effectiveDraftParent, folder);
    } catch {
      return null;
    }
  }, [draftEnabled, folderTemplate, draftBranch, newWorkspace.project?.name, effectiveDraftParent]);

  useEffect(() => {
    const intent = enabled
      ? {
          enabled: true,
          parentDirectory: parentDirectory.trim(),
          newBranch: newBranch.trim(),
          folderTemplate,
          fetchRemote,
        }
      : null;
    void newWorkspace.setMetadata({ [METADATA_KEY]: intent }).catch(() => undefined);
    if (applicable && branchConfirmed.current) {
      void newWorkspace.setBranch(newBranch.trim() || null).catch(() => undefined);
    }
    // newWorkspace commands act on current screen state; local fields are the source here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applicable, enabled, fetchRemote, folderTemplate, newBranch, parentDirectory]);

  async function rememberParent(path: string) {
    if (settings.status !== "ready" || !settings.values.rememberParent) return;
    const chosen = path.trim();
    const favorites =
      chosen && isAbsolutePathLike(chosen)
        ? [chosen, ...settings.values.parentDirectories.filter((item) => directoryKey(item) !== directoryKey(chosen))].slice(0, 8)
        : settings.values.parentDirectories;
    if (
      settings.values.lastParentDirectory === chosen &&
      favorites === settings.values.parentDirectories
    ) {
      return;
    }
    await settings
      .save(
        { ...settings.values, parentDirectories: favorites, lastParentDirectory: chosen },
        settings.revision,
      )
      .catch(() => undefined);
  }

  function chooseParent(path: string) {
    setDraftParent(path);
    setQuery("");
  }

  function openModal() {
    setConfirmError(null);
    setDraftParent(parentDirectory);
    setDraftBranch(newBranch);
    setBrowse(null);
    setQuery("");
    modalOpenRef.current = true;
    setModalOpen(true);
  }

  async function confirmModal() {
    if (confirmPending || browsePending) return;
    // A typed absolute path in the search box counts as the choice even
    // without clicking the custom candidate row.
    const typed = query.trim();
    const parent = (typed && isAbsolutePathLike(typed) ? typed : draftParent).trim();
    const branch = draftBranch.trim();
    if (typed && !isAbsolutePathLike(typed) && directoryKey(typed) !== directoryKey(draftParent)) {
      // Search text that is neither a path nor the current selection is a
      // filter, not a choice; only block when it looks like a path attempt.
      if (/[\\/]/.test(typed)) {
        setConfirmError("父目录必须是绝对路径，如 D:\\worktrees");
        return;
      }
    }
    if (parent && !isAbsolutePathLike(parent)) {
      setConfirmError("父目录必须是绝对路径，如 D:\\worktrees");
      return;
    }
    if (branch && !isValidBranchName(branch)) {
      setConfirmError("分支名不合法：不能含空格、..、~^:?*[\\ 等字符");
      return;
    }
    if (branch && !slugifyBranch(branch)) {
      setConfirmError("分支名无法生成文件夹名，请包含字母或数字");
      return;
    }
    const sourceLocal = baseLabel.includes("/")
      ? baseLabel.split("/").slice(1).join("/")
      : baseLabel;
    if (branch && (branch === baseLabel || branch === sourceLocal)) {
      setConfirmError("新分支不能与源分支相同");
      return;
    }
    if (parent) {
      setConfirmPending(true);
      try {
        const listing = await listDirectories({ path: parent });
        if (listing.error) {
          setConfirmError(`父目录不存在或无法访问：${parent}`);
          return;
        }
        if (branch) {
          const folder = folderNameFromTemplate(
            folderTemplate,
            newWorkspace.project?.name || "repo",
            branch,
          );
          if (listing.entries.some((entry) => directoryKey(entry.name) === directoryKey(folder))) {
            setConfirmError(`目标目录已存在：${joinPreview(parent, folder)}`);
            return;
          }
        }
      } catch {
        // RPC unavailable: let creation surface the real error.
      } finally {
        setConfirmPending(false);
      }
    }
    setConfirmError(null);
    branchConfirmed.current = true;
    // Write intent/branch to the host before reporting success, so sending
    // the first prompt immediately cannot race ahead of the metadata.
    try {
      await newWorkspace.setMetadata({
        [METADATA_KEY]: parent
          ? { enabled: true, parentDirectory: parent, newBranch: branch, folderTemplate, fetchRemote }
          : null,
      });
      await newWorkspace.setBranch(branch || null);
    } catch {
      setConfirmError("写入 Paseo 失败，请重试");
      return;
    }
    setParentDirectory(parent);
    setNewBranch(branch);
    void rememberParent(parent);
    modalOpenRef.current = false;
    setModalOpen(false);
    setBrowse(null);
    setQuery("");
    toast.show(
      parent
        ? `已指定父目录 ${parent}${branch ? ` · 新分支 ${branch}` : ""}`
        : `已切换为默认目录${branch ? ` · 新分支 ${branch}` : ""}`,
      { variant: "success" },
    );
  }

  async function openBrowseList(path: string) {
    const seq = ++browseSeq.current;
    try {
      const listing = await listDirectories({ path });
      if (seq !== browseSeq.current || !modalOpenRef.current) return;
      setBrowse(listing);
      setBrowseError(listing.error ?? null);
    } catch (error) {
      if (seq !== browseSeq.current || !modalOpenRef.current) return;
      setBrowseError(error instanceof Error ? error.message : String(error));
    }
  }

  async function onBrowse() {
    // The native dialog can take a moment to appear (and up to the RPC
    // timeout when nobody is at the daemon screen); guard against stacking
    // multiple dialogs from repeated clicks.
    if (browsePending) return;
    setBrowsePending(true);
    setBrowseError(null);
    try {
      const result = await pickNative({ initialPath: draftParent.trim() });
      if (!modalOpenRef.current) return;
      if (result.status === "selected" && result.path) {
        chooseParent(result.path);
        return;
      }
      if (result.status === "cancelled") return;
      // unsupported/error: fall back to the in-app browser below.
    } catch {
      // fall through to in-app browser
    } finally {
      setBrowsePending(false);
    }
    const start =
      draftParent.trim() ||
      (project?.rootPath ? parentDirectoryOf(project.rootPath) ?? "" : "");
    await openBrowseList(start);
  }

  const baseLabel = (
    newWorkspace.baseRef?.type === "branch"
      ? newWorkspace.baseRef.name
      : newWorkspace.baseRef?.type === "change-request"
        ? `#${newWorkspace.baseRef.number}`
        : "尚未选择"
  ).replace(/^refs\/remotes\//, "");

  if (!applicable) return null;

  // Badge stays state-only: any directory name makes it squeeze native
  // controls. The full path is one click away in the modal.
  const badgeTitle = `${enabled ? "指定目录" : "默认目录"}${newBranch.trim() ? "·分支" : ""}`;

  return (
    <>
      <Action title={badgeTitle} icon="FolderGit2" onPress={openModal} />
      <Modal
        title="指定 worktree 目录"
        open={modalOpen}
        onOpenChange={(open) => {
          modalOpenRef.current = open;
          setModalOpen(open);
          if (!open) {
            setBrowse(null);
            setQuery("");
          }
        }}
      >
        <Modal.Content>
          {browse ? (
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setBrowse(null)}
                  style={{
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 8,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    backgroundColor: colors.surface1,
                  }}
                >
                  <Text style={{ fontSize: 13, color: colors.foreground }}>← 返回</Text>
                </Pressable>
                <Text selectable numberOfLines={1} ellipsizeMode="middle" style={{ flex: 1, fontSize: 13, color: colors.foreground }}>
                  {browse.path || "选择盘符"}
                </Text>
                {browse.path && !browseError ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      chooseParent(browse.path);
                      setBrowse(null);
                    }}
                    style={{
                      borderWidth: 1,
                      borderColor: colors.accent,
                      borderRadius: 8,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      backgroundColor: colors.surface2,
                    }}
                  >
                    <Text style={{ fontSize: 13, color: colors.foreground }}>选择此目录</Text>
                  </Pressable>
                ) : null}
              </View>
              {browseError ? (
                <Text style={{ fontSize: 12, color: colors.statusDanger }}>{browseError}</Text>
              ) : null}
              <ScrollView style={{ maxHeight: 340 }}>
                <View style={{ gap: 6 }}>
                  {browse.parent !== null ? (
                    <CandidateRow
                      candidate={{ path: browse.parent, label: "..", note: "上一级" }}
                      selected={false}
                      onPress={() => void openBrowseList(browse.parent ?? "")}
                      colors={colors}
                    />
                  ) : null}
                  {browse.entries.map((entry) => (
                    <CandidateRow
                      key={entry.path}
                      candidate={{ path: entry.path, label: entry.name, note: "" }}
                      selected={directoryKey(entry.path) === directoryKey(draftParent)}
                      onPress={() => void openBrowseList(entry.path)}
                      colors={colors}
                    />
                  ))}
                  {browse.entries.length === 0 && !browseError ? (
                    <Text style={{ fontSize: 12, color: colors.foregroundMuted }}>
                      此目录下没有子目录
                    </Text>
                  ) : null}
                </View>
              </ScrollView>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="搜索目录或输入绝对路径"
                  onSubmitEditing={() => {
                    const typed = query.trim();
                    if (isAbsolutePathLike(typed)) chooseParent(typed);
                    else if (visibleCandidates[0]) chooseParent(visibleCandidates[0].path);
                  }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholderTextColor={colors.foregroundMuted}
                  style={{ ...themedInputStyle, flex: 1 }}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: browsePending }}
                  disabled={browsePending}
                  onPress={() => void onBrowse()}
                  style={{
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 8,
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    backgroundColor: colors.surface1,
                    justifyContent: "center",
                    opacity: browsePending ? 0.5 : 1,
                  }}
                >
                  <Text style={{ fontSize: 13, color: colors.foreground }}>
                    {browsePending ? "打开中…" : "Browse"}
                  </Text>
                </Pressable>
              </View>
              {browseError ? (
                <Text style={{ fontSize: 12, color: colors.statusDanger }}>{browseError}</Text>
              ) : null}
              <Text
                numberOfLines={1}
                ellipsizeMode="middle"
                style={{ fontSize: 12, color: colors.foregroundMuted }}
              >
                已选：{effectiveDraftParent.trim() || "默认目录"}
              </Text>
              <ScrollView style={{ maxHeight: 300 }}>
                <View style={{ gap: 6 }}>
                  {visibleCandidates.length === 0 ? (
                    <Text style={{ fontSize: 12, color: colors.foregroundMuted }}>
                      没有匹配的目录，可输入绝对路径或点 Browse 选择
                    </Text>
                  ) : null}
                  {visibleCandidates.map((candidate) => (
                    <CandidateRow
                      key={candidate.path || "__default__"}
                      candidate={candidate}
                      selected={
                        directoryKey(candidate.path) === directoryKey(effectiveDraftParent)
                      }
                      onPress={() => chooseParent(candidate.path)}
                      colors={colors}
                    />
                  ))}
                </View>
              </ScrollView>
              {draftEnabled && !parentValid ? (
                <Text style={{ fontSize: 12, color: colors.statusDanger }}>
                  父目录必须是绝对路径，如 D:\worktrees
                </Text>
              ) : null}
              {draftEnabled && project?.rootPath && directoryKey(effectiveDraftParent).startsWith(`${directoryKey(project.rootPath)}/`) ? (
                <Text style={{ fontSize: 12, color: colors.statusWarning }}>
                  注意：父目录在项目目录内部，新 worktree 会嵌在仓库里
                </Text>
              ) : null}
              {confirmError ? (
                <Text style={{ fontSize: 12, color: colors.statusDanger }}>{confirmError}</Text>
              ) : null}
              <TextInput
                value={draftBranch}
                onChangeText={setDraftBranch}
                placeholder="新分支，如 feature/user-auth（可不填）"
                onSubmitEditing={() => void confirmModal()}
                autoCapitalize="none"
                autoCorrect={false}
                placeholderTextColor={colors.foregroundMuted}
                style={themedInputStyle}
              />
              <Text selectable style={{ fontSize: 12, color: colors.foregroundMuted }}>
                源分支 {baseLabel}（外面原生选择）
                {draftEnabled
                  ? preview
                    ? ` · 目标 ${preview} · 新分支不 track 源分支`
                    : ` · 目标 ${joinPreview(effectiveDraftParent, "<自动分支名>")} · 新分支不填则由 Paseo 自动命名`
                  : " · 当前走 Paseo 默认目录，新分支不填则由 Paseo 自动命名"}
              </Text>
              <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    modalOpenRef.current = false;
                    setModalOpen(false);
                    setBrowse(null);
                    setQuery("");
                  }}
                  style={{
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 8,
                    paddingHorizontal: 16,
                    paddingVertical: 7,
                    backgroundColor: colors.surface1,
                  }}
                >
                  <Text style={{ fontSize: 13, color: colors.foreground }}>取消</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: confirmPending || browsePending }}
                  disabled={confirmPending || browsePending}
                  onPress={() => void confirmModal()}
                  style={{
                    borderWidth: 1,
                    borderColor: colors.accent,
                    borderRadius: 8,
                    paddingHorizontal: 16,
                    paddingVertical: 7,
                    backgroundColor: colors.accent,
                    opacity: confirmPending || browsePending ? 0.5 : 1,
                  }}
                >
                  <Text style={{ fontSize: 13, color: colors.accentForeground }}>
                    {confirmPending ? "校验中…" : "确认"}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        </Modal.Content>
      </Modal>
    </>
  );
}
