import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { type ReactNode, useEffect, useState } from "react";
import { FiCode, FiGrid, FiLogOut, FiUpload } from "react-icons/fi";
import ApiReference from "@/components/management/ApiReference";
import PackageCatalog from "@/components/management/PackageCatalog";
import { REGISTRY_SELF_HOSTED } from "@/src/constants";
import { useManagementSession } from "@/src/hooks/useManagementSession";

export default function ManagementPage() {
  const router = useRouter();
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
        <title>节点包管理 · Comfy Registry</title>
        <meta name="robots" content="noindex" />
      </Head>

      <div className="flex flex-col gap-5 border-b border-gray-800 pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">节点包管理</h1>
          {REGISTRY_SELF_HOSTED && status === "authenticated" && (
            <p className="mt-2 text-sm leading-relaxed text-gray-400">搜索私库中的节点包，管理已发布版本和 ZIP 制品。</p>
          )}
        </div>
        {REGISTRY_SELF_HOSTED && status === "authenticated" && (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/publish"
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
            >
              <FiUpload aria-hidden="true" className="h-4 w-4" />
              发布节点
            </Link>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-lg border border-gray-700 px-4 py-2.5 text-sm text-gray-200 hover:bg-gray-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400 disabled:opacity-60"
              disabled={signingOut}
              onClick={() => void signOut()}
            >
              <FiLogOut aria-hidden="true" className="h-4 w-4" />
              {signingOut ? "正在退出…" : "退出登录"}
            </button>
          </div>
        )}
      </div>

      {REGISTRY_SELF_HOSTED && (status === "loading" || status === "anonymous") && (
        <div className="mt-8 rounded-xl border border-gray-800 bg-gray-900 p-6 text-sm text-gray-300" role="status">
          {status === "anonymous" ? "正在进入登录页…" : "正在检查登录状态…"}
        </div>
      )}
      {(!REGISTRY_SELF_HOSTED || status === "disabled" || status === "error") && (
        <div className="mt-8 rounded-xl border border-gray-800 bg-gray-900 p-6">
          <p role="alert" className="text-sm text-gray-300">
            {status === "error" ? "无法确认登录状态，请刷新页面后重试。" : "此 Registry 尚未启用自托管管理。"}
          </p>
          <Link href="/" className="mt-4 inline-block text-sm font-medium text-blue-400 hover:text-blue-300">
            返回节点目录
          </Link>
        </div>
      )}
      {REGISTRY_SELF_HOSTED && status === "authenticated" && (
        <>
          {logoutError && <p className="mt-4 text-sm text-red-300" role="alert">退出失败，请重试。</p>}
          <nav aria-label="管理区域" className="mb-6 mt-5 flex w-fit flex-wrap gap-1 rounded-lg border border-gray-800 bg-gray-900 p-1">
            <SectionButton active={section === "packages"} onClick={() => setSection("packages")}>
              <FiGrid aria-hidden="true" className="h-4 w-4" />
              节点包
            </SectionButton>
            <SectionButton active={section === "api"} onClick={() => setSection("api")}>
              <FiCode aria-hidden="true" className="h-4 w-4" />
              API 参考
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
