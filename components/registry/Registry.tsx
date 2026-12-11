import { useQuery } from "@tanstack/react-query";
import algoliasearch from "algoliasearch/lite";
import Link from "next/link";
import singletonRouter from "next/router";
import React from "react";
import { FiChevronLeft, FiChevronRight, FiSearch, FiX } from "react-icons/fi";
import { HiDownload, HiStar } from "react-icons/hi";
import { Configure, Hits, InstantSearch } from "react-instantsearch";
import { createInstantSearchRouterNext } from "react-instantsearch-router-nextjs";
import { INSTANT_SEARCH_INDEX_NAME, REGISTRY_SELF_HOSTED } from "src/constants";
import Autocomplete from "@/components/Search/Autocomplete";
import { useSearchNodes } from "@/src/api/generated";
import { customInstance } from "@/src/api/mutator/axios-instance";
import { useNextTranslation } from "@/src/hooks/i18n";
import CustomSearchPagination from "../common/CustomSearchPagination";
import GenericHeader from "../common/GenericHeader";
import NodeAvatar from "../nodes/NodeAvatar";
import { PublisherId } from "../Search/PublisherId";
import Hit from "../Search/SearchHit";

const HostedRegistry = () => {
  const { t } = useNextTranslation();
  const [searchClient] = React.useState(() =>
    algoliasearch(
      process.env.NEXT_PUBLIC_ALGOLIA_APP_ID as string,
      process.env.NEXT_PUBLIC_ALGOLIA_SEARCH_KEY as string,
    ),
  );
  return (
    <div className="relative bg-gray-900 mb-12">
      <GenericHeader
        title={t("Welcome to ComfyUI Registry")}
        subTitle={t("View nodes or sign in to create and publish your own")}
        buttonText={t("Get Started")}
        buttonLink="/nodes"
      />

      <div className="md:w-full w-full mt-4">
        <InstantSearch
          searchClient={searchClient}
          indexName={INSTANT_SEARCH_INDEX_NAME}
          routing={{
            router: Object.assign(
              createInstantSearchRouterNext({
                singletonRouter,
              }),
              { cleanUrlOnDispose: false },
            ),
          }}
          future={{
            preserveSharedStateOnUnmount: true,
          }}
        >
          <header className="header">
            <div className="header-wrapper wrapper">
              <Autocomplete
                searchClient={searchClient}
                placeholder={t("Search Nodes")}
                detachedMediaQuery="none"
                openOnFocus
                autoFocus
              />
            </div>
          </header>

          {/* Configure component to set Algolia query parameters */}
          <Configure attributesToSnippet={["name:7", "description:15"]} snippetEllipsisText="…" />

          {/* Display search results */}
          <div className="wrapper mt-4 w-full">
            <Hits hitComponent={Hit} />
          </div>

          <div className="mt-4">
            <CustomSearchPagination />
          </div>
        </InstantSearch>
      </div>
    </div>
  );
};

