export type AppLocale = "en" | "mr";

export const SUPPORTED_LOCALES: Array<{ value: AppLocale; label: string; nativeLabel: string }> = [
  { value: "en", label: "English", nativeLabel: "English" },
  { value: "mr", label: "Marathi", nativeLabel: "मराठी" },
];
