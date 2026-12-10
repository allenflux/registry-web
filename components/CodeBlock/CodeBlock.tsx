import { useState } from "react";
import { IoIosInformationCircle } from "react-icons/io";
import { useNextTranslation } from "@/src/hooks/i18n";

const CopyableCodeBlock = ({ code }: { code: string }) => {
  const { t } = useNextTranslation();
  const [isCopied, setIsCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000); // Reset copied state after 2 seconds
    } catch (err) {
      console.error("Failed to copy!", err);
    }
  };

  return (
    <div className="grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-2 rounded-lg bg-gray-800 p-3 text-white sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-3 sm:p-4">
      <a
        className="mt-0.5 shrink-0"
        target="_blank"
        href="https://docs.comfy.org/comfy-cli/getting-started#install-cli"
        rel="noopener noreferrer"
      >
        <IoIosInformationCircle
          className="h-5 w-5"
          title={t("Install Comfy CLI with: npm install -g comfy-cli")}
        />
      </a>
      <pre dir="ltr" className="min-w-0 self-center whitespace-pre-wrap text-xs leading-relaxed [overflow-wrap:anywhere]">
        <code>{code}</code>
      </pre>
      <button
        type="button"
        onClick={handleCopy}
        className={`col-start-2 grid place-items-center justify-self-end whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors sm:col-start-3 sm:row-start-1 ${
          isCopied ? "bg-green-700" : "bg-blue-600 hover:bg-blue-700"
        }`}
      >
        <span className={`col-start-1 row-start-1 ${isCopied ? "invisible" : ""}`}>{t("Copy")}</span>
        <span className={`col-start-1 row-start-1 ${isCopied ? "" : "invisible"}`}>{t("Copied!")}</span>
      </button>
    </div>
  );
};

export default CopyableCodeBlock;
