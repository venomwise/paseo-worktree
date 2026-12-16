import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useNewWorkspace, useSettings, type PluginNewWorkspaceItemProps } from "@getpaseo/plugin/client";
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
// to type a path. These fields therefore use plain chips and text inputs
// owned by the plugin. There is no separate enable switch: choosing the
// default-directory chip (or clearing the parent input) means the native
// flow, choosing a favorite or typing a parent path means specified mode.
// Fetching before creation follows the skill semantics and the plugin
// settings, so it has no per-creation switch either. All colors come from
// the host theme (props.theme.colors) so the fields follow the user's
// Paseo theme; no fontFamily is set, so text uses the host's font.

const inputStyle = {
  borderWidth: 1,
  borderRadius: 8,
  paddingHorizontal: 10,
  paddingVertical: 6,
  fontSize: 13,
} as const;

type ThemeColors = PluginNewWorkspaceItemProps["theme"]["colors"];

function Chip({
  label,
  selected,
  onPress,
  colors,
}: {
  label: string;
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
        borderWidth: 1,
        borderColor: selected ? colors.accent : colors.border,
        borderRadius: 999,
        paddingHorizontal: 9,
        paddingVertical: 4,
        backgroundColor: selected ? colors.surface2 : colors.surface1,
      }}
    >
      <Text
        selectable
        style={{ fontSize: 12, color: selected ? colors.foreground : colors.foregroundMuted }}
      >
        {selected ? "✓ " : ""}
        {label}
      </Text>
    </Pressable>
  );
}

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

export function VenomWorktreeField(props: PluginNewWorkspaceItemProps) {
  const colors = props.theme?.colors ?? FALLBACK_COLORS;
  const newWorkspace = useNewWorkspace();
  const settings = useSettings(worktreeSettings);
  const [parentDirectory, setParentDirectory] = useState("");
  const [newBranch, setNewBranch] = useState("");
  const [folderTemplate, setFolderTemplate] = useState(DEFAULT_FOLDER_TEMPLATE);
  const [fetchRemote, setFetchRemote] = useState(true);
  const seeded = useRef(false);

  const themedInputStyle = {
    ...inputStyle,
    borderColor: colors.border,
    backgroundColor: colors.surface1,
    color: colors.foreground,
  } as const;
  const favorites = settings.status === "ready" ? settings.values.parentDirectories : [];
  const enabled = parentDirectory.trim() !== "";
  const parentValid = isAbsolutePathLike(parentDirectory);

  useEffect(() => {
    if (seeded.current || settings.status !== "ready") return;
    seeded.current = true;
    setParentDirectory(settings.values.parentDirectories[0] ?? "");
    setFolderTemplate(settings.values.folderTemplate || DEFAULT_FOLDER_TEMPLATE);
    setFetchRemote(settings.values.fetchRemote);
  }, [settings]);

  const preview = useMemo(() => {
    if (!enabled || !newBranch.trim()) return null;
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
    } else {
      void newWorkspace.setBranch(null).catch(() => undefined);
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
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
        <Chip label="默认目录" selected={!enabled} onPress={() => setParentDirectory("")} colors={colors} />
        {favorites.map((path) => (
          <Chip
            key={path}
            label={path}
            selected={path === parentDirectory.trim()}
            onPress={() => {
              setParentDirectory(path);
              void rememberParent(path);
            }}
            colors={colors}
          />
        ))}
        <TextInput
          value={parentDirectory}
          onChangeText={setParentDirectory}
          onBlur={() => void rememberParent(parentDirectory)}
          placeholder="父目录，如 D:\\worktrees"
          autoCapitalize="none"
          autoCorrect={false}
          placeholderTextColor={colors.foregroundMuted}
          style={{ ...themedInputStyle, flexGrow: 3, flexBasis: 200 }}
        />
        {enabled ? (
          <TextInput
            value={newBranch}
            onChangeText={setNewBranch}
            placeholder="新分支，如 feature/user-auth"
            autoCapitalize="none"
            autoCorrect={false}
            placeholderTextColor={colors.foregroundMuted}
            style={{ ...themedInputStyle, flexGrow: 2, flexBasis: 170 }}
          />
        ) : null}
      </View>
      {enabled && !parentValid ? (
        <Text style={{ fontSize: 12, color: colors.statusDanger }}>
          父目录必须是绝对路径，如 D:\worktrees
        </Text>
      ) : null}
      {enabled ? (
        <Text selectable style={{ fontSize: 12, color: colors.foregroundMuted }}>
          源分支 {baseLabel}
          {preview
            ? ` · 目标 ${preview} · 新分支不 track 源分支`
            : "（上方 Branch off 选择）· 填新分支后预览目标目录"}
        </Text>
      ) : null}
    </View>
  );
}
