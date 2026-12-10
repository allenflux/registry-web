import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { FormEvent, useEffect, useState } from "react";
import { FiArrowLeft, FiArrowRight, FiKey, FiShield } from "react-icons/fi";
import { useNextTranslation } from "@/src/hooks/i18n";
import { ManagementError, useManagementSession } from "@/src/hooks/useManagementSession";

export default function ManagementLoginPage() {
  const router = useRouter();
  const { t } = useNextTranslation("management");
  const { status, login } = useManagementSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const next = router.query.next === "publish" ? "/publish" : "/manage";

  useEffect(() => {
    if (router.isReady && status === "authenticated") void router.replace(next);
  }, [next, router, status]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || status !== "anonymous") return;
    const form = event.currentTarget;
    const accessKey = String(new FormData(form).get("accessKey") || "").trim();
    setBusy(true);
    setError("");
    try {
      await login(accessKey);
      form.reset();
    } catch (e) {
      if (e instanceof ManagementError && e.status === 401) {
        setError("login.invalidCredential");
      } else if (e instanceof ManagementError && e.status === 429) {
        setError("login.throttled");
      } else {
        setError("login.failed");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-md px-4 pb-12 pt-9 text-gray-100 sm:pt-16">
      <Head><title>{`${t("login.title")} · Comfy Registry`}</title></Head>
      <Link href="/" className="mb-6 inline-flex items-center gap-2 text-sm text-gray-400 hover:text-gray-100">
        <FiArrowLeft className="rtl:rotate-180" aria-hidden="true" /> {t("common.backToCatalog")}
      </Link>
      <div className="rounded-2xl border border-gray-700/80 bg-gray-900 p-6 sm:p-8">
        <div className="mb-6 inline-flex rounded-xl border border-blue-400/20 bg-blue-500/10 p-3 text-blue-300">
          <FiShield className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-semibold">{t("login.title")}</h1>
        <p className="mt-2 text-sm leading-6 text-gray-400">{t("login.description")}</p>
        {(status === "loading" || status === "authenticated") && (
          <p className="mt-5 text-sm text-gray-300" role="status">{t("dashboard.checkingSession")}</p>
        )}
        {status === "disabled" && (
          <div className="mt-5 rounded-xl border border-gray-700 bg-gray-800/55 p-4 text-sm leading-6 text-gray-300">
            {t("dashboard.disabled")}
            <Link href="/publish" className="ms-1 text-blue-300 hover:underline">{t("login.usePublishToken")}</Link>
          </div>
        )}
        {status === "error" && (
          <p className="mt-5 text-sm text-red-200" role="alert">{t("login.connectionFailed")}</p>
        )}
        {status === "anonymous" && (
          <form className="mt-6 space-y-4" onSubmit={submit}>
            <div className="space-y-1.5">
              <label htmlFor="registry-admin-key" className="block text-sm font-medium">{t("login.credential")}</label>
              <div className="relative">
                <FiKey className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" />
                <input
                  id="registry-admin-key"
                  name="accessKey"
                  type="password"
                  autoComplete="current-password"
                  className="w-full rounded-lg border border-gray-700 bg-gray-800 py-2.5 ps-10 pe-3 text-white placeholder-gray-500 focus:border-blue-500 focus:ring-blue-500"
                  maxLength={128}
                  required
                />
              </div>
            </div>
            {error && <p className="text-sm text-red-200" role="alert">{t(error)}</p>}
            <button
              type="submit"
              disabled={busy}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:cursor-wait disabled:opacity-70"
            >
              {t(busy ? "login.signingIn" : "login.signIn")}
              <FiArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
