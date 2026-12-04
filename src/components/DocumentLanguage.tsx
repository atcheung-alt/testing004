"use client";

import { createContext, useContext, useState } from "react";
import Link from "next/link";
import type { PdfDownloadLanguage } from "@/lib/pdf/language";

export type DocumentScript = PdfDownloadLanguage;

type DocumentLanguageValue = {
  language: DocumentScript;
  setLanguage: (language: DocumentScript) => void;
  texts: Record<DocumentScript, string>;
  reminders?: Record<DocumentScript, string>;
};

const DocumentLanguageContext = createContext<DocumentLanguageValue | null>(null);

export function useDocumentLanguage() {
  return useContext(DocumentLanguageContext);
}

function asScript(value?: string | null): DocumentScript {
  return value === "ZH_HANT" || value === "ZH_HANS" || value === "EN" ? value : "EN";
}

export function documentLanguageUrl(href: string, language: DocumentScript) {
  const hash = href.indexOf("#");
  const base = hash >= 0 ? href.slice(0, hash) : href;
  const fragment = hash >= 0 ? href.slice(hash) : "";
  const next = base.includes("?") ? `${base}&lang=${language}` : `${base}?lang=${language}`;
  return next + fragment;
}

export function DocumentLanguageProvider({
  initial,
  texts,
  reminders,
  children,
}: {
  initial?: string | null;
  texts: Record<DocumentScript, string>;
  reminders?: Record<DocumentScript, string>;
  children: React.ReactNode;
}) {
  const [language, setLanguage] = useState<DocumentScript>(asScript(initial));
  return (
    <DocumentLanguageContext.Provider value={{ language, setLanguage, texts, reminders }}>
      {children}
    </DocumentLanguageContext.Provider>
  );
}

export function DocumentLanguageTerms({ className }: { className?: string }) {
  const current = useDocumentLanguage();
  if (!current) return null;
  return <div className={className}>{current.texts[current.language]}</div>;
}

export function DocumentLanguageReminder({ className }: { className?: string }) {
  const current = useDocumentLanguage();
  if (!current?.reminders) return null;
  return <div className={className}>{current.reminders[current.language]}</div>;
}

export function DocumentLanguageLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  const current = useDocumentLanguage();
  const url = current ? documentLanguageUrl(href, current.language) : href;
  return (
    <Link href={url} target="_blank" className={className}>
      {children}
    </Link>
  );
}
