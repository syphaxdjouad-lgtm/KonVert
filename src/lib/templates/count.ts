/**
 * Number of product-page templates (registry `TEMPLATES` in ./index.ts, also
 * listed in the public /templates gallery).
 * Kept as a literal so light/client modules don't pull the whole template
 * registry into their bundle. Guarded by count.test.ts against both lists.
 */
export const TEMPLATE_COUNT = 43
