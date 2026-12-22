/** Feature eligibility only. The caller still needs a released archive and verified data. */
export function numberedSeason(slug: string) {
  return /^s[1-9][0-9]*$/.test(slug);
}
