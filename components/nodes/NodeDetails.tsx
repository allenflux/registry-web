import { useQueryClient } from "@tanstack/react-query";
import { intlFormatDistance } from "date-fns";
import download from "downloadjs";
import { Button, Label, Spinner } from "flowbite-react";
import { useRouter } from "next/router";
import { useState } from "react";
import { HiChevronRight, HiOutlineDownload, HiOutlineStar, HiOutlineTag, HiTrash } from "react-icons/hi";
import { MdEdit, MdOpenInNew } from "react-icons/md";
import { toast } from "react-toastify";
import analytic from "src/analytic/analytic";
import { REGISTRY_SELF_HOSTED, UNCLAIMED_ADMIN_PUBLISHER_ID } from "src/constants";
import {
  NodeStatus,
  NodeVersionStatus,
  useBanPublisherNode,
  useGetNode,
  useGetPermissionOnPublisherNodes,
  useGetUser,
  useListNodeVersions,
  useListPublishersForUser,
  useUpdateNode,
} from "@/src/api/generated";
import { useNextTranslation } from "@/src/hooks/i18n";
import CopyableCodeBlock from "../CodeBlock/CodeBlock";
import NodeAvatar from "./NodeAvatar";
import { NodeDeleteModal } from "./NodeDeleteModal";
import { NodeEditModal } from "./NodeEditModal";
import NodeStatusBadge from "./NodeStatusBadge";
import NodeVersionDialog, { VersionReleaseDate } from "./NodeVDrawer";
import PreemptedComfyNodeNamesEditModal from "./PreemptedComfyNodeNamesEditModal";
import SearchRankingEditModal from "./SearchRankingEditModal";

const downloadFile = async (url: string, filename: string) => {
  try {
    console.log("downloading file from:", url);
    const response = await fetch(url);
    const blob = await response.blob();
    download(blob, filename, "application/gzip");
  } catch (error) {
    console.error("Error downloading file:", error);
  }
};

export function formatDownloadCount(count: number): string {
  if (count === 0) return "0";

  const units = ["", "K", "M", "B"];
  const unitSize = 1000;
  const unitIndex = Math.floor(Math.log10(count) / Math.log10(unitSize));

  // Don't format if less than 1000
  if (unitIndex === 0) return count.toString();

  // Calculate the formatted number with one decimal place
  const formattedNum = (count / Math.pow(unitSize, unitIndex)).toFixed(1);

  // Remove .0 if it exists
  const cleanNum = formattedNum.endsWith(".0") ? formattedNum.slice(0, -2) : formattedNum;

  return `${cleanNum}${units[unitIndex]}`;
}

