import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FiChevronDown, FiExternalLink, FiSearch } from "react-icons/fi";

const methods = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;
type Method = (typeof methods)[number];

type Parameter = {
  name?: string;
  in?: string;
  description?: string;
  required?: boolean;
  schema?: Record<string, unknown>;
  $ref?: string;
};
type Operation = {
  summary?: string;
  description?: string;
  tags?: string[];
  parameters?: Parameter[];
  security?: Record<string, string[]>[];
  requestBody?: Record<string, unknown>;
  responses?: Record<string, { description?: string }>;
};
type ApiSpec = {
  paths: Record<string, Partial<Record<Lowercase<Method>, Operation>> & { parameters?: Parameter[] }>;
  security?: Operation["security"];
};
type Endpoint = Operation & {
  method: Method;
  path: string;
  authorization: string;
};

const supplementalEndpoints: Endpoint[] = [
  { method: "GET", path: "/health", summary: "检查服务是否可用", authorization: "公开" },
  { method: "GET", path: "/openapi", summary: "读取服务的 OpenAPI 定义", authorization: "公开" },
  { method: "GET", path: "/artifacts/{object}", summary: "下载自托管 ZIP", authorization: "公开制品地址" },
  { method: "HEAD", path: "/artifacts/{object}", summary: "检查自托管 ZIP 和摘要", authorization: "公开制品地址" },
  { method: "PUT", path: "/artifacts/{object}", summary: "上传待发布的 ZIP", authorization: "限时上传签名" },
  {
    method: "GET",
    path: "/selfhosted/admin/session",
    summary: "检查登录状态",
    authorization: "可选管理员会话",
    responses: { "200": { description: "返回 authenticated 和 enabled" } },
  },
  {
    method: "POST",
    path: "/selfhosted/admin/session",
    summary: "登录自托管管理页",
    authorization: "部署配置的管理员凭据",
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["accessKey"],
            properties: { accessKey: { type: "string", writeOnly: true } },
          },
        },
      },
    },
    responses: {
      "200": { description: "设置管理员会话 Cookie" },
      "401": { description: "凭据无效" },
      "429": { description: "登录频率或会话数已达上限" },
    },
  },
  {
    method: "DELETE",
    path: "/selfhosted/admin/session",
    summary: "退出自托管管理页",
    authorization: "管理员会话",
    responses: { "204": { description: "撤销会话并清除 Cookie" } },
  },
  {
    method: "POST",
    path: "/selfhosted/admin/publishers/{publisherId}/nodes/{nodeId}/versions",
    summary: "登记自托管 ZIP 版本并返回签名上传地址",
    authorization: "管理员会话",
    parameters: [
      { name: "publisherId", in: "path", required: true, description: "发布者 ID" },
      { name: "nodeId", in: "path", required: true, description: "节点包 ID" },
    ],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["node", "node_version"],
            properties: {
              node: { $ref: "#/components/schemas/Node" },
              node_version: { $ref: "#/components/schemas/NodeVersion" },
            },
          },
        },
      },
    },
    responses: { "201": { description: "返回已登记的版本和 signedUrl" } },
  },
  {
    method: "DELETE",
    path: "/selfhosted/admin/nodes/{nodeId}",
    summary: "下架自托管节点包",
    authorization: "管理员会话",
    parameters: [{ name: "nodeId", in: "path", required: true, description: "节点包 ID" }],
    responses: {
      "204": { description: "节点包已下架" },
      "404": { description: "找不到节点包" },
    },
  },
  {
    method: "DELETE",
    path: "/selfhosted/admin/nodes/{nodeId}/versions/{version}",
    summary: "下架自托管节点包的指定版本",
    authorization: "管理员会话",
    parameters: [
      { name: "nodeId", in: "path", required: true, description: "节点包 ID" },
      { name: "version", in: "path", required: true, description: "版本号" },
    ],
    responses: {
      "204": { description: "版本已下架" },
      "404": { description: "找不到指定节点包的该版本" },
    },
  },
];

