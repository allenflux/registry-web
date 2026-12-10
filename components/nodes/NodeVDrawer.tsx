import { useQueryClient } from "@tanstack/react-query";
import { Modal, Spinner } from "flowbite-react";
import { useState } from "react";
import { HiOutlineDownload, HiOutlineTrash } from "react-icons/hi";
import { toast } from "react-toastify";
import analytic from "src/analytic/analytic";
import { INVALIDATE_CACHE_OPTION, shouldInvalidate } from "@/components/cache-control";
import { useGetNodeVersion, useUpdateNodeVersion } from "@/src/api/generated";
import { useNextTranslation } from "@/src/hooks/i18n";
import { NodeVersionDeleteModal } from "./NodeVersionDeleteModal";

export function VersionReleaseDate({ date, className }: { date: string; className?: string }) {
  const { currentLanguage } = useNextTranslation();
  const timestamp = new Date(date);
  if (!Number.isFinite(timestamp.getTime())) return null;

  return (
    <time dateTime={date} className={className}>
      {new Intl.DateTimeFormat(currentLanguage, { dateStyle: "medium", timeStyle: "short" }).format(
        timestamp,
      )}
    </time>
  );
}

type NodeVersionDialogProps = {
  onClose: () => void;
  publisherId?: string;
  canEdit?: boolean;
  onUpdate: () => void;
  nodeId: string;
  versionNumber: string;
};

const dialogTheme = {
  root: {
    base: "fixed inset-0 z-50 overflow-y-auto overflow-x-hidden",
    show: { on: "flex bg-black/55 backdrop-blur-[2px]" },
  },
  content: {
    base: "relative w-full p-4",
    inner:
      "relative flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-2xl bg-gray-900 shadow-2xl ring-1 ring-gray-700",
  },
  header: {
    base: "flex items-start justify-between gap-3 px-5 pt-5 sm:px-6 sm:pt-6",
    title: "min-w-0 pt-1 text-lg font-semibold text-gray-100 [overflow-wrap:anywhere]",
    close: {
      base: "inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-800 hover:text-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400",
    },
  },
  body: { base: "min-h-0 overflow-y-auto px-5 pb-5 pt-2 sm:px-6 sm:pb-6" },
};

export default function NodeVersionDialog({
  publisherId,
  nodeId,
  versionNumber,
  onClose,
  onUpdate,
  canEdit = false,
}: NodeVersionDialogProps) {
  const { t } = useNextTranslation();
  const { data: version, isLoading, isError, refetch } = useGetNodeVersion(nodeId, versionNumber);
  const updateNodeVersionMutation = useUpdateNodeVersion();
  const queryClient = useQueryClient();
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const canManageVersion = canEdit && !!publisherId && !!version?.id;
  const changelog = version?.changelog?.trim();

  const handleToggleDeprecate = () => {
    if (!version?.id || !publisherId) return;

    analytic.track("Deprecate Node Version", {
      version: version.version,
      publisherId,
      nodeId,
    });

    updateNodeVersionMutation.mutate(
      {
        versionId: version.id,
        publisherId,
        nodeId,
        data: { deprecated: !version.deprecated },
      },
      {
        onError: () => {
          toast.error(t("Could not update version. Please try again."));
        },
        onSuccess: () => {
          queryClient.fetchQuery(
            shouldInvalidate.getListNodeVersionsQueryOptions(
              nodeId,
              undefined,
              INVALIDATE_CACHE_OPTION,
            ),
          );
          toast.success(t("Version updated successfully"));
          onUpdate();
          refetch();
        },
      },
    );
  };

  return (
    <>
      <Modal show={!isDeleteModalOpen} size="lg" dismissible onClose={onClose} theme={dialogTheme}>
        <Modal.Header as="h2">
          {t("Version")} <bdi className="font-mono">{versionNumber}</bdi>
        </Modal.Header>
        <Modal.Body>
          {isLoading ? (
            <p role="status" className="flex items-center gap-2 py-3 text-sm text-gray-400">
              <Spinner size="sm" aria-hidden="true" />
              {t("Loading...")}
            </p>
          ) : isError || !version ? (
            <p role="status" className="py-3 text-sm text-gray-300">
              {isError
                ? t("An unexpected error occurred. Please try again later.")
                : t("Version not found")}
            </p>
          ) : (
            <>
              {version.createdAt && (
                <p className="text-sm text-gray-400">
                  {t("Released")} <VersionReleaseDate date={version.createdAt} />
                </p>
              )}

              {changelog && (
                <section className="mt-5 rounded-xl bg-gray-800/75 px-4 py-3.5">
                  <h3 className="mb-1.5 text-sm font-semibold text-gray-100">{t("Updates")}</h3>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-300 [overflow-wrap:anywhere]">
                    {changelog}
                  </p>
                </section>
              )}

              {canManageVersion && (
                <label className="mt-5 flex cursor-pointer items-start gap-3 text-gray-200">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 shrink-0 rounded border-gray-600 bg-gray-800 text-blue-600 focus:ring-blue-500"
                    checked={!!version.deprecated}
                    disabled={updateNodeVersionMutation.isPending}
                    onChange={handleToggleDeprecate}
                  />
                  <span className="grid gap-1 text-sm">
                    {t("Deprecate version")}
                    <span className="text-xs text-gray-400">
                      {t("Users will see a warning prompting them to use another version.")}
                    </span>
                  </span>
                </label>
              )}

              {(version.downloadUrl || canManageVersion) && (
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  {version.downloadUrl && (
                    <a
                      href={version.downloadUrl}
                      className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
                      onClick={() =>
                        analytic.track("Download Node Version", {
                          version: version.version,
                          publisherId,
                          nodeId,
                        })
                      }
                    >
                      <HiOutlineDownload className="size-4 shrink-0" aria-hidden="true" />
                      {t("Download Version {{version}}", {
                        version: version.version ?? versionNumber,
                      })}
                    </a>
                  )}
                  {canManageVersion && (
                    <button
                      type="button"
                      className="inline-flex min-h-10 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-red-300 transition-colors hover:bg-red-900/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-300"
                      onClick={() => setIsDeleteModalOpen(true)}
                    >
                      <HiOutlineTrash className="size-4 shrink-0" aria-hidden="true" />
                      {t("Delete Version")}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </Modal.Body>
      </Modal>
      {isDeleteModalOpen && version?.id && publisherId && (
        <NodeVersionDeleteModal
          openDeleteModal
          onCloseDeleteModal={() => setIsDeleteModalOpen(false)}
          nodeId={nodeId}
          versionId={version.id}
          publisherId={publisherId}
        />
      )}
    </>
  );
}
