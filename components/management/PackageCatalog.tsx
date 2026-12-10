import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  FiBox,
  FiChevronDown,
  FiChevronLeft,
  FiChevronRight,
  FiSearch,
  FiTrash2,
} from "react-icons/fi";
import {
  getGetNodeQueryKey,
  getGetNodeVersionQueryKey,
  getListAllNodeVersionsQueryKey,
  getListAllNodesQueryKey,
  getListNodeVersionsQueryKey,
  getSearchNodesQueryKey,
  type Node,
  NodeStatus,
  NodeVersionStatus,
  useListNodeVersions,
  useSearchNodes,
} from "@/src/api/generated";
import { managementRequest, managementSessionKey } from "@/src/hooks/useManagementSession";

const pageSize = 20;
const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400";
const iconButton = `inline-flex h-9 w-9 items-center justify-center rounded-lg border border-gray-700 text-gray-300 hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-40 ${focusRing}`;

type Package = Node & { id: string };
type DeleteTarget = {
  nodeId: string;
  title: string;
  version?: string;
};

const versionLabels: Record<NodeVersionStatus, string> = {
  NodeVersionStatusActive: "已发布",
  NodeVersionStatusBanned: "已封禁",
  NodeVersionStatusDeleted: "已删除",
  NodeVersionStatusPending: "待处理",
  NodeVersionStatusFlagged: "待审核",
};

