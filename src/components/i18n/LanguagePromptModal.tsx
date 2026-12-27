"use client";

import React from "react";
import { Languages, Check } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import type { AppLocale } from "@/lib/i18n/types";
import { Modal } from "@/components/ui/Modal";

export function LanguagePromptModal() {
  const { locale, t, languageSelected, savingLanguage, setLanguage } = useLanguage();

  if (languageSelected) return null;

  const choose = async (next: AppLocale) => {
    await setLanguage(next, true);
  };

  return (
    <Modal
      open={!languageSelected}
      onClose={() => choose("en")}
      title={t.app.chooseLanguageTitle}
      description={t.app.chooseLanguageDesc}
      size="sm"
    >
      <div className="space-y-3">
        <button
          type="button"
          disabled={savingLanguage}
          onClick={() => choose("en")}
          className={`w-full flex items-center justify-between p-4 rounded-xl border text-left transition-colors cursor-pointer ${
            locale === "en"
              ? "border-[#2563EB] bg-blue-50/70"
              : "border-slate-200 bg-white hover:bg-slate-50"
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0">
              <Languages className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">English</p>
              <p className="text-xs text-slate-500">{t.app.englishDesc}</p>
            </div>
          </div>
          {locale === "en" && <Check className="h-4.5 w-4.5 text-[#2563EB]" />}
        </button>

        <button
          type="button"
          disabled={savingLanguage}
          onClick={() => choose("mr")}
          className={`w-full flex items-center justify-between p-4 rounded-xl border text-left transition-colors cursor-pointer ${
            locale === "mr"
              ? "border-[#2563EB] bg-blue-50/70"
              : "border-slate-200 bg-white hover:bg-slate-50"
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-blue-100 text-[#2563EB] flex items-center justify-center font-bold text-sm shrink-0">
              म
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">मराठी (Marathi)</p>
              <p className="text-xs text-slate-500">{t.app.marathiDesc}</p>
            </div>
          </div>
          {locale === "mr" && <Check className="h-4.5 w-4.5 text-[#2563EB]" />}
        </button>
      </div>
    </Modal>
  );
}
