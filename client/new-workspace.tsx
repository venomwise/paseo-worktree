import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useNewWorkspace, useSettings } from "@getpaseo/plugin/client";
import { TextInput } from "@getpaseo/plugin/client/ui";
import { METADATA_KEY, worktreeSettings } from "../shared/intent.ts";
import {
  DEFAULT_FOLDER_TEMPLATE,
  folderNameFromTemplate,
  isAbsolutePathLike,
  joinPreview,
} from "../shared/naming.ts";

// The host Toggle/Combobox controls render as chevron rows in the New
// workspace setup with no visible state, and a Combobox with no favorites
// opens an empty list, so there is nothing to select and no obvious place
// to type a path. These fields therefore use plain pressable rows and text
// inputs owned by the plugin.

const inputStyle = {
  borderWidth: 1,
  borderColor: "#88888855",
  borderRadius: 8,
  paddingHorizontal: 10,
  paddingVertical: 8,
} as const;

function CheckRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        borderWidth: 1,
        borderColor: value ? "#4c9aff88" : "#88888855",
        borderRadius: 8,
        paddingHorizontal: 10,
        paddingVertical: 8,
        backgroundColor: value ? "#4c9aff22" : "transparent",
      }}
    >
      <View
        style={{
          width: 18,
          height: 18,
          borderRadius: 4,
          borderWidth: 1,
          borderColor: value ? "#4c9aff" : "#88888888",
          backgroundColor: value ? "#4c9aff" : "transparent",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {value ? (
          <Text style={{ color: "#ffffff", fontSize: 12, lineHeight: 14 }}>✓</Text>
        ) : null}
      </View>
      <Text style={{ flex: 1 }}>{label}</Text>
      <Text style={{ opacity: 0.75 }}>{value ? "开" : "关"}</Text>
    </Pressable>
  );
}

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

  const parentValid = isAbsolutePathLike(parentDirectory);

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

  async function rememberParent(path: string) {
    const chosen = path.trim();
    if (
      settings.status !== "ready" ||
      !settings.values.rememberParent ||
      !isAbsolutePathLike(chosen) ||
      settings.values.parentDirectories[0] === chosen
    ) {
      return;
    }
    const next = [chosen, ...settings.values.parentDirectories.filter((item) => item !== chosen)].slice(0, 8);
    await settings.save({ ...settings.values, parentDirectories: next }, settings.revision).catch(() => undefined);
  }

  const baseLabel =
    newWorkspace.baseRef?.type === "branch"
      ? newWorkspace.baseRef.name
      : newWorkspace.baseRef?.type === "change-request"
        ? `#${newWorkspace.baseRef.number}`
        : "尚未选择";

  return (
    <View style={{ gap: 8, paddingVertical: 6 }}>
      <CheckRow label="指定 worktree 目录" value={enabled} onChange={setEnabled} />
      {enabled ? (
        <>
          <Text style={{ fontSize: 12, opacity: 0.75 }}>
            父目录（手动输入绝对路径，如 D:\worktrees）
          </Text>
          <TextInput
            value={parentDirectory}
            onChangeText={setParentDirectory}
            onBlur={() => void rememberParent(parentDirectory)}
            placeholder="父目录，如 D:\worktrees"
            autoCapitalize="none"
            autoCorrect={false}
            style={inputStyle}
          />
          {parentDirectory.trim() && !parentValid ? (
            <Text style={{ fontSize: 12, color: "#e5534b" }}>
              父目录必须是绝对路径，如 D:\worktrees
            </Text>
          ) : null}
          {favorites.length > 0 ? (
            <View style={{ gap: 4 }}>
              <Text style={{ fontSize: 12, opacity: 0.75 }}>常用父目录（点选填入）</Text>
              {favorites.map((path) => (
                <Pressable
                  key={path}
                  onPress={() => {
                    setParentDirectory(path);
                    void rememberParent(path);
                  }}
                  style={{
                    borderWidth: 1,
                    borderColor: path === parentDirectory.trim() ? "#4c9aff88" : "#88888855",
                    borderRadius: 8,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    backgroundColor: path === parentDirectory.trim() ? "#4c9aff22" : "transparent",
                  }}
                >
                  <Text selectable>{path}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <Text style={{ fontSize: 12, opacity: 0.75 }}>新分支名</Text>
          <TextInput
            value={newBranch}
            onChangeText={setNewBranch}
            placeholder="新分支名，如 feature/user-auth"
            autoCapitalize="none"
            autoCorrect={false}
            style={inputStyle}
          />
          <CheckRow
            label="创建前 fetch 源远程分支"
            value={fetchRemote}
            onChange={setFetchRemote}
          />
          <Text selectable style={{ fontSize: 12, opacity: 0.75 }}>
            源分支：{baseLabel}（在上方 Branch off 选择）{"\n"}
            {preview
              ? `目标目录：${preview}`
              : "填写父目录和新分支后，这里会预览目标目录。"}
            {"\n"}新分支不会 track 源分支；首次推送请用 git push -u origin {newBranch.trim() || "<new-branch>"}
          </Text>
        </>
      ) : null}
    </View>
  );
}
