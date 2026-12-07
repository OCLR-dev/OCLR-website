/**
 * Prefix a public tournament page label with its season, matching the menu label
 * a visitor sees. Public slugs are `s11`, `s10`, …; the demo edition prefixes
 * `dev-`.
 */
export function seasonPageTitle(slug: string, page: string) {
  const match = /(?:^|-)(s(\d+))$/i.exec(slug);
  return match ? `S${Number(match[2])} · ${page}` : page;
}
