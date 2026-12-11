import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FiChevronDown, FiExternalLink, FiSearch } from "react-icons/fi";
import { useNextTranslation } from "@/src/hooks/i18n";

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

type Translate = (key: string) => string;

const supplementalEndpoints = (t: Translate): Endpoint[] => [
  { method: "GET", path: "/health", summary: t("api.health"), authorization: t("api.public") },
  { method: "GET", path: "/openapi", summary: t("api.openapi"), authorization: t("api.public") },
  { method: "GET", path: "/artifacts/{object}", summary: t("api.downloadArtifact"), authorization: t("api.publicArtifact") },
  { method: "HEAD", path: "/artifacts/{object}", summary: t("api.inspectArtifact"), authorization: t("api.publicArtifact") },
  { method: "PUT", path: "/artifacts/{object}", summary: t("api.uploadArtifact"), authorization: t("api.uploadSignature") },
  {
    method: "GET",
    path: "/selfhosted/admin/session",
    summary: t("api.checkSession"),
    authorization: t("api.optionalSession"),
    responses: { "200": { description: t("api.sessionFlags") } },
  },
  {
    method: "POST",
    path: "/selfhosted/admin/session",
    summary: t("api.signIn"),
    authorization: t("api.adminCredential"),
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
      "200": { description: t("api.setSession") },
      "401": { description: t("api.invalidCredential") },
      "429": { description: t("api.loginLimit") },
    },
  },
  {
    method: "DELETE",
    path: "/selfhosted/admin/session",
    summary: t("api.signOut"),
    authorization: t("api.adminSession"),
    responses: { "204": { description: t("api.clearSession") } },
  },
  {
    method: "POST",
    path: "/selfhosted/admin/publishers/{publisherId}/nodes/{nodeId}/versions",
    summary: t("api.registerArtifact"),
    authorization: t("api.adminSession"),
    parameters: [
      { name: "publisherId", in: "path", required: true, description: t("common.publisherId") },
      { name: "nodeId", in: "path", required: true, description: t("common.packageId") },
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
    responses: { "201": { description: t("api.registeredArtifact") } },
  },
  {
    method: "POST",
    path: "/selfhosted/admin/nodes/{nodeId}/versions/{version}/comfy-nodes",
    summary: t("api.importComfyNodes"),
    description: t("api.importComfyNodesDescription"),
    authorization: t("api.trustedNodeVerifier"),
    parameters: [
      { name: "nodeId", in: "path", required: true, description: t("common.packageId") },
      { name: "version", in: "path", required: true, description: t("common.version") },
      { name: "X-Node-Pack-SHA256", in: "header", required: true, description: t("api.nodeVerificationDigest") },
      { name: "X-Node-Pack-Verification", in: "header", required: true, description: t("api.nodeVerificationSignature") },
    ],
    requestBody: {
      required: true,
      content: {
        "application/json": {
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["version", "nodes"],
            properties: {
              version: { type: "integer", enum: [1] },
              nodes: {
                type: "array",
                maxItems: 512,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["id"],
                  properties: {
                    id: { type: "string" },
                    name: { type: "string" },
                    category: { type: "string" },
                    schema: { type: "object", description: t("api.comfyNodeSchema") },
                  },
                },
              },
            },
          },
        },
      },
    },
    responses: {
      "204": { description: t("api.comfyNodesImported") },
      "400": { description: t("api.invalidComfyNodeManifest") },
      "401": { description: t("api.invalidNodeVerificationSignature") },
      "404": { description: t("api.activeVersionNotFound") },
      "409": { description: t("api.nodeVerificationConflict") },
      "503": { description: t("api.nodeVerifierDisabled") },
    },
  },
  {
    method: "DELETE",
    path: "/selfhosted/admin/nodes/{nodeId}",
    summary: t("api.unlistPackage"),
    authorization: t("api.adminSession"),
    parameters: [{ name: "nodeId", in: "path", required: true, description: t("common.packageId") }],
    responses: {
      "204": { description: t("api.packageUnlisted") },
      "404": { description: t("api.packageNotFound") },
    },
  },
  {
    method: "DELETE",
    path: "/selfhosted/admin/nodes/{nodeId}/versions/{version}",
    summary: t("api.unlistVersion"),
    authorization: t("api.adminSession"),
    parameters: [
      { name: "nodeId", in: "path", required: true, description: t("common.packageId") },
      { name: "version", in: "path", required: true, description: t("common.version") },
    ],
    responses: {
      "204": { description: t("api.versionUnlisted") },
      "404": { description: t("api.versionNotFound") },
    },
  },
];

const serviceAccountPaths = new Set([
  "/security-scan",
  "/nodes/reindex",
  "/comfy-nodes/backfill",
  "/nodes/{nodeId}/versions/{version}/comfy-nodes",
]);

function getAuthorization(t: Translate, method: Method, path: string, security: Operation["security"]) {
  if (method === "GET" && path === "/nodes/{nodeId}/versions/{version}/comfy-nodes") return t("api.public");
  if (serviceAccountPaths.has(path)) return t("api.serviceAccount");
  if (method === "POST" && path === "/publishers/{publisherId}/nodes/{nodeId}/versions") return t("api.publisherPat");
  if (method === "POST" && path.endsWith("/ban")) return t("api.adminJwt");
  if (security?.length === 0) return t("api.public");
  const schemes = security?.flatMap((requirement) => Object.keys(requirement)) ?? [];
  return schemes.length > 0 ? [...new Set(schemes)].join(" / ") : t("api.undeclared");
}

