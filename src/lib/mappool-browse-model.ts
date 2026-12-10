import type { DifficultyDisplay } from "./difficulty-display";

type MappoolBrowseEntry<Entry> = {
  entry: Entry;
  category: string;
  title: string;
  searchText: string;
  difficulty: DifficultyDisplay;
};

/** The caller supplies the default order: recorded archive order or live slots. */
export function selectMappoolBrowseEntries<Entry>(
  entries: readonly MappoolBrowseEntry<Entry>[],
  {
    category,
    search,
    sort,
  }: { category: string | null; search: string; sort: string },
) {
  const query = search.trim().toLocaleLowerCase();
  const visible = entries.filter(
    (row) =>
      (category === null || row.category === category) &&
      (!query || row.searchText.includes(query)),
  );
  if (sort === "title") visible.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === "stars")
    visible.sort(
      (a, b) =>
        (b.difficulty.values.stars ?? -Infinity) -
        (a.difficulty.values.stars ?? -Infinity),
    );
  return visible;
}