const serviceAccountPaths = new Set([
  "/security-scan",
  "/nodes/reindex",
  "/comfy-nodes/backfill",
  "/nodes/{nodeId}/versions/{version}/comfy-nodes",
]);

const methodStyles: Record<Method, string> = {
  GET: "bg-blue-950 text-blue-300",
  POST: "bg-emerald-950 text-emerald-300",
  PUT: "bg-amber-950 text-amber-300",
  PATCH: "bg-amber-950 text-amber-300",
  DELETE: "bg-red-950 text-red-300",
  HEAD: "bg-gray-800 text-gray-300",
  OPTIONS: "bg-gray-800 text-gray-300",
};

function getAuthorization(method: Method, path: string, security: Operation["security"]) {
  if (serviceAccountPaths.has(path)) return "服务账号";
  if (method === "POST" && path === "/publishers/{publisherId}/nodes/{nodeId}/versions") return "发布者 PAT";
  if (method === "POST" && path.endsWith("/ban")) return "管理员 JWT";
  if (security?.length === 0) return "公开";
  const schemes = security?.flatMap((requirement) => Object.keys(requirement)) ?? [];
  return schemes.length > 0 ? [...new Set(schemes)].join(" / ") : "OpenAPI 未声明";
}

function listEndpoints(spec?: ApiSpec) {
  const documented = Object.entries(spec?.paths ?? {}).flatMap(([path, item]) =>
    methods.flatMap((method) => {
      const operation = item?.[method.toLowerCase() as Lowercase<Method>];
      if (!operation) return [];
      const parameters = new Map<string, Parameter>();
      for (const parameter of [...(item.parameters ?? []), ...(operation.parameters ?? [])]) {
        parameters.set(parameter.$ref ?? `${parameter.in}:${parameter.name}`, parameter);
      }
      return [{
        ...operation,
        method,
        path,
        parameters: Array.from(parameters.values()),
        authorization: getAuthorization(method, path, operation.security ?? spec?.security),
      }];
    }),
  );
  const endpoints = new Map<string, Endpoint>(
    documented.map((endpoint) => [`${endpoint.method} ${endpoint.path}`, endpoint]),
  );
  for (const endpoint of supplementalEndpoints) {
    const key = `${endpoint.method} ${endpoint.path}`;
    if (!endpoints.has(key)) endpoints.set(key, endpoint);
  }
  return [...endpoints.values()].sort((a, b) => a.path.localeCompare(b.path) || a.method.localeCompare(b.method));
}

