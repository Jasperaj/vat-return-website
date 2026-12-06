import { toast } from "sonner";
import type { Language } from "@/lib/translations";

export const OPEN_AI_SETTINGS_EVENT = "open-ai-settings";

// Shown when the site's shared Gemini key is out of quota or unavailable.
export function notifySharedKeyExhausted(lang: Language) {
  const en = lang === "en";
  toast.error(
    en
      ? "The free shared AI quota is used up for now."
      : "निःशुल्क साझा AI कोटा अहिलेका लागि सकियो।",
    {
      id: "shared-key-exhausted",
      duration: 15000,
      description: en
        ? "Add your own free Gemini API key in Settings to continue."
        : "जारी राख्न सेटिङमा आफ्नै निःशुल्क Gemini API कुञ्जी थप्नुहोस्।",
      action: {
        label: en ? "Add your key" : "कुञ्जी थप्नुहोस्",
        onClick: () => window.dispatchEvent(new Event(OPEN_AI_SETTINGS_EVENT)),
      },
    }
  );
}
