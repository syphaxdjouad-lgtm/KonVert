// A page keeps a single published_id (the native page id on the store it was
// last pushed to). That id is only meaningful on that store: reusing it on
// another store targets a page that does not exist (Shopify 404) or, on
// WordPress where ids are small integers, overwrites an unrelated page.
export function reusablePublishedId<T>(
  page: { store_id?: string | null; published_id?: T | null },
  storeId: string,
): T | null {
  if (page.published_id == null) return null
  return page.store_id === storeId ? page.published_id : null
}