function SelfHostedRegistry() {
  const { t, currentLanguage } = useNextTranslation();
  const { t: catalogText } = useNextTranslation("management");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [input, setInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [composing, setComposing] = React.useState(false);
  const [exact, setExact] = React.useState(false);
  const draft = exact ? input : input.trim();

  React.useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key !== "/" || event.defaultPrevented || event.isComposing ||
        event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable ||
        target.closest("input, textarea, select, [role='textbox']"))) return;
      if (document.querySelector("dialog[open], [aria-modal='true']")) return;
      event.preventDefault();
      inputRef.current?.focus();
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  React.useEffect(() => {
    if (composing || draft === search) return;
    const timeout = window.setTimeout(() => {
      setSearch(draft);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [draft, search, composing]);
  const { data, isError, isPending } = useSearchNodes({
    page,
    limit: 24,
    search: search || undefined,
    include_banned: false,
  }, { query: { enabled: !exact } });
  const nodes = data?.nodes ?? [];
  const totalPages = data?.totalPages ?? 0;
  const formatMetric = React.useMemo(() => new Intl.NumberFormat(currentLanguage, {
    notation: "compact",
    maximumFractionDigits: 1,
  }), [currentLanguage]);

  function clearSearch() {
    setInput("");
    setSearch("");
    setPage(1);
    inputRef.current?.focus();
  }

  return (
    <section className="mx-auto max-w-6xl px-4 pb-10 pt-7 sm:pt-10">
      <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{t("Welcome to ComfyUI Registry")}</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-gray-300 sm:text-base">
        {catalogText("catalog.welcomeSubtitle")}
      </p>
      <form
        role="search"
        className="registry-search-field mb-4 mt-5 flex w-full min-w-0 items-center gap-2.5 rounded-md border px-2.5 sm:gap-3 sm:px-3.5"
        onSubmit={(event) => {
          event.preventDefault();
          if (composing) return;
          setSearch(draft);
          setPage(1);
        }}
      >
        <label htmlFor="registry-search" className="sr-only">
          {catalogText(exact ? "catalog.exactNodeIdPlaceholder" : "catalog.searchLabel")}
        </label>
        <FiSearch aria-hidden="true" className="registry-search-icon h-5 w-5 shrink-0" />
        <input
          ref={inputRef}
          id="registry-search"
          type="search"
          placeholder={catalogText(exact ? "catalog.exactNodeIdPlaceholder" : "catalog.searchPlaceholder")}
          aria-keyshortcuts="/"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={() => setComposing(false)}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || composing || (!input && !search)) return;
            event.preventDefault();
            clearSearch();
          }}
          className="registry-search-input h-11 min-w-0 flex-1 border-0 bg-transparent px-0 text-base focus:ring-0 [&::-webkit-search-cancel-button]:appearance-none"
        />
        {(input || search) && (
          <button
            type="button"
            aria-label={catalogText("catalog.clearSearch")}
            title={catalogText("catalog.clearSearch")}
            onClick={clearSearch}
            className="registry-control registry-search-clear inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md"
          >
            <FiX className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          aria-pressed={exact}
          onClick={() => {
            const nextExact = !exact;
            if (!composing) {
              setSearch(nextExact ? input : input.trim());
              setPage(1);
            }
            setExact(nextExact);
            inputRef.current?.focus();
          }}
          className="registry-control inline-flex h-8 shrink-0 items-center rounded-md border border-blue-200 px-2 text-xs font-medium text-blue-900 hover:bg-blue-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 aria-pressed:border-blue-600 aria-pressed:bg-blue-100 aria-pressed:text-blue-950 sm:px-2.5"
        >
          {catalogText("catalog.exactNodeId")}
        </button>
      </form>
      {exact ? (
        <ClassTypeMatches classType={search} />
      ) : (
        <>
          <div aria-busy={isPending} aria-live="polite">
            {isPending && <p role="status" className="text-sm text-gray-300">{t("Loading...")}</p>}
            {isError && <p role="alert" className="text-sm text-red-300">{t("Error loading nodes. Please try again later.")}</p>}
            {data && (nodes.length > 0 ? (
              <p className="sr-only">{catalogText("catalog.count", { count: data.total ?? nodes.length })}</p>
            ) : <p className="rounded-lg border border-dashed border-gray-700 p-6 text-sm text-gray-300">{t("No nodes found")}</p>)}
          </div>
          <ul className="registry-result-grid grid list-none gap-2.5 p-0">
            {nodes.map((node) => {
              if (!node.id) return null;
              const publisherId = node.publisher?.id;
              const publisherName = node.publisher?.name || publisherId;
              const version = node.latest_version?.version;
              const downloads = node.downloads ?? 0;
              const stars = node.github_stars ?? 0;

              return (
                <li key={node.id}>
                  <Link
                    href={`/nodes/${encodeURIComponent(node.id)}`}
                    className="registry-control registry-pack-card flex h-full min-w-0 flex-col rounded-lg p-4 text-white"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <NodeAvatar
                        packageId={node.id}
                        name={node.name || node.id}
                        icon={node.icon}
                        className="w-8 rounded-md text-xs"
                      />
                      <h2 className="min-w-0 break-words font-bold leading-snug tracking-tight" dir="auto">{node.name || node.id}</h2>
                    </div>
                    {node.description && <p className="mb-1 mt-3 line-clamp-2 break-words text-sm leading-relaxed text-gray-300" dir="auto">{node.description}</p>}
                    {(publisherName || version || downloads > 0 || stars > 0) && (
                      <div className="registry-package-meta mt-auto flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 pt-4 text-xs">
                        {publisherName && <bdi title={publisherName} className="max-w-full truncate">{publisherId ? <PublisherId publisherId={publisherId} /> : publisherName}</bdi>}
                        {version && <bdi title={version} className="max-w-full truncate">{version}</bdi>}
                        {downloads > 0 && (
                          <span title={t("Installs")} className="inline-flex items-center gap-1 tabular-nums">
                            <HiDownload className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="sr-only">{t("Installs")} </span>{formatMetric.format(downloads)}
                          </span>
                        )}
                        {stars > 0 && (
                          <span title={t("GitHub Stars")} className="inline-flex items-center gap-1 tabular-nums">
                            <HiStar className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="sr-only">{t("GitHub Stars")} </span>{formatMetric.format(stars)}
                          </span>
                        )}
                      </div>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
          {totalPages > 1 && <CatalogPagination page={page} total={totalPages} onChange={setPage} />}
        </>
      )}
    </section>
  );
}

type ClassTypeCandidate = { node_id: string; version: string; name?: string };

function ClassTypeMatches({ classType }: { classType: string }) {
  const { t } = useNextTranslation("management");
  const url = "/comfy-nodes/resolve";
  const canResolve = !!classType.trim();
  const query = useQuery({
    queryKey: [url, classType],
    queryFn: ({ signal }) => customInstance<{ candidates: ClassTypeCandidate[] }>({
      url, method: "GET", params: { class_type: classType }, signal,
    }),
    enabled: canResolve,
    retry: false,
  });

  return (
    <div aria-live="polite" aria-busy={canResolve && query.isPending}>
      {!canResolve ? (
        <p className="text-sm text-gray-400">{t("catalog.exactNodeIdPrompt")}</p>
      ) : query.isPending ? (
        <p role="status" className="text-sm text-gray-300">{t("catalog.loading")}</p>
      ) : query.isError ? (
        <div className="text-sm text-red-300">
          <p role="alert">{t("catalog.exactNodeIdError")}</p>
          <button
            type="button"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
            className="mt-1 text-blue-300 underline focus-visible:outline focus-visible:outline-blue-400 disabled:opacity-50"
          >
            {t("common.retry")}
          </button>
        </div>
      ) : query.data.candidates.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-700 p-6 text-sm text-gray-300">
          {t("catalog.exactNodeIdEmpty")}
        </p>
      ) : (
        <ul className="registry-result-grid grid list-none gap-2.5 p-0">
          {query.data.candidates.map(({ node_id: nodeId, version, name }) => (
            <li key={nodeId}>
              <Link
                href={`/nodes/${encodeURIComponent(nodeId)}?version=${encodeURIComponent(version)}`}
                className="registry-control registry-pack-card flex h-full flex-col gap-1 rounded-lg p-4 text-white"
              >
                <bdi className="min-w-0 font-semibold [overflow-wrap:anywhere]">{name || nodeId}</bdi>
                {name && name !== nodeId && <bdi className="break-all font-mono text-xs text-gray-400">{nodeId}</bdi>}
                <span className="text-sm text-gray-300">
                  {t("common.version")} <bdi className="font-mono text-blue-300">{version}</bdi>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CatalogPagination({ page, total, onChange }: { page: number; total: number; onChange: (page: number) => void }) {
  const { t } = useNextTranslation();
  const { t: catalogText } = useNextTranslation("management");
  const pageNumbers = total <= 5
    ? Array.from({ length: total }, (_, index) => index + 1)
    : [...new Set([1, page - 1, page, page + 1, total])]
        .filter((number) => number >= 1 && number <= total)
        .sort((a, b) => a - b);
  const pageLabel = (number: number) => catalogText("catalog.pageIndicator", { page: number, total });

  return (
    <nav aria-label={catalogText("catalog.pagination")} className="mt-7 flex items-center justify-end gap-2">
      <button type="button" aria-label={t("Previous")} title={t("Previous")}
        className="registry-control registry-page-button" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        <FiChevronLeft className="h-[18px] w-[18px] rtl:rotate-180" aria-hidden="true" />
      </button>
      <span className="text-sm tabular-nums text-gray-300 sm:hidden" aria-current="page">{pageLabel(page)}</span>
      <div className="hidden items-center gap-1.5 sm:flex">
        {pageNumbers.map((number, index) => (
          <React.Fragment key={number}>
            {index > 0 && number - pageNumbers[index - 1] > 1 && <span className="px-1 text-gray-400" aria-hidden="true">…</span>}
            <button type="button" aria-label={pageLabel(number)} aria-current={page === number ? "page" : undefined}
              className="registry-control registry-page-button" onClick={() => onChange(number)}>{number}</button>
          </React.Fragment>
        ))}
      </div>
      <button type="button" aria-label={t("Next")} title={t("Next")}
        className="registry-control registry-page-button" disabled={page >= total} onClick={() => onChange(page + 1)}>
        <FiChevronRight className="h-[18px] w-[18px] rtl:rotate-180" aria-hidden="true" />
      </button>
    </nav>
  );
}

export default REGISTRY_SELF_HOSTED ? SelfHostedRegistry : HostedRegistry;
