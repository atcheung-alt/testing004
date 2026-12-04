"use client";

import { useRef, useState } from "react";
import { Download } from "lucide-react";
import { appendPdfLanguage, type PdfDownloadLanguage } from "@/lib/pdf/language";
import { useT } from "@/lib/i18n/client";
import { useDocumentLanguage } from "@/components/DocumentLanguage";

const CHOICES: { lang: PdfDownloadLanguage; label: string }[] = [
  { lang: "EN", label: "English" },
  { lang: "ZH_HANT", label: "繁體" },
  { lang: "ZH_HANS", label: "简体" },
];

/** Download this document as an English, Traditional Chinese, or Simplified Chinese PDF.
 *  The choice is for this file only and is not saved on the record. */
export default function DownloadPdfButton({
  url,
  language,
  saveUrl,
}: {
  url: string;
  language?: string | null;
  saveUrl?: string;
}) {
  const t = useT();
  const shared = useDocumentLanguage();
  const initial = shared?.language || (CHOICES.some((choice) => choice.lang === language) ? (language as PdfDownloadLanguage) : "EN");
  const picked = useRef<PdfDownloadLanguage>(initial);
  const [lang, setLang] = useState<PdfDownloadLanguage>(initial);
  const selected = shared?.language || lang;
  function choose(next: PdfDownloadLanguage) {
    picked.current = next;
    setLang(next);
    shared?.setLanguage(next);
    if (!saveUrl) return;
    void fetch(saveUrl, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ language: next }),
    });
  }

  return (
    <div className="inline-flex items-stretch rounded-md border border-line bg-surface overflow-hidden text-sm shrink-0">
      <select
        className="bg-surface px-2 py-2 text-sm text-ink outline-none cursor-pointer"
        value={selected}
        aria-label={t("PDF language")}
        onChange={(e) => choose(e.target.value as PdfDownloadLanguage)}
      >
        {CHOICES.map((choice) => (
          <option key={choice.lang} value={choice.lang}>
            {choice.label}
          </option>
        ))}
      </select>
      <a
        href={appendPdfLanguage(url, picked.current || selected)}
        onMouseDown={(event) => {
          event.currentTarget.href = appendPdfLanguage(url, picked.current || selected);
        }}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 px-3 py-2 font-medium text-ink hover:bg-brand-50 border-l border-line transition-colors"
      >
        <Download size={14} />
        {t("Download PDF")}
      </a>
    </div>
  );
}
