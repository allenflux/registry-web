import { Badge, Button, Navbar } from "flowbite-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/router";
import React from "react";
import { FaDiscord, FaGithub } from "react-icons/fa";
import { FiBookOpen, FiGrid, FiLogIn, FiUpload } from "react-icons/fi";
import logoBluePng from "@/src/assets/images/logo_blue.png";
import { NODE_UPLOAD_GUIDE_URL, REGISTRY_SELF_HOSTED } from "@/src/constants";
import { useNextTranslation } from "@/src/hooks/i18n";
import { useManagementSession } from "@/src/hooks/useManagementSession";
import { useFromUrlParam } from "../common/HOC/useFromUrl";
import LanguageSwitcher from "../common/LanguageSwitcher";
import ProfileDropdown from "./ProfileDropdown";

interface HeaderProps {
  isLoggedIn?: boolean;
  title?: string;
}

const GithubIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <FaGithub {...props} className="text-xl" />
);

const DiscordIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
  <FaDiscord {...props} className="text-xl" />
);

const Header: React.FC<HeaderProps> = ({ isLoggedIn, title }) => {
  const router = useRouter();
  const { t } = useNextTranslation();
  const { t: manageText } = useNextTranslation("management");
  const { status } = useManagementSession();
  const fromUrlParam = useFromUrlParam();
  const handleLogIn = () => router.push(`/auth/login?${fromUrlParam}`);
  const handleSignUp = () => router.push(`/auth/signup?${fromUrlParam}`);
  if (REGISTRY_SELF_HOSTED) {
    const documentationLinks = [
      {
        href: "https://fluxa0223.atlassian.net/wiki/external/MzViMmI0M2QwMGM5NGU4OWJlOTk1MjM1ZWM2NTdlYWM",
        label: t("Documentation"),
        Icon: FiBookOpen,
      },
      {
        href: NODE_UPLOAD_GUIDE_URL,
        label: manageText("header.uploadGuide"),
        Icon: FiUpload,
      },
    ];
    const signedIn = status === "authenticated";
    const ManagementIcon = signedIn ? FiGrid : FiLogIn;
    const managementLabel = manageText(signedIn ? "dashboard.nav" : "login.signIn");

    return (
      <header className="mx-auto w-full max-w-6xl px-4">
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 border-b border-gray-800 py-4 sm:py-5">
          <Link href="/" className="inline-flex min-w-0 items-center gap-2.5 rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400">
            <Image
              alt=""
              src={logoBluePng}
              width={36}
              height={36}
              className="h-8 w-8 shrink-0 rounded-lg sm:h-9 sm:w-9"
            />
            <span className="truncate text-base font-semibold text-white sm:text-lg">
              {t("Comfy Registry")}
            </span>
          </Link>
          <nav aria-label={t("Comfy Registry")} className="ms-auto flex max-w-full flex-wrap items-center justify-end gap-2">
            {documentationLinks.map(({ href, label, Icon }) => (
              <a
                key={href}
                href={href}
                aria-label={label}
                title={label}
                className="registry-control inline-flex h-9 items-center gap-2 rounded-md px-2.5 text-sm font-medium text-gray-300 hover:bg-gray-800 hover:text-white"
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{label}</span>
              </a>
            ))}
            <Link
              href={signedIn ? "/manage" : "/manage/login"}
              className="registry-control inline-flex h-9 items-center gap-2 rounded-md border border-blue-400/25 bg-blue-500/10 px-3 text-sm font-medium text-blue-100 hover:border-blue-300/40 hover:bg-blue-500/20"
            >
              <ManagementIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {managementLabel}
            </Link>
            <LanguageSwitcher variant="toolbar" />
          </nav>
        </div>
      </header>
    );
  }

  const documentationUrl = router.locale?.startsWith("zh")
    ? "https://docs.comfy.org/zh-CN"
    : "https://docs.comfy.org/registry/overview";

  return (
    <Navbar
      fluid
      className="mx-auto p-8"
      style={{
        backgroundColor: "rgb(17 24 39)",
        paddingLeft: 0,
        paddingRight: 0,
      }}
    >
      <Link href="/" className="flex gap-1 items-center h-10">
        <Image
          alt="Comfy Logo"
          src={logoBluePng}
          width={36}
          height={36}
          className="w-6 h-6 mr-3 sm:w-9 sm:h-9 rounded-lg"
        />
        <span className="self-center text-xl font-semibold text-white whitespace-nowrap">
          {t("Comfy Registry")}
        </span>
      </Link>
      <div className="flex items-center gap-2 bg-gray-900 md:order-2 h-10">
        {isLoggedIn ? (
          <div className="h-10 flex items-center">
            <ProfileDropdown />
          </div>
        ) : (
          <>
            <Button onClick={handleLogIn} color="dark" size="xs" className="h-10">
              <span className="text-white text-xs md:text-base">{t("Login")}</span>
            </Button>

            <Button onClick={handleSignUp} color="blue" size="xs" className="h-10">
              <span className="text-xs md:text-base">{t("Signup")}</span>
            </Button>
          </>
        )}
        <Button href={documentationUrl} color="blue" size="xs" className="h-10">
          <span className="text-white text-xs md:text-base">{t("Documentation")}</span>
        </Button>

        <div className="h-10 flex items-center">
          <Badge
            icon={DiscordIcon}
            color="gray"
            href="/discord"
            size="xs"
            aria-label={t("Join our Discord community")}
          />
        </div>

        {/* place in the most-right to reduce ... when switching language  */}
        <div className="h-10 flex items-center">
          <LanguageSwitcher />
        </div>
      </div>
    </Navbar>
  );
};

export default Header;
