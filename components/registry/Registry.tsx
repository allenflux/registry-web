import algoliasearch from "algoliasearch/lite";
import { Pagination } from "flowbite-react";
import Link from "next/link";
import singletonRouter from "next/router";
import React from "react";
import { Configure, Hits, InstantSearch } from "react-instantsearch";
import { createInstantSearchRouterNext } from "react-instantsearch-router-nextjs";
import { INSTANT_SEARCH_INDEX_NAME, REGISTRY_SELF_HOSTED } from "src/constants";
import Autocomplete from "@/components/Search/Autocomplete";
import { useListAllNodes } from "@/src/api/generated";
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
  const [page, setPage] = React.useState(1);
  const { data, isError, isPending } = useListAllNodes({
    page,
    limit: 24,
    include_banned: false,
    latest: true,
  });
  const nodes = data?.nodes ?? [];
  const totalPages = data?.totalPages ?? 0;

  return (
    <section className="mx-auto max-w-6xl px-4 py-8" aria-busy={isPending}>
      <h1 className="mb-5 text-2xl font-semibold text-white">{t("All Nodes")}</h1>
      {isPending && <p role="status">{t("Loading...")}</p>}
      {isError && <p role="alert">{t("Error loading nodes. Please try again later.")}</p>}
      {data && nodes.length === 0 && <p>{t("No nodes found")}</p>}
      <ul className="grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {nodes.map((node) => {
          if (!node.id) return null;
          const metadata = [node.publisher?.name, node.latest_version?.version]
            .filter(Boolean)
            .join(" · ");

          return (
            <li key={node.id}>
              <Link
                href={`/nodes/${encodeURIComponent(node.id)}`}
                className="block h-full rounded-lg border border-gray-700 bg-gray-800 p-4 text-white hover:border-blue-500"
              >
                <h2 className="break-words font-semibold">{node.name || node.id}</h2>
                {node.description && <p className="mt-2 line-clamp-3 text-sm">{node.description}</p>}
                {metadata && <p className="mt-3 text-sm text-gray-400">{metadata}</p>}
              </Link>
            </li>
          );
        })}
      </ul>
      {totalPages > 1 && (
        <Pagination
          currentPage={page}
          totalPages={totalPages}
          onPageChange={setPage}
          previousLabel={t("Previous")}
          nextLabel={t("Next")}
        />
      )}
    </section>
  );
}

export default REGISTRY_SELF_HOSTED ? SelfHostedRegistry : HostedRegistry;
