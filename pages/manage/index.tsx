import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { type ReactNode, useEffect, useState } from "react";
import { FiCode, FiGrid, FiLogOut, FiUpload } from "react-icons/fi";
import ApiReference from "@/components/management/ApiReference";
import PackageCatalog from "@/components/management/PackageCatalog";
import { REGISTRY_SELF_HOSTED } from "@/src/constants";
import { useNextTranslation } from "@/src/hooks/i18n";
import { useManagementSession } from "@/src/hooks/useManagementSession";

export default function ManagementPage() {
  const router = useRouter();
  const { t } = useNextTranslation("management");
  const { status, logout } = useManagementSession();
  const [section, setSection] = useState<"packages" | "api">("packages");
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);

  useEffect(() => {
    if (REGISTRY_SELF_HOSTED && status === "anonymous" && !signingOut) void router.replace("/manage/login");
  }, [router, signingOut, status]);

  async function signOut() {
    setSigningOut(true);
    setLogoutError(false);
    try {
      await logout();
      await router.replace("/");
    } catch {
      setLogoutError(true);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <section className="mx-auto w-full max-w-6xl px-4 pb-20 pt-5 text-gray-100 sm:px-6 sm:pt-10">
      <Head>
        <title>{`${t("dashboard.title")} · Comfy Registry`}</title>
        <meta name="robots" content="noindex" />
      </Head>

      <header className="flex flex-col gap-5 border-b border-gray-800 pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t("dashboard.title")}</h1>
          {REGISTRY_SELF_HOSTED && status === "authenticated" && (
            <p className="mt-2 text-sm leading-relaxed text-gray-400">{t("dashboard.description")}</p>
          )}
        </div>
        {REGISTRY_SELF_HOSTED && status === "authenticated" && (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/publish"
              className="registry-control registry-primary-action inline-flex min-h-10 items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white"
            >
              <FiUpload aria-hidden="true" className="h-4 w-4" />
              {t("common.publish")}
            </Link>
            <button
              type="button"
              className="registry-control registry-secondary-action inline-flex min-h-10 items-center gap-2 rounded-lg px-4 py-2 text-sm text-gray-200 disabled:opacity-60"
              disabled={signingOut}
              onClick={() => void signOut()}
            >
              <FiLogOut aria-hidden="true" className="h-4 w-4" />
              {t(signingOut ? "dashboard.signingOut" : "dashboard.signOut")}
            </button>
          </div>
        )}
      </header>

      {REGISTRY_SELF_HOSTED && (status === "loading" || status === "anonymous") && (
        <div className="mt-8 rounded-xl border border-gray-800 bg-gray-900 p-6 text-sm text-gray-300" role="status">
          {t(status === "anonymous" ? "dashboard.openingSignIn" : "dashboard.checkingSession")}
        </div>
      )}
      {(!REGISTRY_SELF_HOSTED || status === "disabled" || status === "error") && (
        <div className="mt-8 rounded-xl border border-gray-800 bg-gray-900 p-6">
          <p role="alert" className="text-sm text-gray-300">
            {t(status === "error" ? "dashboard.sessionFailed" : "dashboard.disabled")}
          </p>
          <Link href="/" className="mt-4 inline-block text-sm font-medium text-blue-400 hover:text-blue-300">
            {t("common.backToCatalog")}
          </Link>
        </div>
      )}
      {REGISTRY_SELF_HOSTED && status === "authenticated" && (
        <>
          {logoutError && <p className="mt-4 text-sm text-red-300" role="alert">{t("dashboard.signOutFailed")}</p>}
          <nav aria-label={t("dashboard.sections")} className="mb-6 mt-5 flex w-fit flex-wrap gap-1 rounded-lg border border-gray-800 bg-gray-900 p-1">
            <SectionButton active={section === "packages"} onClick={() => setSection("packages")}>
              <FiGrid aria-hidden="true" className="h-4 w-4" />
              {t("dashboard.packages")}
            </SectionButton>
            <SectionButton active={section === "api"} onClick={() => setSection("api")}>
              <FiCode aria-hidden="true" className="h-4 w-4" />
              {t("api.title")}
            </SectionButton>
          </nav>
          {section === "packages" ? <PackageCatalog /> : <ApiReference />}
        </>
      )}
    </section>
  );
}

function SectionButton({ active, children, onClick }: {
  active: boolean;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-blue-400 ${active ? "bg-gray-800 text-white" : "text-gray-400 hover:text-white"}`}
    >
      {children}
    </button>
  );
}
