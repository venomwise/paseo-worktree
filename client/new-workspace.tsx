import { useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useNewWorkspace, useSettings } from "@getpaseo/plugin/client";
import { Combobox, TextInput, Toggle } from "@getpaseo/plugin/client/ui";
import { METADATA_KEY, worktreeSettings } from "../shared/intent.ts";
import {
  DEFAULT_FOLDER_TEMPLATE,
  folderNameFromTemplate,
  isAbsolutePathLike,
  joinPreview,
} from "../shared/naming.ts";

export function VenomWorktreeField() {
  const newWorkspace = useNewWorkspace();
  const settings = useSettings(worktreeSettings);
  const [enabled, setEnabled] = useState(true);
  const [parentDirectory, setParentDirectory] = useState("");
  const [newBranch, setNewBranch] = useState("");
  const [folderTemplate, setFolderTemplate] = useState(DEFAULT_FOLDER_TEMPLATE);
  const [fetchRemote, setFetchRemote] = useState(true);
  const seeded = useRef(false);

  const favorites = settings.status === "ready" ? settings.values.parentDirectories : [];

  useEffect(() => {
    if (seeded.current || settings.status !== "ready") return;
    seeded.current = true;
    setParentDirectory(settings.values.parentDirectories[0] ?? "");
    setFolderTemplate(settings.values.folderTemplate || DEFAULT_FOLDER_TEMPLATE);
    setFetchRemote(settings.values.fetchRemote);
  }, [settings]);

  const preview = useMemo(() => {
    if (!enabled || !parentDirectory.trim() || !newBranch.trim()) return null;
    try {
      const repoName = newWorkspace.project?.name || "repo";
      const folder = folderNameFromTemplate(folderTemplate, repoName, newBranch);
      return joinPreview(parentDirectory, folder);
    } catch {
      return null;
    }
  }, [enabled, folderTemplate, newBranch, newWorkspace.project?.name, parentDirectory]);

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
    if (enabled) {
      void newWorkspace.setIsolation("worktree").catch(() => undefined);
      void newWorkspace.setBranch(newBranch.trim() || null).catch(() => undefined);
    }
    // newWorkspace commands act on current screen state; local fields are the source here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, fetchRemote, folderTemplate, newBranch, parentDirectory]);

  async function chooseParent(path: string) {
    const chosen = path.trim();
    setParentDirectory(chosen);
    if (
      settings.status === "ready" &&
      settings.values.rememberParent &&
      isAbsolutePathLike(chosen)
    ) {
      const next = [chosen, ...settings.values.parentDirectories.filter((item) => item !== chosen)].slice(0, 8);
      await settings.save({ ...settings.values, parentDirectories: next }, settings.revision);
    }
  }

  const baseLabel =
    newWorkspace.baseRef?.type === "branch"
      ? newWorkspace.baseRef.name
      : newWorkspace.baseRef?.type === "change-request"
        ? `#${newWorkspace.baseRef.number}`
        : "尚未选择";

  return (
    <View style={{ gap: 8, paddingVertical: 6 }}>
      <Toggle
        title="指定 worktree 目录"
        icon="FolderGit2"
        value={enabled}
        onValueChange={({ value }) => setEnabled(value)}
      />
      {enabled ? (
        <>
          <Combobox
            title="父目录"
            icon="FolderOpen"
            value={
              parentDirectory
                ? { id: parentDirectory, label: parentDirectory }
                : null
            }
            search={async ({ query }) => {
              const q = query.trim();
              const items = favorites
                .filter((path) => !q || path.toLowerCase().includes(q.toLowerCase()))
                .map((path) => ({ id: path, label: path, description: "常用父目录" }));
              if (q && isAbsolutePathLike(q) && !items.some((item) => item.id === q)) {
                items.unshift({ id: q, label: q, description: "使用此父目录" });
              }
              return items;
            }}
            onSelect={async ({ item }) => chooseParent(item.id)}
          />
          <TextInput
            value={newBranch}
            onChangeText={setNewBranch}
            placeholder="新分支名，如 feature/user-auth"
            autoCapitalize="none"
            autoCorrect={false}
            style={{
              borderWidth: 1,
              borderColor: "#88888855",
              borderRadius: 8,
              paddingHorizontal: 10,
              paddingVertical: 8,
            }}
          />
          <Toggle
            title="创建前 fetch 源远程分支"
            icon="RefreshCw"
            value={fetchRemote}
            onValueChange={({ value }) => setFetchRemote(value)}
          />
          <Text selectable style={{ fontSize: 12, opacity: 0.75 }}>
            源分支：{baseLabel}（在上方 Branch off 选择）{"\n"}
            {preview
              ? `目标目录：${preview}`
              : "选择父目录并填写新分支后，这里会预览目标目录。"}
            {"\n"}新分支不会 track 源分支；首次推送请用 git push -u origin {newBranch.trim() || "<new-branch>"}
          </Text>
        </>
      ) : null}
    </View>
  );
}
