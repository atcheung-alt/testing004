"use client";

import { useEffect, useRef, useState } from "react";
import { Link2, Check } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { documentLanguageUrl, useDocumentLanguage } from "@/components/DocumentLanguage";

export default function CopySigningLinkButton({
  url,
  label,
  copiedLabel,
  title,
  className,
}: {
  url: string;
  label?: string;
  copiedLabel?: string;
  title?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const t = useT();
  const shared = useDocumentLanguage();
  const href = shared ? documentLanguageUrl(url, shared.language) : url;
  const resolvedLabel = label ?? t("Copy signing link");
  const resolvedCopiedLabel = copiedLabel ?? t("Copied");
  const resolvedTitle = title ?? t("Copy the public signing link");

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(href);
      setCopied(true);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable (e.g. insecure context) — fall back silently.
      window.prompt(t("Copy the link:"), url);
    }
  }

  return (
    <button type="button" onClick={copy} className={className ? `btn-secondary ${className}` : "btn-secondary"} title={resolvedTitle}>
      {copied ? <Check size={15} /> : <Link2 size={15} />}
      {copied ? resolvedCopiedLabel : resolvedLabel}
    </button>
  );
}
