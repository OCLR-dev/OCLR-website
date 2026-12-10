import { useLocale, useMessages, useTranslations } from "next-intl";
import { appTranslator, englishInterface } from "./translate";
export function useAppTranslations() {
  const locale = useLocale();
  const messages = useMessages();
  const translate = useTranslations("ui");
  // The root English provider omits its duplicate catalogue from the RSC payload.
  if (
    locale === "en" &&
    typeof messages.ui === "object" &&
    !Object.keys(messages.ui).length
  )
    return englishInterface;
  return appTranslator(translate, locale);
}