export default function PackageCatalog() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [includeBanned, setIncludeBanned] = useState(false);
  const [expanded, setExpanded] = useState<string>();
  const [confirmation, setConfirmation] = useState<DeleteTarget>();
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const catalog = useSearchNodes({
    page,
    limit: pageSize,
    search: search || undefined,
    include_banned: includeBanned,
  });
  const packages = (catalog.data?.nodes ?? []).flatMap((node) =>
    node.id ? [{ ...node, id: node.id }] : [],
  );
  const totalPages = Math.max(catalog.data?.totalPages ?? 0, 1);

  const deletion = useMutation({
    mutationFn: ({ nodeId, version }: DeleteTarget) => {
      const path = `/selfhosted/admin/nodes/${encodeURIComponent(nodeId)}`;
      return managementRequest<void>(
        version ? `${path}/versions/${encodeURIComponent(version)}` : path,
        { method: "DELETE" },
      );
    },
    onError: (error) => {
      if ("status" in error && error.status === 401) {
        void queryClient.invalidateQueries({ queryKey: managementSessionKey });
      }
    },
    onSuccess: async (_, target) => {
      setConfirmation(undefined);
      setNotice(target.version ? `已删除 ${target.nodeId} 的 ${target.version} 版本。` : `已从目录移除 ${target.nodeId}。`);
      if (!target.version) setExpanded(undefined);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getSearchNodesQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getListAllNodesQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetNodeQueryKey(target.nodeId) }),
        queryClient.invalidateQueries({ queryKey: getListAllNodeVersionsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getListNodeVersionsQueryKey(target.nodeId) }),
        ...(target.version ? [queryClient.invalidateQueries({
          queryKey: getGetNodeVersionQueryKey(target.nodeId, target.version),
        })] : []),
      ]);
    },
  });

  useEffect(() => {
    if (catalog.data && page > totalPages) setPage(totalPages);
  }, [catalog.data, page, totalPages]);

  useEffect(() => {
    const element = dialog.current;
    if (confirmation && element && !element.open) element.showModal();
    if (!confirmation && element?.open) element.close();
  }, [confirmation]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(draft.trim());
    setPage(1);
    setExpanded(undefined);
    setNotice("");
  }

  function confirmDeletion(target: DeleteTarget) {
    deletion.reset();
    setNotice("");
    setConfirmation(target);
  }

  return (
    <div className="overflow-hidden rounded-xl border border-gray-800 bg-gray-900">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-gray-800 p-4 sm:p-5">
        <form onSubmit={submitSearch} className="flex w-full max-w-lg gap-2 sm:flex-1">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">搜索节点包</span>
            <FiSearch aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={200}
              placeholder="按包名、ID、描述或作者搜索"
              className="h-10 w-full rounded-lg border border-gray-700 bg-gray-800 pl-9 pr-3 text-sm text-white placeholder:text-gray-500 focus:border-blue-400 focus:ring-blue-400"
            />
          </label>
          <button
            type="submit"
            className={`h-10 rounded-lg border border-gray-700 px-3.5 text-sm font-medium text-gray-200 hover:bg-gray-800 ${focusRing}`}
          >
            搜索
          </button>
        </form>
        <label className="flex h-10 cursor-pointer items-center gap-2 text-sm text-gray-300">
          <input
            type="checkbox"
            checked={includeBanned}
            className="rounded border-gray-600 bg-gray-800 text-blue-600 focus:ring-blue-400"
            onChange={(event) => {
              setIncludeBanned(event.currentTarget.checked);
              setPage(1);
              setExpanded(undefined);
            }}
          />
          显示已封禁
        </label>
      </div>

      {notice && <p role="status" className="border-b border-gray-800 bg-green-950/40 px-5 py-3 text-sm text-green-300">{notice}</p>}
      {catalog.isPending && <p className="p-6 text-sm text-gray-400" role="status">正在加载节点包…</p>}
      {catalog.isError && (
        <div className="flex flex-wrap items-center gap-4 p-6">
          <p className="text-sm text-red-300" role="alert">节点包加载失败。</p>
          <button type="button" className={`text-sm font-medium text-blue-400 hover:text-blue-300 ${focusRing}`} onClick={() => void catalog.refetch()}>
            重试
          </button>
        </div>
      )}
      {catalog.isSuccess && (
        <>
          {packages.length ? (
            <ul className="m-0 list-none divide-y divide-gray-800 p-0">
              {packages.map((node) => (
                <PackageRow
                  key={node.id}
                  node={node}
                  expanded={node.id === expanded}
                  onToggle={() => setExpanded(node.id === expanded ? undefined : node.id)}
                  onDelete={confirmDeletion}
                />
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center px-4 py-14 text-center">
              <FiBox aria-hidden="true" className="mb-3 h-7 w-7 text-gray-500" />
              <p className="text-sm font-medium text-gray-200">{search ? "没有找到匹配的节点包" : "当前没有节点包"}</p>
              {search ? (
                <button
                  type="button"
                  className={`mt-3 text-sm text-blue-400 hover:text-blue-300 ${focusRing}`}
                  onClick={() => { setDraft(""); setSearch(""); setPage(1); }}
                >
                  清空搜索
                </button>
              ) : (
                <Link href="/publish" className={`mt-3 text-sm text-blue-400 hover:text-blue-300 ${focusRing}`}>发布节点</Link>
              )}
            </div>
          )}
          <div className="flex items-center justify-between gap-3 border-t border-gray-800 px-4 py-3.5 text-sm text-gray-400 sm:px-5">
            <span>共 {catalog.data?.total ?? packages.length} 个节点包</span>
            {totalPages > 1 && (
              <nav aria-label="节点包分页" className="flex items-center gap-2">
                <button type="button" aria-label="上一页" className={iconButton} disabled={page <= 1}
                  onClick={() => { setPage(page - 1); setExpanded(undefined); }}>
                  <FiChevronLeft aria-hidden="true" className="h-5 w-5" />
                </button>
                <span className="tabular-nums">{page} / {totalPages}</span>
                <button type="button" aria-label="下一页" className={iconButton} disabled={page >= totalPages}
                  onClick={() => { setPage(page + 1); setExpanded(undefined); }}>
                  <FiChevronRight aria-hidden="true" className="h-5 w-5" />
                </button>
              </nav>
            )}
          </div>
        </>
      )}

      <dialog
        ref={dialog}
        onCancel={(event) => {
          event.preventDefault();
          if (!deletion.isPending) setConfirmation(undefined);
        }}
        aria-labelledby="delete-title"
        className="w-[calc(100%-2rem)] max-w-md rounded-xl border border-gray-700 bg-gray-900 p-6 text-gray-100 shadow-xl backdrop:bg-black/75"
      >
        {confirmation && (
          <div>
            <h2 id="delete-title" className="text-lg font-semibold">{confirmation.version ? "删除版本" : "删除节点包"}</h2>
            <p className="mt-3 break-words text-sm leading-relaxed text-gray-300">
              <strong className="font-medium text-gray-100">
                {confirmation.title}{confirmation.version ? `@${confirmation.version}` : ""}
              </strong>
              {confirmation.version ? " 将无法通过 Registry 安装接口继续安装。" : " 将从公开目录移除，现有版本也将停止接受新的安装。"}
              已保存的 ZIP 会保留。
            </p>
            {deletion.isError && <p className="mt-3 text-sm text-red-300" role="alert">
              {deletion.error instanceof Error ? deletion.error.message : "删除失败，请重试。"}
            </p>}
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletion.isPending}
                onClick={() => setConfirmation(undefined)}
                className={`rounded-lg border border-gray-700 px-4 py-2 text-sm font-medium hover:bg-gray-800 disabled:opacity-50 ${focusRing}`}
              >
                取消
              </button>
              <button
                type="button"
                disabled={deletion.isPending}
                onClick={() => deletion.mutate(confirmation)}
                className={`rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-600 disabled:opacity-50 ${focusRing}`}
              >
                {deletion.isPending ? "正在删除…" : "确认删除"}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}

function PackageRow({ node, expanded, onToggle, onDelete }: {
  node: Package;
  expanded: boolean;
  onToggle: () => void;
  onDelete: (target: DeleteTarget) => void;
}) {
  const title = node.name || node.id;
  const deleted = node.status === NodeStatus.NodeStatusDeleted;
  const banned = node.status === NodeStatus.NodeStatusBanned;
  const versions = useListNodeVersions(node.id, undefined, { query: { enabled: expanded } });
  const releaseRows = (versions.data ?? []).flatMap((version) =>
    version.version ? [{ ...version, version: version.version }] : [],
  );

  return (
    <li>
      <div className="flex flex-wrap items-center gap-3 px-4 py-4 sm:flex-nowrap sm:gap-4 sm:px-5">
        <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-gray-700 bg-gray-800 text-gray-300 sm:flex">
          <FiBox aria-hidden="true" className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          {deleted || banned ? (
            <h2 className="break-words text-sm font-semibold text-gray-200">{title}</h2>
          ) : (
            <h2 className="text-sm font-semibold">
              <Link href={`/nodes/${encodeURIComponent(node.id)}`} className={`break-words text-gray-100 hover:text-blue-300 ${focusRing}`}>{title}</Link>
            </h2>
          )}
          <p className="mt-1 break-words text-xs text-gray-400">
            {node.id}
            {node.publisher?.id && <span> · {node.publisher.id}</span>}
            {node.latest_version?.version && <span> · {node.latest_version.version}</span>}
          </p>
        </div>
        {(deleted || banned) && <span className="text-xs text-amber-300">{deleted ? "已删除" : "已封禁"}</span>}
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={`${expanded ? "收起" : "展开"} ${node.id} 的版本`}
          onClick={onToggle}
          className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-gray-700 px-2.5 text-sm text-gray-200 hover:bg-gray-800 ${focusRing}`}
        >
          版本
          <FiChevronDown aria-hidden="true" className={`h-4 w-4 ${expanded ? "rotate-180" : ""}`} />
        </button>
        <button
          type="button"
          aria-label={`删除节点包 ${node.id}`}
          title={`删除节点包 ${node.id}`}
          disabled={deleted}
          onClick={() => onDelete({ nodeId: node.id, title })}
          className={`${iconButton} shrink-0 hover:border-red-800 hover:bg-red-950 hover:text-red-300`}
        >
          <FiTrash2 aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
      {expanded && (
        <div className="border-t border-gray-800/80 bg-black/10 px-4 py-3 sm:pl-[73px] sm:pr-5">
          {versions.isPending && <p className="py-2 text-sm text-gray-400" role="status">正在加载版本…</p>}
          {versions.isError && <p className="py-2 text-sm text-red-300" role="alert">版本加载失败，<button
            type="button"
            className={`font-medium text-blue-400 hover:text-blue-300 ${focusRing}`}
            onClick={() => void versions.refetch()}
          >重试</button>。</p>}
          {versions.isSuccess && (releaseRows.length ? (
            <ul className="m-0 list-none divide-y divide-gray-800 p-0">
              {releaseRows.map((version) => (
                <li key={version.version} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 break-all font-mono text-gray-200">{version.version}</span>
                  <div className="flex shrink-0 items-center gap-3">
                    {version.status && <span className="text-xs text-gray-400">{versionLabels[version.status] ?? "未知状态"}</span>}
                    <button
                      type="button"
                      aria-label={`删除 ${node.id} 的 ${version.version} 版本`}
                      title={`删除版本 ${version.version}`}
                      disabled={deleted || version.status === NodeVersionStatus.NodeVersionStatusDeleted}
                      onClick={() => onDelete({ nodeId: node.id, title, version: version.version })}
                      className={`${iconButton} hover:border-red-800 hover:bg-red-950 hover:text-red-300`}
                    >
                      <FiTrash2 aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="py-2 text-sm text-gray-400">暂时没有版本。</p>)}
        </div>
      )}
    </li>
  );
}
