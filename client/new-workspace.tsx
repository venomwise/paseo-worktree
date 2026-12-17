import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useNewWorkspace, useSettings, type PluginNewWorkspaceItemProps } from "@getpaseo/plugin/client";
import { Action, Modal, TextInput } from "@getpaseo/plugin/client/ui";
import { METADATA_KEY, worktreeSettings } from "../shared/intent.ts";
import {
  DEFAULT_FOLDER_TEMPLATE,
  folderNameFromTemplate,
  isAbsolutePathLike,
  joinPreview,
} from "../shared/naming.ts";

// On desktop the host draws plugin items inline in the native badge row, so
// a custom form there squeezes every native control. The item is therefore
// a single host Action badge showing the chosen directory, opening a Modal
// with the actual fields. It only appears for a new worktree branched off a
// branch: local directory and existing-worktree choices reach the plugin as
// isolation "local", and a change-request checkout has a change-request
// baseRef; both render nothing and send no intent. Inside the modal there
// is no separate enable switch: the default-directory chip (or clearing the
// parent input) means the native flow, a favorite or typed path means
// specified mode. The new branch is optional; empty lets Paseo pick the
// name and the folder is derived from it server-side. Fetching follows the
// skill semantics and plugin settings, with no per-creation switch. Colors
// come from the host theme; no fontFamily is set, so text uses host font.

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
  const [modalOpen, setModalOpen] = useState(false);
  const seeded = useRef(false);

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
    if (applicable) {
      void newWorkspace.setBranch(enabled ? newBranch.trim() || null : null).catch(() => undefined);
    }
    // newWorkspace commands act on current screen state; local fields are the source here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applicable, enabled, fetchRemote, folderTemplate, newBranch, parentDirectory]);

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

  if (!applicable) return null;

  const badgeTitle = enabled ? `目录 ${parentDirectory.trim()}` : "默认目录";

  return (
    <>
      <Action
        title={badgeTitle}
        icon="FolderGit2"
        onPress={() => setModalOpen(true)}
      />
      <Modal title="指定 worktree 目录" open={modalOpen} onOpenChange={setModalOpen}>
        <Modal.Content>
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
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
            </View>
            <TextInput
              value={parentDirectory}
              onChangeText={setParentDirectory}
              onBlur={() => void rememberParent(parentDirectory)}
              placeholder="父目录，如 D:\\worktrees（留空走默认目录）"
              autoCapitalize="none"
              autoCorrect={false}
              placeholderTextColor={colors.foregroundMuted}
              style={themedInputStyle}
            />
            {enabled && !parentValid ? (
              <Text style={{ fontSize: 12, color: colors.statusDanger }}>
                父目录必须是绝对路径，如 D:\worktrees
              </Text>
            ) : null}
            {enabled ? (
              <>
                <TextInput
                  value={newBranch}
                  onChangeText={setNewBranch}
                  placeholder="新分支，如 feature/user-auth（可不填）"
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholderTextColor={colors.foregroundMuted}
                  style={themedInputStyle}
                />
                <Text selectable style={{ fontSize: 12, color: colors.foregroundMuted }}>
                  源分支 {baseLabel}
                  {preview
                    ? ` · 目标 ${preview} · 新分支不 track 源分支`
                    : ` · 目标 ${joinPreview(parentDirectory, `${newWorkspace.project?.name || "repo"}.<自动分支名>`)} · 新分支不填则由 Paseo 自动命名`}
                </Text>
              </>
            ) : (
              <Text style={{ fontSize: 12, color: colors.foregroundMuted }}>
                当前走 Paseo 默认目录。选常用目录或输入父目录后，新 worktree 会建在指定位置。
              </Text>
            )}
          </View>
        </Modal.Content>
      </Modal>
    </>
  );
}