function listEndpoints(t: Translate, spec?: ApiSpec) {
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
        authorization: getAuthorization(t, method, path, operation.security ?? spec?.security),
      }];
    }),
  );
  const endpoints = new Map<string, Endpoint>(
    documented.map((endpoint) => [`${endpoint.method} ${endpoint.path}`, endpoint]),
  );
  for (const endpoint of supplementalEndpoints(t)) {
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
    throw new Error("OpenAPI definition is missing paths");
  }
  return spec;
}

const methodStyles: Record<Method, string> = {
  GET: "bg-blue-950 text-blue-300",
  POST: "bg-emerald-950 text-emerald-300",
  PUT: "bg-amber-950 text-amber-300",
  PATCH: "bg-amber-950 text-amber-300",
  DELETE: "bg-red-950 text-red-300",
  HEAD: "bg-gray-800 text-gray-300",
  OPTIONS: "bg-gray-800 text-gray-300",
};

function EndpointDetails({ endpoint }: { endpoint: Endpoint }) {
  const { t } = useNextTranslation("management");
  return (
    <details className="group rounded-lg border border-gray-700 bg-gray-900">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-4 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400 [&::-webkit-details-marker]:hidden">
        <span dir="ltr" className={`rounded px-2 py-1 font-mono text-xs font-semibold ${methodStyles[endpoint.method]}`}>
          {endpoint.method}
        </span>
        <code dir="ltr" className="min-w-0 flex-1 break-all text-xs text-gray-100 sm:text-sm">{endpoint.path}</code>
        <FiChevronDown aria-hidden="true" className="shrink-0 text-gray-400 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
        {endpoint.summary && (
          <span className="w-full break-words text-sm text-gray-400">{endpoint.summary}</span>
        )}
      </summary>
      <div className="space-y-4 border-t border-gray-700 px-4 py-3 text-sm text-gray-300">
        {endpoint.description && <p className="whitespace-pre-line">{endpoint.description}</p>}
        <p>{t("api.authorization", { method: endpoint.authorization })}</p>
        {endpoint.parameters && endpoint.parameters.length > 0 && (
          <div>
            <h3 className="mb-2 font-medium text-white">{t("api.parameters")}</h3>
            <ul className="space-y-1">
              {endpoint.parameters.map((parameter) => (
                <li key={parameter.$ref ?? `${parameter.in}:${parameter.name}`}>
                  <code dir="ltr" className="break-all text-blue-300">{parameter.name ?? parameter.$ref}</code>
                  {parameter.in && <span> · {parameter.in}</span>}
                  {parameter.required && <span> · {t("api.required")}</span>}
                  {parameter.description && <span> · {parameter.description}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {endpoint.requestBody && (
          <div>
            <h3 className="mb-2 font-medium text-white">{t("api.requestBody")}</h3>
            <pre dir="ltr" className="max-h-64 overflow-auto rounded-md bg-black/20 p-3 text-xs">
              {JSON.stringify(endpoint.requestBody, null, 2)}
            </pre>
          </div>
        )}
        {endpoint.responses && (
          <div>
            <h3 className="mb-2 font-medium text-white">{t("api.responses")}</h3>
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
  const { t } = useNextTranslation("management");
  const [search, setSearch] = useState("");
  const specUrl = `${apiBase.replace(/\/+$/, "")}/openapi`;
  const { data: spec, error, isPending, refetch } = useQuery({
    queryKey: ["registry-openapi", specUrl],
    queryFn: ({ signal }) => loadApiSpec(specUrl, signal),
    retry: false,
    staleTime: 60_000,
  });
  const filter = search.trim().toLowerCase();
  const endpoints = listEndpoints(t, spec);
  const filteredEndpoints = endpoints.filter((endpoint) =>
    [endpoint.method, endpoint.path, endpoint.summary, endpoint.description, endpoint.authorization, ...(endpoint.tags ?? [])]
      .join(" ")
      .toLowerCase()
      .includes(filter),
  );

  return (
    <section aria-labelledby="registry-api-title">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="registry-api-title" className="text-xl font-semibold text-white">{t("api.title")}</h2>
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
        <label htmlFor="registry-api-search" className="sr-only">{t("api.searchLabel")}</label>
        <FiSearch aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          id="registry-api-search"
          type="search"
          placeholder={t("api.searchPlaceholder")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="w-full rounded-lg border border-gray-700 bg-gray-800 py-2.5 ps-10 pe-3 text-sm text-white placeholder:text-gray-400 focus:border-blue-500 focus:ring-blue-500"
        />
      </div>
      {isPending && <p role="status" className="mb-3 text-sm text-gray-300">{t("api.loading")}</p>}
      {error && (
        <div role="alert" className="mb-3 text-sm text-red-300">
          {t("api.loadFailed")}
          <button type="button" onClick={() => refetch()} className="ms-2 rounded text-blue-300 underline">
            {t("common.retry")}
          </button>
        </div>
      )}
      {filteredEndpoints.length === 0 && <p className="text-sm text-gray-300">{t("api.noMatches")}</p>}
      <div className="space-y-2">
        {filteredEndpoints.map((endpoint) => (
          <EndpointDetails key={`${endpoint.method} ${endpoint.path}`} endpoint={endpoint} />
        ))}
      </div>
    </section>
  );
}
