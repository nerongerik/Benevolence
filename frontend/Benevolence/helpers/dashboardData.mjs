export const fetchAllPages = async (list, signal) => {
  const first = await list({ page: 1, pageSize: 100, signal });
  const count = Math.ceil(first.totalCount / 100);
  if (count <= 1) return first.items;
  const remaining = await Promise.all(Array.from({ length: count - 1 }, (_, index) =>
    list({ page: index + 2, pageSize: 100, signal })));
  return [first, ...remaining].flatMap(page => page.items);
};

export const pageItems = (items, page, pageSize = 12) => ({
  items: items.slice((page - 1) * pageSize, page * pageSize),
  totalCount: items.length,
  pageSize,
});

export const filterAuthors = (authors, { search, direction, language }) => {
  const query = search.trim().toLocaleLowerCase();
  const index = language === 'sr' ? 1 : 0;
  return authors.filter(author => author.name.some(name => name.toLocaleLowerCase().includes(query)))
    .sort((left, right) => (left.name[index].localeCompare(right.name[index], language) || left.id.localeCompare(right.id)) *
      (direction === 'desc' ? -1 : 1));
};

export const filterWisdoms = (wisdoms, { search, category, authorId, language }) => {
  const query = search.trim().toLocaleLowerCase();
  const index = language === 'sr' ? 1 : 0;
  return wisdoms.filter(wisdom =>
    wisdom.quote.some(quote => quote.toLocaleLowerCase().includes(query)) &&
    (category === 'all' || wisdom.category === category) &&
    (!authorId || wisdom.authorId === authorId))
    .sort((left, right) => left.quote[index].localeCompare(right.quote[index], language) || left.id.localeCompare(right.id));
};

export const summarizeWisdom = (detail, previous) => ({
  id: detail.id,
  authorId: detail.authorId,
  authorName: detail.authorName,
  quote: detail.quote,
  category: detail.category,
  contributorName: detail.contributorName,
  isCurrent: detail.isCurrent,
  currentCategories: previous?.currentCategories ?? (detail.isCurrent ? ['religious', 'universal', 'everyday'] : []),
});
