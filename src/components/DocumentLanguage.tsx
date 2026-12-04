"use client";

import { createContext, useContext, useState } from "react";
import type { PdfDownloadLanguage } from "@/lib/pdf/language";

export type DocumentScript = PdfDownloadLanguage;

type DocumentLanguageValue = {
  language: DocumentScript;
  setLanguage: (language: DocumentScript) => void;
  texts: Record<DocumentScript, string>;
};

const DocumentLanguageContext = createContext<DocumentLanguageValue | null>(null);

export function useDocumentLanguage() {
  return useContext(DocumentLanguageContext);
}

function asScript(value?: string | null): DocumentScript {
  return value === "ZH_HANT" || value === "ZH_HANS" || value === "EN" ? value : "EN";
}

export function DocumentLanguageProvider({
  initial,
  texts,
  children,
}: {
  initial?: string | null;
  texts: Record<DocumentScript, string>;
  children: React.ReactNode;
}) {
  const [language, setLanguage] = useState<DocumentScript>(asScript(initial));
  return (
    <DocumentLanguageContext.Provider value={{ language, setLanguage, texts }}>
      {children}
    </DocumentLanguageContext.Provider>
  );
}

export function DocumentLanguageTerms({ className }: { className?: string }) {
  const current = useDocumentLanguage();
  if (!current) return null;
  return <div className={className}>{current.texts[current.language]}</div>;
}
