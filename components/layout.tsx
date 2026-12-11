import { ThemeModeScript } from "flowbite-react";
import Head from "next/head";
import { useRouter } from "next/router";
import React from "react";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import analytic from "src/analytic/analytic";
import { REGISTRY_SELF_HOSTED } from "@/src/constants";
import { useNextTranslation } from "../src/hooks/i18n";
import { useFirebaseUser } from "../src/hooks/useFirebaseUser";
import Container from "./common/Container";
import Header from "./Header/Header";

export default function Layout({ children }: React.PropsWithChildren) {
  const router = useRouter();
  const { t } = useNextTranslation();
  const isLoginPage = router.pathname === "/auth/login";
  const isSignupPage = router.pathname === "/auth/signup";
  const isReservedPath = /^\/(auth|api|_error|_app|_document)/.test(router.pathname);
  const [user, loading, error] = useFirebaseUser();

  React.useEffect(() => {
    if (user) {
      analytic.identify(user.uid);
      analytic.setProfile({
        $email: user.email,
        $name: user.displayName,
      });
    }
  }, [user]);

  return (
    <>
      <Head>
        <title>{t("ComfyUI Registry")}</title>
        <meta name="description" content={t("Discover and install ComfyUI custom nodes.")} />
        {REGISTRY_SELF_HOSTED ? (
          <link rel="icon" type="image/svg+xml" sizes="any" href={`${router.basePath}/registry-tab-icon.svg`} />
        ) : (
          <link rel="icon" href={`${router.basePath}/favicon.ico`} />
        )}
        <ThemeModeScript />
      </Head>
      <Container>
        <div className={REGISTRY_SELF_HOSTED ? "flex min-h-screen flex-col" : undefined}>
          {!(isLoginPage || isSignupPage || isReservedPath) && (
            <Header isLoggedIn={loading || !!user} title={t("Your Nodes")} />
          )}
          <main className={REGISTRY_SELF_HOSTED ? "flex-1" : undefined}>{children}</main>
          {REGISTRY_SELF_HOSTED && !isReservedPath && (
            <footer className="mx-auto w-full max-w-6xl px-4 pb-4 pt-5 text-left text-xs text-gray-400/80">
              by allenflux
            </footer>
          )}
        </div>
      </Container>
      <ToastContainer />
    </>
  );
}
