export const furtherReadingOptions = readings => {
  const seen = new Set();
  return readings.flatMap(item => {
    const english = item.english?.trim();
    const serbian = item.serbian?.trim();
    const field = english ? 'english' : 'serbian';
    const label = english || serbian;
    if (!label) return [];
    const value = `${field}:${label}`;
    if (seen.has(value)) return [];
    seen.add(value);
    return [{ value, label }];
  }).sort((left, right) => left.label.localeCompare(right.label, 'en'));
};

export const filterAuthors = (authors, { search, direction, language }) => {
  const query = search.trim().toLocaleLowerCase();
  const index = language === 'sr' ? 1 : 0;
  return authors.filter(author => author.name.some(name => name.toLocaleLowerCase().includes(query)))
    .sort((left, right) => (left.name[index].localeCompare(right.name[index], language) || left.id.localeCompare(right.id)) *
      (direction === 'desc' ? -1 : 1));
};

export const filterWisdoms = (wisdoms, { search, category, authorId, furtherReading = '', language }) => {
  const query = search.trim().toLocaleLowerCase();
  const index = language === 'sr' ? 1 : 0;
  const separator = furtherReading.indexOf(':');
  const readingField = furtherReading.slice(0, separator);
  const readingValue = furtherReading.slice(separator + 1);
  return wisdoms.filter(wisdom =>
    wisdom.quote.some(quote => quote.toLocaleLowerCase().includes(query)) &&
    (category === 'all' || wisdom.category === category) &&
    (!authorId || wisdom.authorId === authorId) &&
    (!furtherReading || wisdom.furtherReading.some(item => item[readingField]?.trim() === readingValue)))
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
  furtherReading: detail.furtherReading,
});
