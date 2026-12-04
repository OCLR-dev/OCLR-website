/** Official editions covered by the flat historical directory. */
export function historicalPlayerDirectorySeason(slug: string) {
  return /^s(?:[1-9]|10)$/.test(slug);
}
