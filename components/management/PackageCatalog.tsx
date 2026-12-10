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
import { useNextTranslation } from "@/src/hooks/i18n";
import { managementRequest, managementSessionKey } from "@/src/hooks/useManagementSession";

const pageSize = 20;
const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400";
const iconButton = "registry-control registry-secondary-action inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-300 disabled:cursor-not-allowed disabled:opacity-40";

type Package = Node & { id: string };
type DeleteTarget = {
  nodeId: string;
  title: string;
  version?: string;
};

const versionLabelKeys: Record<NodeVersionStatus, string> = {
  NodeVersionStatusActive: "status.published",
  NodeVersionStatusBanned: "status.banned",
  NodeVersionStatusDeleted: "status.deleted",
  NodeVersionStatusPending: "status.pending",
  NodeVersionStatusFlagged: "status.review",
};

export default function PackageCatalog() {
  const { t } = useNextTranslation("management");
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [includeBanned, setIncludeBanned] = useState(false);
  const [expanded, setExpanded] = useState<string>();
  const [confirmation, setConfirmation] = useState<DeleteTarget>();
  const [notice, setNotice] = useState<DeleteTarget>();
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
      setNotice(target);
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
    setNotice(undefined);
  }

  function confirmDeletion(target: DeleteTarget) {
    deletion.reset();
    setNotice(undefined);
    setConfirmation(target);
  }

  return (
    <div className="overflow-hidden rounded-xl border border-gray-800 bg-gray-900">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-gray-800 p-4 sm:p-5">
        <form onSubmit={submitSearch} className="flex w-full max-w-lg gap-2 sm:flex-1">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">{t("catalog.searchLabel")}</span>
            <FiSearch aria-hidden="true" className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={200}
              placeholder={t("catalog.searchPlaceholder")}
              className="h-10 w-full rounded-lg border border-gray-700 bg-gray-800 ps-9 pe-3 text-sm text-white placeholder:text-gray-500 focus:border-blue-400 focus:ring-blue-400"
            />
          </label>
          <button
            type="submit"
            className={`h-10 rounded-lg border border-gray-700 px-3.5 text-sm font-medium text-gray-200 hover:bg-gray-800 ${focusRing}`}
          >
            {t("common.search")}
          </button>
        </form>
        <label className="flex h-10 cursor-pointer items-center gap-2 text-sm text-gray-300">
          <input
            type="checkbox"
            className="rounded border-gray-600 bg-gray-800 text-blue-600 focus:ring-blue-400"
            checked={includeBanned}
            onChange={(event) => {
              setIncludeBanned(event.currentTarget.checked);
              setPage(1);
              setExpanded(undefined);
            }}
          />
          {t("catalog.showBanned")}
        </label>
      </div>

      {notice && <p role="status" className="border-b border-gray-800 bg-green-950/40 px-5 py-3 text-sm text-green-300">{t(notice.version ? "catalog.deletedVersion" : "catalog.removedPackage", { name: notice.nodeId, version: notice.version })}</p>}
      {catalog.isPending && <p className="p-6 text-sm text-gray-400" role="status">{t("catalog.loading")}</p>}
      {catalog.isError && (
        <div className="flex flex-wrap items-center gap-4 p-6">
          <p className="text-sm text-red-300" role="alert">{t("catalog.loadFailed")}</p>
          <button type="button" className={`text-sm font-medium text-blue-400 hover:text-blue-300 ${focusRing}`} onClick={() => void catalog.refetch()}>
            {t("common.retry")}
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
              <p className="text-sm font-medium text-gray-200">{t(search ? "catalog.noMatches" : "catalog.empty")}</p>
              {search ? (
                <button
                  type="button"
                  className={`mt-3 text-sm text-blue-400 hover:text-blue-300 ${focusRing}`}
                  onClick={() => { setDraft(""); setSearch(""); setPage(1); }}
                >
                  {t("catalog.clearSearch")}
                </button>
              ) : (
                <Link href="/publish" className={`mt-3 text-sm text-blue-400 hover:text-blue-300 ${focusRing}`}>{t("common.publish")}</Link>
              )}
            </div>
          )}
          <div className="flex items-center justify-between gap-3 border-t border-gray-800 px-4 py-3.5 text-sm text-gray-400 sm:px-5">
            <span>{t("catalog.count", { count: catalog.data?.total ?? packages.length })}</span>
            {totalPages > 1 && (
              <nav aria-label={t("catalog.pagination")} className="flex items-center gap-2">
                <button type="button" aria-label={t("catalog.previousPage")} className={iconButton} disabled={page <= 1}
                  onClick={() => { setPage(page - 1); setExpanded(undefined); }}>
                  <FiChevronLeft aria-hidden="true" className="h-5 w-5 rtl:rotate-180" />
                </button>
                <span className="tabular-nums">{t("catalog.pageIndicator", { page, total: totalPages })}</span>
                <button type="button" aria-label={t("catalog.nextPage")} className={iconButton} disabled={page >= totalPages}
                  onClick={() => { setPage(page + 1); setExpanded(undefined); }}>
                  <FiChevronRight aria-hidden="true" className="h-5 w-5 rtl:rotate-180" />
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
            <h2 id="delete-title" className="text-lg font-semibold">{t(confirmation.version ? "catalog.deleteVersion" : "catalog.deletePackage")}</h2>
            <p className="mt-3 break-words text-sm leading-relaxed text-gray-300">
              {t(confirmation.version ? "catalog.versionDeleteDescription" : "catalog.packageDeleteDescription", {
                package: confirmation.version ? `${confirmation.title}@${confirmation.version}` : confirmation.title,
              })}
            </p>
            {deletion.isError && <p className="mt-3 text-sm text-red-300" role="alert">
              {t("catalog.deleteFailed")}
            </p>}
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={deletion.isPending}
                onClick={() => setConfirmation(undefined)}
                className={`rounded-lg border border-gray-700 px-4 py-2 text-sm font-medium hover:bg-gray-800 disabled:opacity-50 ${focusRing}`}
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                disabled={deletion.isPending}
                onClick={() => deletion.mutate(confirmation)}
                className={`rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-600 disabled:opacity-50 ${focusRing}`}
              >
                {t(deletion.isPending ? "catalog.deleting" : "catalog.confirmDelete")}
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
  const { t } = useNextTranslation("management");
  const title = node.name || node.id;
  const deleted = node.status === NodeStatus.NodeStatusDeleted;
  const banned = node.status === NodeStatus.NodeStatusBanned;
  const metadata = [title !== node.id ? node.id : null, node.publisher?.id, node.latest_version?.version]
    .filter(Boolean)
    .join(" · ");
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
            <h2 className="break-words text-sm font-semibold text-gray-200"><bdi>{title}</bdi></h2>
          ) : (
            <h2 className="text-sm font-semibold">
              <Link href={`/nodes/${encodeURIComponent(node.id)}`} className={`break-words text-gray-100 hover:text-blue-300 ${focusRing}`}><bdi>{title}</bdi></Link>
            </h2>
          )}
          {metadata && <p className="mt-1 break-words text-xs text-gray-400"><bdi>{metadata}</bdi></p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3 sm:gap-4">
          {(deleted || banned) && <span className="text-xs text-amber-300">{t(deleted ? "status.deleted" : "status.banned")}</span>}
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={t(expanded ? "catalog.hideVersions" : "catalog.showVersions", { name: node.id })}
            onClick={onToggle}
            className="registry-control registry-secondary-action inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm text-gray-200"
          >
            {t("common.versions")}
            <FiChevronDown aria-hidden="true" className={`h-4 w-4 ${expanded ? "rotate-180" : ""}`} />
          </button>
          <button
            type="button"
            aria-label={t("catalog.deletePackageLabel", { name: node.id })}
            title={t("catalog.deletePackageLabel", { name: node.id })}
            disabled={deleted}
            onClick={() => onDelete({ nodeId: node.id, title })}
            className={`${iconButton} registry-delete-action shrink-0`}
          >
            <FiTrash2 aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
      </div>
      {expanded && (
        <div className="border-t border-gray-800/80 bg-black/10 px-4 py-3 sm:ps-[73px] sm:pe-5">
          {versions.isPending && <p className="py-2 text-sm text-gray-400" role="status">{t("catalog.loadingVersions")}</p>}
          {versions.isError && <p className="py-2 text-sm text-red-300" role="alert">
            {t("catalog.versionsFailed")}{" "}<button
            type="button"
            className={`font-medium text-blue-400 hover:text-blue-300 ${focusRing}`}
            onClick={() => void versions.refetch()}
          >{t("common.retry")}</button></p>}
          {versions.isSuccess && (releaseRows.length ? (
            <ul className="m-0 list-none divide-y divide-gray-800 p-0">
              {releaseRows.map((version) => (
                <li key={version.version} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <bdi dir="ltr" className="min-w-0 break-all font-mono text-gray-200">{version.version}</bdi>
                  <div className="flex shrink-0 items-center gap-3">
                    {version.status && (
                      <span className="registry-version-status" data-status={version.status}>
                        {t(versionLabelKeys[version.status] ?? "status.unknown")}
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={t("catalog.deleteVersionLabel", { name: node.id, version: version.version })}
                      title={t("catalog.deleteVersionLabel", { name: node.id, version: version.version })}
                      disabled={deleted || version.status === NodeVersionStatus.NodeVersionStatusDeleted}
                      onClick={() => onDelete({ nodeId: node.id, title, version: version.version })}
                      className={`${iconButton} registry-delete-action`}
                    >
                      <FiTrash2 aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="py-2 text-sm text-gray-400">{t("catalog.noVersions")}</p>)}
        </div>
      )}
    </li>
  );
}
