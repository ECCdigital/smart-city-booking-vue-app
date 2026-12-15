import { MEDIA_SCOPE } from "@/services/api/ApiMediaService";

/**
 * The two visibilities of a medium in the words of the library `scope`:
 * „intern“ reaches the members of the tenant, in the instance's library
 * everyone signed in. `label`, `summary` and `hint` are i18n keys.
 */
export function mediaVisibilities(scope) {
  const audience = scope === MEDIA_SCOPE.INSTANCE ? "instance" : "tenant";
  return [
    {
      value: "public",
      icon: "mdi-earth",
      label: "media.visibility.public.label",
      summary: "media.visibility.public.summary",
      hint: "media.visibility.public.hint",
    },
    {
      value: "intern",
      icon: "mdi-lock-outline",
      label: "media.visibility.intern.label",
      summary: `media.visibility.intern.${audience}.summary`,
      hint: `media.visibility.intern.${audience}.hint`,
    },
  ];
}
