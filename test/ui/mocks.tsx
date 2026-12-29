// Host mocks for rendering the real client component outside Paseo.
// react-native primitives become DOM elements; plugin hooks read/write
// globalThis.__host so tests can arrange state and assert commands.
import React from "react";

export const View = ({ children, style }: any) => <div style={style}>{children}</div>;
export const Text = ({ children, style, numberOfLines }: any) => (
  <span style={style} data-lines={numberOfLines ?? ""}>{children}</span>
);
export const Pressable = ({ children, style, onPress, accessibilityState, disabled }: any) => (
  <button
    style={style}
    disabled={disabled}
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
      folderTemplate: "{branch}",
      fetchRemote: true,
      rememberParent: true,
      lastParentDirectory: host.lastParent ?? null,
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

export const ScrollView = ({ children, style }: any) => <div style={style}>{children}</div>;

export function useWorkspaces(query: any = {}) {
  const host = (globalThis as any).__host;
  const items = (host.workspaces ?? []).filter((w: any) => !query.where || query.where(w));
  if (!query.groupBy) return items.map((w: any) => w.ref);
  const groups = new Map<string, any>();
  for (const w of items) {
    const key = query.groupBy(w);
    if (!groups.has(key)) groups.set(key, { key, title: null, color: null, items: [] });
    groups.get(key).items.push(w.ref);
  }
  return [...groups.values()];
}

export function useProjects(query: any = {}) {
  const host = (globalThis as any).__host;
  return (host.projects ?? [])
    .filter((p: any) => !query.where || query.where(p))
    .map((p: any) => p.ref);
}

export function useProject(ref: any) {
  const host = (globalThis as any).__host;
  return (host.projects ?? []).find((p: any) => p.ref.id === ref?.id) ?? null;
}

export function useRpc(contract: any) {
  const host = (globalThis as any).__host;
  return async (input: any) => {
    host.calls.push(["rpc", contract.name, input]);
    const handler = host.rpc?.[contract.name];
    if (!handler && contract.name === "venom-worktree.list-directories") {
      return { path: input.path, parent: null, entries: [] };
    }
    if (!handler) throw new Error(`no mock rpc for ${contract.name}`);
    return handler(input);
  };
}

export function useToast() {
  const host = (globalThis as any).__host;
  return {
    show: (message: string, options?: any) => host.calls.push(["toast", message, options]),
    error: (message: string) => host.calls.push(["toast-error", message]),
  };
}