async function loadApiSpec(url: string, signal: AbortSignal): Promise<ApiSpec> {
  const response = await fetch(url, { credentials: "omit", signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const spec = await response.json();
  if (!spec?.paths || typeof spec.paths !== "object" || Array.isArray(spec.paths)) {
    throw new Error("OpenAPI 定义缺少 paths");
  }
  return spec;
}

function EndpointDetails({ endpoint }: { endpoint: Endpoint }) {
  return (
    <details className="group rounded-lg border border-gray-700 bg-gray-900">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-4 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400 [&::-webkit-details-marker]:hidden">
        <span className={`rounded px-2 py-1 font-mono text-xs font-semibold ${methodStyles[endpoint.method]}`}>
          {endpoint.method}
        </span>
        <code className="min-w-0 flex-1 break-all text-xs text-gray-100 sm:text-sm">{endpoint.path}</code>
        <FiChevronDown aria-hidden="true" className="shrink-0 text-gray-400 transition-transform group-open:rotate-180" />
        {endpoint.summary && (
          <span className="w-full break-words text-sm text-gray-400">{endpoint.summary}</span>
        )}
      </summary>
      <div className="space-y-4 border-t border-gray-700 px-4 py-3 text-sm text-gray-300">
        {endpoint.description && <p className="whitespace-pre-line">{endpoint.description}</p>}
        <p>认证方式 · {endpoint.authorization}</p>
        {endpoint.parameters && endpoint.parameters.length > 0 && (
          <div>
            <h3 className="mb-2 font-medium text-white">请求参数</h3>
            <ul className="space-y-1">
              {endpoint.parameters.map((parameter) => (
                <li key={parameter.$ref ?? `${parameter.in}:${parameter.name}`}>
                  <code className="break-all text-blue-300">{parameter.name ?? parameter.$ref}</code>
                  {parameter.in && <span> · {parameter.in}</span>}
                  {parameter.required && <span> · 必填</span>}
                  {parameter.description && <span> · {parameter.description}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {endpoint.requestBody && (
          <div>
            <h3 className="mb-2 font-medium text-white">请求体</h3>
            <pre className="max-h-64 overflow-auto rounded-md bg-black/20 p-3 text-xs">
              {JSON.stringify(endpoint.requestBody, null, 2)}
            </pre>
          </div>
        )}
        {endpoint.responses && (
          <div>
            <h3 className="mb-2 font-medium text-white">响应</h3>
            <ul className="space-y-1">
              {Object.entries(endpoint.responses).map(([status, response]) => (
                <li key={status}><code className="text-blue-300">{status}</code> · {response.description}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </details>
  );
}

export default function ApiReference({ apiBase = process.env.NEXT_PUBLIC_BACKEND_URL ?? "" }: { apiBase?: string }) {
  const [search, setSearch] = useState("");
  const specUrl = `${apiBase.replace(/\/+$/, "")}/openapi`;
  const { data: spec, error, isPending, refetch } = useQuery({
    queryKey: ["registry-openapi", specUrl],
    queryFn: ({ signal }) => loadApiSpec(specUrl, signal),
    retry: false,
    staleTime: 60_000,
  });
  const filter = search.trim().toLowerCase();
  const endpoints = listEndpoints(spec);
  const filteredEndpoints = endpoints.filter((endpoint) =>
    [endpoint.method, endpoint.path, endpoint.summary, endpoint.description, endpoint.authorization, ...(endpoint.tags ?? [])]
      .join(" ")
      .toLowerCase()
      .includes(filter),
  );

  return (
    <section aria-labelledby="registry-api-title">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="registry-api-title" className="text-xl font-semibold text-white">API 参考</h2>
        <a
          className="inline-flex items-center gap-2 rounded text-sm text-blue-300 hover:text-blue-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          href={specUrl}
          target="_blank"
          rel="noreferrer"
        >
          OpenAPI JSON <FiExternalLink aria-hidden="true" />
        </a>
      </div>
      <div className="relative mb-3 max-w-md">
        <label htmlFor="registry-api-search" className="sr-only">筛选 API</label>
        <FiSearch aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          id="registry-api-search"
          type="search"
          placeholder="按路径、方法或名称筛选"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="w-full rounded-lg border border-gray-700 bg-gray-800 py-2.5 pl-10 pr-3 text-sm text-white placeholder:text-gray-400 focus:border-blue-500 focus:ring-blue-500"
        />
      </div>
      {isPending && <p role="status" className="mb-3 text-sm text-gray-300">正在读取服务的接口定义…</p>}
      {error && (
        <div role="alert" className="mb-3 text-sm text-red-300">
          无法读取服务的接口定义。当前显示自托管接口。
          <button type="button" onClick={() => refetch()} className="ml-2 rounded text-blue-300 underline">
            重试
          </button>
        </div>
      )}
      {filteredEndpoints.length === 0 && <p className="text-sm text-gray-300">没有找到匹配的接口。</p>}
      <div className="space-y-2">
        {filteredEndpoints.map((endpoint) => (
          <EndpointDetails key={`${endpoint.method} ${endpoint.path}`} endpoint={endpoint} />
        ))}
      </div>
    </section>
  );
}
