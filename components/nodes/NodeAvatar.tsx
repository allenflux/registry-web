import Image from "next/image";
import { useState } from "react";

const BACKGROUNDS = [
  "#344A88",
  "#38407B",
  "#543C83",
  "#773C69",
  "#773C44",
  "#724C3B",
  "#355871",
  "#3F4C72",
];

function latinWords(value: string): string[] {
  return (
    value
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .replace(/\bcomfy(?:ui)?\b/gi, " ")
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .match(/[a-z]+/gi) ?? []
  ).filter((word) => !/^(custom|nodes?|offline|pack)$/i.test(word));
}

function getInitials(name: string, packageId: string): string {
  const fromName = latinWords(name);
  const words = fromName.length ? fromName : latinWords(packageId);
  const [first, second] = words;
  return (second ? first[0] + second[0] : first?.slice(0, 2) || "PK").toUpperCase();
}

function getBackground(packageId: string): string {
  let hash = 0;
  for (const character of packageId) {
    hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
  }
  return BACKGROUNDS[hash % BACKGROUNDS.length];
}

function getIconSource(icon?: string): string | undefined {
  const source = icon?.trim();
  if (!source) return;
  if (source.startsWith("/") && !source.startsWith("//")) return source;
  try {
    const url = new URL(source);
    if (url.protocol === "https:" || url.protocol === "http:") return source;
  } catch {
    return;
  }
}

type NodeAvatarProps = {
  packageId: string;
  name: string;
  icon?: string;
  className: string;
};

export default function NodeAvatar({ packageId, name, icon, className }: NodeAvatarProps) {
  const source = getIconSource(icon);
  const [failedSource, setFailedSource] = useState<string>();
  const showIcon = source && failedSource !== source;

  return (
    <span
      aria-hidden="true"
      className={`relative grid aspect-square shrink-0 place-items-center overflow-hidden font-semibold text-white ${className}`}
      style={{ backgroundColor: getBackground(packageId.toLowerCase()) }}
    >
      {showIcon ? (
        <Image
          src={source}
          alt=""
          width={240}
          height={240}
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setFailedSource(source)}
        />
      ) : (
        <span dir="ltr">{getInitials(name, packageId)}</span>
      )}
    </span>
  );
}
