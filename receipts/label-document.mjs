import {reviewedReceiptNames, validateReceiptNameCorrections} from './name-evidence.mjs';

export function reviewReceiptDocument(read, pages, source, options) {
  if (!options?.ai) return read(pages, source, options);
  const originalPages = pages.map(page => page.nameCorrections ? {...page, nameCorrections: undefined} : page);
  const original = read(originalPages, source, options);
  let hasCorrections = false;
  const revisedPages = originalPages.map((page, i) => {
    if (!Array.isArray(page.regions)) return page;
    const proposed = new Map(validateReceiptNameCorrections(page.regions, pages[i].nameCorrections));
    const regions = page.regions.map((region, index) => {
      if (region.length !== 3) return region;
      const name = proposed.get(index);
      if (!name) return region;
      hasCorrections = true;
      return [name, ...region.slice(1)];
    });
    return {...page, regions};
  });
  if (!hasCorrections) return original;
  const revised = read(revisedPages, source, options);
  return {...original, items: reviewedReceiptNames(original.items, revised.items)};
}
