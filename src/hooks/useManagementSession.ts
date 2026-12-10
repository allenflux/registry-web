import { useQuery, useQueryClient } from "@tanstack/react-query";
import { REGISTRY_SELF_HOSTED } from "@/src/constants";

export const managementSessionKey = ["selfhosted-management-session"] as const;
const sessionPath = "/selfhosted/admin/session";

type Session = { authenticated: boolean; enabled: boolean };

class ManagementError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "ManagementError";
  }
}

export async function managementRequest<T>(path: string, init?: RequestInit): Promise<T> {
  if (!REGISTRY_SELF_HOSTED) throw new Error("当前站点未启用私库管理。");

  const origin = window.location.origin;
  const backend = new URL(process.env.NEXT_PUBLIC_BACKEND_URL || "/", origin);
  if (backend.origin !== origin || backend.username || backend.password) {
    throw new Error("管理页面和 Registry API 需要使用同一个来源。");
  }

  const url = new URL(path, origin);
  if (url.origin !== origin) throw new Error("无效的 Registry API 路径。");

  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(url, {
    ...init,
    headers,
    cache: "no-store",
    credentials: "same-origin",
    redirect: "error",
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = typeof body?.message === "string" ? body.message : undefined;
    throw new ManagementError(response.status, message ?? `Registry 请求失败（HTTP ${response.status}）。`);
  }

  if (response.status === 204) return undefined as T;
  return response.json();
}

async function getSession(signal: AbortSignal) {
  try {
    return await managementRequest<Session>(sessionPath, { signal });
  } catch (error) {
    // Keep PAT publishing available on deployments without the management feature.
    if (error instanceof ManagementError && [404, 503].includes(error.status)) {
      return { authenticated: false, enabled: false };
    }
    throw error;
  }
}

export function useManagementSession() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: managementSessionKey,
    queryFn: ({ signal }) => getSession(signal),
    enabled: REGISTRY_SELF_HOSTED,
    retry: false,
    staleTime: 5_000,
  });
  const session = query.data;
  const status = !REGISTRY_SELF_HOSTED ? "disabled"
    : query.isError ? "error"
    : !session ? "loading"
    : !session.enabled ? "disabled"
    : session.authenticated ? "authenticated"
    : "anonymous";

  return {
    status,
    async login(accessKey: string) {
      await client.cancelQueries({ queryKey: managementSessionKey });
      const result = await managementRequest<Session>(sessionPath, {
        method: "POST",
        body: JSON.stringify({ accessKey }),
      });
      client.setQueryData(managementSessionKey, result);
    },
    async logout() {
      await client.cancelQueries({ queryKey: managementSessionKey });
      await managementRequest<void>(sessionPath, { method: "DELETE" });
      client.setQueryData(managementSessionKey, { authenticated: false, enabled: true });
    },
  };
}
