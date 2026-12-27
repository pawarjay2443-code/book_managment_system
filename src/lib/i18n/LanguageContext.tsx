"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { createClient } from "@/lib/supabase/client";
import type { AppLocale } from "./types";
import { en, type TranslationDictionary } from "./en";
import { mr } from "./mr";

const DICTIONARIES: Record<AppLocale, TranslationDictionary> = { en, mr };

interface LanguageContextValue {
  locale: AppLocale;
  t: TranslationDictionary;
  languageSelected: boolean;
  savingLanguage: boolean;
  setLanguage: (nextLocale: AppLocale, persist?: boolean) => Promise<boolean>;
}

const LanguageContext = createContext<LanguageContextValue>({
  locale: "en",
  t: en,
  languageSelected: true,
  savingLanguage: false,
  setLanguage: async () => false,
});

export function LanguageProvider({
  initialLocale = "en",
  initialSelected = true,
  userId,
  children,
}: {
  initialLocale?: AppLocale;
  initialSelected?: boolean;
  userId: string;
  children: React.ReactNode;
}) {
  const [locale, setLocaleState] = useState<AppLocale>(initialLocale === "mr" ? "mr" : "en");
  const [languageSelected, setLanguageSelected] = useState<boolean>(initialSelected);
  const [savingLanguage, setSavingLanguage] = useState(false);

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const setLanguage = useCallback(
    async (nextLocale: AppLocale, persist = true): Promise<boolean> => {
      const normalized: AppLocale = nextLocale === "mr" ? "mr" : "en";
      const prevLocale = locale;
      setLocaleState(normalized);
      if (!persist) return true;

      setSavingLanguage(true);
      try {
        const supabase = createClient();
        const { error } = await supabase
          .from("profiles")
          .update({ preferred_language: normalized, language_selected: true })
          .eq("id", userId);

        if (error) {
          throw error;
        }
        setLanguageSelected(true);
        toast.success(DICTIONARIES[normalized].app.languageSaved);
        return true;
      } catch (err) {
        setLocaleState(prevLocale);
        const msg =
          err && typeof err === "object" && "message" in err && typeof err.message === "string"
            ? err.message
            : DICTIONARIES[prevLocale].app.languageSaveFailed;
        toast.error(msg);
        return false;
      } finally {
        setSavingLanguage(false);
      }
    },
    [locale, userId]
  );

  const value = useMemo<LanguageContextValue>(
    () => ({
      locale,
      t: DICTIONARIES[locale],
      languageSelected,
      savingLanguage,
      setLanguage,
    }),
    [locale, languageSelected, savingLanguage, setLanguage]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
