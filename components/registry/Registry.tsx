import algoliasearch from "algoliasearch/lite";
import { Pagination } from "flowbite-react";
import Link from "next/link";
import singletonRouter from "next/router";
import React from "react";
import { FiArrowRight, FiBox, FiSearch, FiX } from "react-icons/fi";
import { Configure, Hits, InstantSearch } from "react-instantsearch";
import { createInstantSearchRouterNext } from "react-instantsearch-router-nextjs";
import { INSTANT_SEARCH_INDEX_NAME, REGISTRY_SELF_HOSTED } from "src/constants";
import Autocomplete from "@/components/Search/Autocomplete";
import { useSearchNodes } from "@/src/api/generated";
import { useNextTranslation } from "@/src/hooks/i18n";
import CustomSearchPagination from "../common/CustomSearchPagination";
import GenericHeader from "../common/GenericHeader";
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
  const { t } = useNextTranslation();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [input, setInput] = React.useState("");
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const { data, isError, isPending } = useSearchNodes({
    page,
    limit: 24,
    search: search || undefined,
    include_banned: false,
  });
  const nodes = data?.nodes ?? [];
  const totalPages = data?.totalPages ?? 0;

  return (
    <section className="mx-auto max-w-6xl px-4 pb-10 pt-7 sm:pt-10">
      <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">{t("All Nodes")}</h1>
      <form
        role="search"
        className="mb-6 mt-4 flex min-w-0 max-w-xl items-center gap-2 rounded-xl border border-gray-700 bg-gray-800/70 p-1.5 focus-within:border-blue-400/60 focus-within:ring-2 focus-within:ring-blue-500/20"
        onSubmit={(event) => {
          event.preventDefault();
          setSearch(input.trim());
          setPage(1);
        }}
      >
        <label htmlFor="registry-search" className="sr-only">{t("Search Nodes")}</label>
        <FiSearch aria-hidden="true" className="ms-2 h-4 w-4 shrink-0 text-gray-400" />
        <input
          ref={inputRef}
          id="registry-search"
          type="search"
          placeholder={t("Search Nodes")}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          className="h-9 min-w-0 flex-1 border-0 bg-transparent px-1 text-base text-white placeholder:text-gray-400 focus:ring-0 sm:text-sm [&::-webkit-search-cancel-button]:appearance-none"
        />
        {(input || search) && (
          <button
            type="button"
            aria-label={t("Clear")}
            title={t("Clear")}
            onClick={() => {
              setInput("");
              setSearch("");
              setPage(1);
              inputRef.current?.focus();
            }}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-700 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400"
          >
            <FiX className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        <button
          type="submit"
          className="h-9 shrink-0 rounded-lg bg-blue-700 px-3 text-sm font-medium text-white hover:bg-blue-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 sm:px-4"
        >
          {t("Search")}
        </button>
      </form>
      <div aria-busy={isPending} aria-live="polite">
        {isPending && <p role="status" className="text-sm text-gray-300">{t("Loading...")}</p>}
        {isError && <p role="alert" className="text-sm text-red-300">{t("Error loading nodes. Please try again later.")}</p>}
        {data && nodes.length === 0 && (
          <p className="rounded-lg border border-dashed border-gray-700 p-6 text-sm text-gray-300">{t("No nodes found")}</p>
        )}
      </div>
      <ul className="grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {nodes.map((node) => {
          if (!node.id) return null;
          const publisher = node.publisher?.name || node.publisher?.id;
          const version = node.latest_version?.version;

          return (
            <li key={node.id}>
              <Link
                href={`/nodes/${encodeURIComponent(node.id)}`}
                className="group flex h-full min-w-0 flex-col rounded-xl border border-gray-700/80 bg-gray-800/60 p-4 text-white transition-colors hover:border-blue-400/60 hover:bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-400/20 bg-blue-500/10 text-blue-200">
                    <FiBox className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h2 className="break-words font-semibold leading-snug">{node.name || node.id}</h2>
                    {publisher && <p className="mt-0.5 truncate text-xs text-gray-400">{publisher}</p>}
                  </div>
                  <FiArrowRight className="h-4 w-4 shrink-0 text-gray-400 group-hover:text-blue-200 rtl:rotate-180" aria-hidden="true" />
                </div>
                {node.description && <p className="mt-3 line-clamp-2 break-words text-sm leading-5 text-gray-300">{node.description}</p>}
                {version && (
                  <div className="mt-auto pt-3">
                    <span className="inline-block max-w-full break-all rounded-md border border-gray-700 px-2 py-0.5 text-xs tabular-nums text-gray-300">{version}</span>
                  </div>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {totalPages > 1 && (
        <div className="mt-5">
          <Pagination
            currentPage={page}
            totalPages={totalPages}
            onPageChange={setPage}
            previousLabel={t("Previous")}
            nextLabel={t("Next")}
          />
        </div>
      )}
    </section>
  );
}

export default REGISTRY_SELF_HOSTED ? SelfHostedRegistry : HostedRegistry;