const NodeDetails = () => {
  const { t, i18n } = useNextTranslation();
  // state for drawer and modals
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);
  const [isEditModalOpen, setIsEditModal] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isSearchRankingEditModalOpen, setIsSearchRankingEditModalOpen] = useState(false);
  const [isPreemptedComfyNodeNamesEditModalOpen, setIsPreemptedComfyNodeNamesEditModalOpen] =
    useState(false);
  // useNodeList
  // parse query parameters from the URL
  // note: publisherId can be undefined when accessing `/nodes/[nodeId]`
  const router = useRouter();
  const { publisherId: _publisherId, nodeId: _nodeId, version: requestedVersion } = router.query;
  const nodeId = String(_nodeId); // nodeId is always string

  // fetch node details and permissions with no-cache headers for real-time data
  const {
    data: node,
    isLoading,
    error,
  } = useGetNode(nodeId, undefined, {
    query: {
      enabled: !!_nodeId,
    },
  });
  const publisherId = node?.publisher?.id ?? (_publisherId ? String(_publisherId) : undefined); // try use _publisherId from url while useGetNode is loading

  const { data: permissions } = useGetPermissionOnPublisherNodes(publisherId ?? "", nodeId, {
    query: {
      enabled: !REGISTRY_SELF_HOSTED && !!_nodeId && !!publisherId,
    },
  });

  const { data: user } = useGetUser({ query: { enabled: !REGISTRY_SELF_HOSTED } });
  const isAdmin = user?.isAdmin;
  const canEdit = isAdmin || permissions?.canEdit;
  const { data: myPublishers } = useListPublishersForUser({
    query: { enabled: !REGISTRY_SELF_HOSTED },
  });
  const warningForAdminEdit = isAdmin && !myPublishers?.map((e) => e.id)?.includes(publisherId); // if admin is editing a node that is not owned by them, show a warning

  const { data: nodeVersions, refetch: refetchVersions } = useListNodeVersions(
    nodeId as string,
    {
      statuses: [
        NodeVersionStatus.NodeVersionStatusActive,
        NodeVersionStatus.NodeVersionStatusPending,
        NodeVersionStatus.NodeVersionStatusFlagged,
        // show rejected versions only to publisher
        ...(!canEdit ? [] : [NodeVersionStatus.NodeVersionStatusBanned]),
      ],
    },
    {
      query: {
        enabled: !!_nodeId,
      },
    },
  );

  const linkedVersion = REGISTRY_SELF_HOSTED && typeof requestedVersion === "string" &&
    nodeVersions?.some(({ version }) => version === requestedVersion)
    ? requestedVersion
    : null;
  const visibleVersion = selectedVersion ?? linkedVersion;

  function closeVersion() {
    setSelectedVersion(null);
    if (linkedVersion) {
      const query = { ...router.query };
      delete query.version;
      void router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
    }
  }

  const isUnclaimed = node?.publisher?.id === UNCLAIMED_ADMIN_PUBLISHER_ID;
  const registryUrl = process.env.NEXT_PUBLIC_BACKEND_URL;
  const registryVersion = node?.latest_version?.version;
  const installCommand =
    REGISTRY_SELF_HOSTED && registryUrl && registryVersion
      ? `COMFY_REGISTRY_URL='${registryUrl.replaceAll("'", "'\\''")}' comfy node install ${nodeId}@${registryVersion} --no-deps`
      : `comfy node install ${nodeId}`;

  const queryClient = useQueryClient();
  const banNodeMutation = useBanPublisherNode();
  const updateNodeMutation = useUpdateNode();

  const handleBanNode = async () => {
    if (!node?.publisher?.id || !node?.id) {
      toast.error(t("Unable to ban: missing node or publisher information"));
      return;
    }

    if (!confirm(t('Are you sure you want to ban "{{name}}"?', { name: node.name }))) {
      return;
    }

    try {
      await banNodeMutation.mutateAsync({
        publisherId: node.publisher.id,
        nodeId: node.id,
      });
      toast.success(t("Node banned successfully"));
      queryClient.invalidateQueries({ queryKey: ["/nodes"] });
      router.reload();
    } catch (error) {
      console.error("Error banning node:", error);
      toast.error(t("Error banning node"));
    }
  };

  const handleUnbanNode = async () => {
    if (!node?.publisher?.id || !node?.id) {
      toast.error(t("Unable to unban: missing node or publisher information"));
      return;
    }

    if (!confirm(t('Are you sure you want to unban "{{name}}"?', { name: node.name }))) {
      return;
    }

    try {
      await updateNodeMutation.mutateAsync({
        publisherId: node.publisher.id,
        nodeId: node.id,
        data: {
          ...node,
          status: NodeStatus.NodeStatusActive,
        },
      });
      toast.success(t("Node unbanned successfully"));
      await queryClient.invalidateQueries({ queryKey: ["/nodes"] });
      if (node?.id) {
        await queryClient.invalidateQueries({ queryKey: ["/nodes", node.id] });
      }
    } catch (error) {
      console.error("Error unbanning node:", error);
      toast.error(t("Error unbanning node"));
    }
  };

  const handleOpenModal = () => {
    analytic.track("Edit Node");
    setIsEditModal(true);
  };

  const onCloseEditModal = () => {
    setIsEditModal(false);
  };

  const handleClaimNode = () => {
    if (!user) {
      router.push(`/auth/login?fromUrl=${router.asPath}`);
      return;
    }
    // Redirect to publisher selection page for claiming
    router.push(`/nodes/${nodeId}/claim`);
  };

  // redirect to correct /publishers/[publisherId]/nodes/[nodeId] if publisherId in query is different from the one in node
  // usually this happens when publisher changes, e.g. when user claims a node
  const isPublisherIdMismatchedBetweenURLandNode =
    node && _publisherId && publisherId && publisherId !== _publisherId;
  if (isPublisherIdMismatchedBetweenURLandNode) {
    router.replace(`/publishers/${publisherId}/nodes/${nodeId}`);
    return null; // prevent rendering the component while redirecting
  }

  const shouldShowLoading = isLoading || !router.isReady || !_nodeId;
  if (shouldShowLoading) {
    return (
      <div className="flex min-h-56 items-center justify-center">
        <Spinner className="" />
      </div>
    );
  }

  if (error) {
    // TODO: show error message and allow navigate back to the list
    return (
      <div className="flex justify-center items-center min-h-[calc(100vh-120px)]">
        <section className="min-w-0 bg-gray-900 text-white [overflow-wrap:anywhere]">
          <div className="max-w-screen-xl px-4 py-8 mx-auto lg:px-6 lg:py-16">
            <div className="max-w-screen-sm mx-auto text-center">
              <h1 className="mb-4 text-5xl font-extrabold tracking-tight text-primary-600 dark:text-primary-500">
                {t("Error loading node details")}
              </h1>
              {/* reason */}
              <p className="mb-4 text-lg font-normal text-gray-400">
                {t("Reason")}: {t("An unexpected error occurred. Please try again later.")}
              </p>
              {process.env.NODE_ENV === "development" && (
                <p className="text-sm text-gray-500">
                  {t("Debug info")}: {error.message}
                </p>
              )}
              <div className="mt-6">
                <Button color="blue" onClick={() => router.back()}>
                  {t("Go back")}
                </Button>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (!node) {
    return (
      <div className="flex justify-center items-center min-h-[calc(100vh-120px)]">
        <section className="min-w-0 bg-gray-900 text-white [overflow-wrap:anywhere]">
          <div className="max-w-screen-xl px-4 py-8 mx-auto lg:px-6 lg:py-16">
            <div className="max-w-screen-sm mx-auto text-center">
              <h1 className="mb-4 text-5xl font-extrabold tracking-tight text-primary-600 dark:text-primary-500">
                {t("Node not found")}
              </h1>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const hasVersionHistory = !isUnclaimed && !!nodeVersions?.length;
  const showDownload = !isUnclaimed && !!node.latest_version?.downloadUrl;
  const showInstallUnavailable = node.status === NodeStatus.NodeStatusBanned;
  const actionClass =
    "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400";

  return (
    <article className="min-w-0 text-white">
      <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="flex min-w-0 flex-[1_1_30rem] items-start gap-3.5 sm:gap-4">
          <NodeAvatar
            packageId={node.id || nodeId}
            name={node.name || nodeId}
            icon={node.icon}
            className="w-12 rounded-xl text-lg sm:w-[4.25rem] sm:text-2xl"
          />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold leading-tight tracking-tight [overflow-wrap:anywhere] sm:text-3xl lg:text-4xl">
              {node.name || nodeId}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-gray-400">
              {!isUnclaimed && node.publisher?.id && <bdi>@{node.publisher.id}</bdi>}
              {!isUnclaimed && node.latest_version?.version && (
                <bdi className="rounded bg-gray-800 px-1.5 py-0.5 font-mono text-xs font-medium text-gray-200">
                  v{node.latest_version.version}
                </bdi>
              )}
              {!isUnclaimed && node.latest_version?.createdAt && (
                <time dateTime={node.latest_version.createdAt}>
                  {intlFormatDistance(new Date(node.latest_version.createdAt), new Date(), {
                    numeric: "auto",
                    locale: i18n.language,
                  })}
                </time>
              )}
              {!!node.downloads && (
                <span className="inline-flex items-center gap-1.5">
                  <HiOutlineDownload className="size-4 shrink-0" aria-hidden="true" />
                  {formatDownloadCount(node.downloads)} {t("downloads")}
                </span>
              )}
              {!!node.github_stars && node.github_stars > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <HiOutlineStar className="size-4 shrink-0" aria-hidden="true" />
                  {formatDownloadCount(node.github_stars)} {t("GitHub stars")}
                </span>
              )}
              <NodeStatusBadge status={node.status} />
            </div>
          </div>
        </div>

        {(node.repository || showDownload) && (
          <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto lg:self-center">
            {node.repository && (
              <a
                className={`${actionClass} bg-gray-800 text-gray-200 hover:bg-gray-700 hover:text-white`}
                href={node.repository}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => analytic.track("View Repository")}
              >
                <MdOpenInNew className="size-4 shrink-0" aria-hidden="true" />
                {t("View Repository")}
              </a>
            )}
            {showDownload && (
              <button
                type="button"
                className={`${actionClass} bg-blue-600 text-white hover:bg-blue-500`}
                onClick={() => {
                  const version = node.latest_version;
                  if (version?.downloadUrl) {
                    downloadFile(version.downloadUrl, `${node.name}_${version.version}.zip`);
                  }
                  analytic.track("Download Latest Node Version");
                }}
              >
                <HiOutlineDownload className="size-4 shrink-0" aria-hidden="true" />
                {t("Download Latest")}
              </button>
            )}
          </div>
        )}
      </header>

      <div className="mt-6 grid min-w-0 gap-7 sm:mt-8 sm:gap-8">
        <div className="min-w-0">
          {showInstallUnavailable ? (
            <div className="rounded-lg bg-gray-800 p-4 text-sm text-gray-300">
              <p className="font-semibold text-gray-100">{t("This node has been banned")}</p>
              {node.status_detail && (
                <p className="mt-2 [overflow-wrap:anywhere]">{node.status_detail}</p>
              )}
              <p className="mt-2">{t("Installation is not available for this node.")}</p>
            </div>
          ) : isUnclaimed || !nodeVersions?.length ? (
            <div className="grid min-w-0 gap-3">
              <p className="text-sm text-gray-300">
                {isUnclaimed
                  ? t(
                      "This node can only be installed via git, because it's unclaimed by any publisher",
                    )
                  : t(
                      "This node can only be installed via git, because it has no versions published yet",
                    )}
              </p>
              {node.repository && (
                <CopyableCodeBlock
                  code={`cd your/path/to/ComfyUI/custom_nodes\ngit clone ${node.repository}`}
                />
              )}
            </div>
          ) : (
            <CopyableCodeBlock code={installCommand} />
          )}

          {isUnclaimed && user && !showInstallUnavailable && (
            <Button color="blue" className="mt-4 font-bold" onClick={handleClaimNode}>
              {t("Claim my node")}
            </Button>
          )}
        </div>

        {(node.description || hasVersionHistory) && (
          <div
            className={`grid min-w-0 items-start gap-7 ${
              node.description && hasVersionHistory
                ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] lg:gap-12"
                : ""
            }`}
          >
            {node.description && (
              <section aria-labelledby="node-description" className="min-w-0">
                <h2 id="node-description" className="mb-3 text-base font-semibold text-gray-100">
                  {t("Description")}
                </h2>
                <p className="max-w-[68ch] whitespace-pre-line text-sm leading-relaxed text-gray-300 [overflow-wrap:anywhere] sm:text-base">
                  {node.description}
                </p>
              </section>
            )}

            {hasVersionHistory && (
              <section aria-labelledby="node-version-history" className="min-w-0">
                <h2 id="node-version-history" className="mb-3 text-base font-semibold text-gray-100">
                  {t("Version history")}
                </h2>
                <ul className="grid max-w-[36rem] gap-1.5">
                  {nodeVersions.map((version, index) => (
                    <li key={version.id ?? `${version.version}-${version.createdAt}-${index}`}>
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        disabled={!version.version}
                        className="group flex w-full min-w-0 items-center gap-3 rounded-lg bg-gray-800/60 px-3 py-2.5 text-start transition-colors hover:bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-400 disabled:opacity-60"
                        onClick={() => {
                          setSelectedVersion(version.version ?? null);
                          analytic.track("View Node Version Details");
                        }}
                      >
                        <HiOutlineTag className="size-4 shrink-0 text-gray-400" aria-hidden="true" />
                        <span className="grid min-w-0 flex-1 gap-0.5">
                          <span className="text-sm font-medium text-gray-100 [overflow-wrap:anywhere]">
                            {t("Version")} <bdi className="font-mono">{version.version}</bdi>
                          </span>
                          {version.createdAt && (
                            <VersionReleaseDate
                              date={version.createdAt}
                              className="text-xs text-gray-400"
                            />
                          )}
                          {version.changelog?.trim() && (
                            <span className="line-clamp-1 text-xs text-gray-400 [overflow-wrap:anywhere]">
                              {version.changelog}
                            </span>
                          )}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-gray-400 group-hover:text-gray-100">
                          {t("More")}
                          <HiChevronRight className="size-4 rtl:rotate-180" aria-hidden="true" />
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>

      {(canEdit || isAdmin) && (
        <div className="mt-6 flex min-w-0 flex-wrap items-center gap-2">
          {canEdit && (
            <Button
              className="flex-shrink-0 px-4  flex items-center text-white bg-gray-700 rounded whitespace-nowrap text-[16px]"
              onClick={handleOpenModal}
            >
              <svg
                className="w-5 h-5 mr-2 text-white"
                aria-hidden="true"
                xmlns="http://www.w3.org/2000/svg"
                width="24"
                height="24"
                fill="none"
                viewBox="0 0 24 24"
              >
                <path
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="m14.304 4.844 2.852 2.852M7 7H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-4.5m2.409-9.91a2.017 2.017 0 0 1 0 2.853l-6.844 6.844L8 14l.713-3.565 6.844-6.844a2.015 2.015 0 0 1 2.852 0Z"
                />
              </svg>
              <span>{t("Edit details")}</span>
              {warningForAdminEdit && <>&nbsp;{t("(admin)")}</>}
            </Button>
          )}

          {canEdit && (
            <Button
              className="flex-shrink-0 px-4 flex items-center text-red-300 border-red-300 fill-red-300 bg-gray-700 rounded whitespace-nowrap text-[16px]"
              onClick={() => setIsDeleteModalOpen(true)}
            >
              <HiTrash className="w-5 h-5 mr-2" />
              <span>{t("Delete")}</span>
              {warningForAdminEdit && <>&nbsp;{t("(admin)")}</>}
            </Button>
          )}

          {/* Ban/Unban button - admin only */}
          {isAdmin && node.status === NodeStatus.NodeStatusActive && (
            <Button
              className="flex-shrink-0 px-4 flex items-center text-white bg-red-600 hover:bg-red-700 rounded whitespace-nowrap text-[16px]"
              onClick={handleBanNode}
              disabled={banNodeMutation.isPending}
            >
              {banNodeMutation.isPending ? (
                <Spinner size="sm" className="mr-2" />
              ) : (
                <svg
                  className="w-5 h-5 mr-2"
                  aria-hidden="true"
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <path
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="m15 9-6 6m0-6 6 6m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
                  />
                </svg>
              )}
              <span>
                {t("Ban Node")} {t("(admin)")}
              </span>
            </Button>
          )}

          {isAdmin && node.status === NodeStatus.NodeStatusBanned && (
            <Button
              className="flex-shrink-0 px-4 flex items-center text-white bg-green-600 hover:bg-green-700 rounded whitespace-nowrap text-[16px]"
              onClick={handleUnbanNode}
              disabled={updateNodeMutation.isPending}
            >
              {updateNodeMutation.isPending ? (
                <Spinner size="sm" className="mr-2" />
              ) : (
                <svg
                  className="w-5 h-5 mr-2"
                  aria-hidden="true"
                  xmlns="http://www.w3.org/2000/svg"
                  width="24"
                  height="24"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <path
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M8.5 11.5 11 14l4-4m6 2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
                  />
                </svg>
              )}
              <span>{t("Unban Node")}</span>
            </Button>
          )}

          {/* admin zone */}
          {isAdmin && (
            <>
              {/* Search Ranking: integer from 1 to 10. Lower number means higher search ranking, all else equal */}
              {null != node.search_ranking && (
                <>
                  <Label
                    className="flex-shrink-0 px-4 py-2 text-white rounded whitespace-nowrap text-[16px] flex items-center justify-between"
                    htmlFor="edit-search-ranking"
                  >
                    <button
                      className="mr-2 flex items-center justify-center"
                      id="edit-search-ranking"
                      onClick={() => {
                        setIsSearchRankingEditModalOpen(true);
                        analytic.track("Edit Search Ranking");
                      }}
                    >
                      <MdEdit className="w-4 h-4 text-white" />
                    </button>
                    <div className="flex items-center">
                      <span>
                        {t("Search Ranking")}: {node.search_ranking}
                      </span>
                    </div>
                  </Label>
                  <SearchRankingEditModal
                    nodeId={nodeId}
                    defaultSearchRanking={node.search_ranking ?? 5}
                    open={isSearchRankingEditModalOpen}
                    onClose={() => setIsSearchRankingEditModalOpen(false)}
                  />
                </>
              )}

              {/* Preempted Comfy Node Names management section */}
              <>
                <Label
                  className="flex-shrink-0 px-4 py-2 text-white rounded whitespace-nowrap text-[16px] flex items-center justify-between"
                  htmlFor="edit-preempted-comfy-node-names"
                >
                  <button
                    className="mr-2 flex items-center justify-center"
                    id="edit-preempted-comfy-node-names"
                    onClick={() => {
                      setIsPreemptedComfyNodeNamesEditModalOpen(true);
                      analytic.track("Edit Preempted Comfy Node Names");
                    }}
                  >
                    <MdEdit className="w-4 h-4 text-white" />
                  </button>
                  <div className="flex items-center">
                    <span>
                      {t("Preempted Names")}:{" "}
                      <pre className="whitespace-pre-wrap text-xs">
                        {node.preempted_comfy_node_names &&
                        node.preempted_comfy_node_names.length > 0
                          ? node.preempted_comfy_node_names.join("\n")
                          : t("None")}
                      </pre>
                    </span>
                  </div>
                </Label>
                <PreemptedComfyNodeNamesEditModal
                  nodeId={nodeId}
                  defaultPreemptedComfyNodeNames={node.preempted_comfy_node_names || []}
                  open={isPreemptedComfyNodeNamesEditModalOpen}
                  onClose={() => setIsPreemptedComfyNodeNamesEditModalOpen(false)}
                />
              </>
            </>
          )}
        </div>
      )}

      {publisherId && (
        <NodeEditModal
          onCloseEditModal={onCloseEditModal}
          nodeData={node}
          openEditModal={isEditModalOpen}
          publisherId={publisherId}
        />
      )}

      <NodeDeleteModal
        openDeleteModal={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        nodeId={nodeId}
        publisherId={publisherId}
      />

      {visibleVersion && (
        <NodeVersionDialog
          key={visibleVersion}
          onClose={closeVersion}
          nodeId={nodeId}
          publisherId={publisherId}
          versionNumber={visibleVersion}
          canEdit={canEdit}
          onUpdate={() => {
            refetchVersions();
          }}
        />
      )}
    </article>
  );
};

export default NodeDetails;
