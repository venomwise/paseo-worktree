// Host mocks for rendering the real client component outside Paseo.
// react-native primitives become DOM elements; plugin hooks read/write
// globalThis.__host so tests can arrange state and assert commands.
import React from "react";

export const View = ({ children, style }: any) => <div style={style}>{children}</div>;
export const Text = ({ children, style }: any) => <span style={style}>{children}</span>;
export const Pressable = ({ children, style, onPress, accessibilityState }: any) => (
  <button
    style={style}
    data-selected={accessibilityState?.selected ? "true" : "false"}
    onClick={() => onPress?.()}
  >
    {children}
  </button>
);

export function useNewWorkspace() {
  const host = (globalThis as any).__host;
  return {
    project: { id: "p1", name: "my-app" },
    baseRef: host.baseRef ?? { type: "branch", name: "refs/remotes/origin/master" },
    isolation: host.isolation ?? "worktree",
    branch: null,
    metadata: {},
    host: { id: "h1", label: "windows" },
    setMetadata: async (patch: any) => host.calls.push(["setMetadata", patch]),
    setIsolation: async (v: any) => host.calls.push(["setIsolation", v]),
    setBranch: async (v: any) => host.calls.push(["setBranch", v]),
    setBaseRef: async (v: any) => host.calls.push(["setBaseRef", v]),
  };
}

export function useSettings() {
  const host = (globalThis as any).__host;
  return {
    status: "ready",
    revision: 1,
    values: {
      parentDirectories: host.favorites,
      folderTemplate: "{repo}.{branch}",
      fetchRemote: true,
      rememberParent: true,
    },
    save: async (values: any) => host.calls.push(["saveSettings", values]),
  };
}

export const TextInput = ({ value, onChangeText, onBlur, placeholder, placeholderTextColor, style }: any) => (
  <input
    value={value}
    placeholder={placeholder}
    data-placeholder-color={placeholderTextColor ?? ""}
    style={style}
    onChange={(e) => onChangeText(e.target.value)}
    onBlur={() => onBlur?.()}
  />
);

export const Action = ({ title, onPress }: any) => (
  <button data-action-badge="true" onClick={() => onPress?.({})}>{title}</button>
);

export const Modal = ({ title, open, children }: any) =>
  open ? (
    <div data-modal={title}>{children}</div>
  ) : null;
Modal.Content = ({ children }: any) => <div>{children}</div>;
