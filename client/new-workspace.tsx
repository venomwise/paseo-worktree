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
  borderColor: "#88888844",
  borderRadius: 8,
  paddingHorizontal: 10,
  paddingVertical: 6,
  fontSize: 13,
} as const;

function CheckPill({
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
        gap: 6,
        borderWidth: 1,
        borderColor: value ? "#4c9aff66" : "#88888844",
        borderRadius: 999,
        paddingHorizontal: 9,
        paddingVertical: 4,
        backgroundColor: value ? "#4c9aff1a" : "transparent",
        opacity: value ? 1 : 0.65,
      }}
    >
      <View
        style={{
          width: 14,
          height: 14,
          borderRadius: 4,
          borderWidth: 1,
          borderColor: value ? "#4c9aff" : "#88888888",
          backgroundColor: value ? "#4c9aff" : "transparent",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {value ? (
          <Text style={{ color: "#ffffff", fontSize: 10, lineHeight: 12 }}>✓</Text>
        ) : null}
      </View>
      <Text style={{ fontSize: 13 }}>{label}</Text>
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

  const baseLabel = (
    newWorkspace.baseRef?.type === "branch"
      ? newWorkspace.baseRef.name
      : newWorkspace.baseRef?.type === "change-request"
        ? `#${newWorkspace.baseRef.number}`
        : "尚未选择"
  ).replace(/^refs\/remotes\//, "");

  return (
    <View style={{ gap: 6, paddingVertical: 4 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <CheckPill label="指定 worktree 目录" value={enabled} onChange={setEnabled} />
        {enabled ? (
          <CheckPill label="创建前 fetch" value={fetchRemote} onChange={setFetchRemote} />
        ) : null}
      </View>
      {enabled ? (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <TextInput
              value={parentDirectory}
              onChangeText={setParentDirectory}
              onBlur={() => void rememberParent(parentDirectory)}
              placeholder="父目录，如 D:\\worktrees"
              autoCapitalize="none"
              autoCorrect={false}
              style={{ ...inputStyle, flexGrow: 3, flexBasis: 220 }}
            />
            <TextInput
              value={newBranch}
              onChangeText={setNewBranch}
              placeholder="新分支，如 feature/user-auth"
              autoCapitalize="none"
              autoCorrect={false}
              style={{ ...inputStyle, flexGrow: 2, flexBasis: 180 }}
            />
          </View>
          {parentDirectory.trim() && !parentValid ? (
            <Text style={{ fontSize: 12, color: "#e5534b" }}>
              父目录必须是绝对路径，如 D:\worktrees
            </Text>
          ) : null}
          {favorites.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {favorites.map((path) => (
                <Pressable
                  key={path}
                  onPress={() => {
                    setParentDirectory(path);
                    void rememberParent(path);
                  }}
                  style={{
                    borderWidth: 1,
                    borderColor: path === parentDirectory.trim() ? "#4c9aff66" : "#88888844",
                    borderRadius: 999,
                    paddingHorizontal: 9,
                    paddingVertical: 3,
                    backgroundColor: path === parentDirectory.trim() ? "#4c9aff1a" : "transparent",
                  }}
                >
                  <Text selectable style={{ fontSize: 12 }}>{path}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <Text selectable style={{ fontSize: 12, opacity: 0.65 }}>
            源分支 {baseLabel}
            {preview
              ? ` · 目标 ${preview} · 新分支不 track 源分支`
              : "（上方 Branch off 选择）· 填父目录和新分支后预览目标目录"}
          </Text>
        </>
      ) : null}
    </View>
  );
}
