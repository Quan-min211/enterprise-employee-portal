/**
 * SQL LIKE Pattern Escaping Utilities — SEC-12
 *
 * Neutralizes SQL wildcard metacharacters (`%`, `_`) and the MySQL/ANSI escape
 * character (`\`) inside user-supplied search terms before passing them to
 * Sequelize `Op.like`, preventing wildcard table-scan abuse and unintended matches.
 */

/**
 * Escape `%`, `_`, and `\` in a raw string for literal matching in SQL `LIKE`.
 *
 * @param {unknown} rawValue
 * @returns {string}
 */
export const escapeLikePattern = (rawValue = '') => {
  if (rawValue === null || rawValue === undefined) return '';
  return String(rawValue).replace(/[\\%_]/g, '\\$&');
};

/**
 * Trim user input and build a safe `%...%` contains pattern for `Op.like`,
 * or return `null` when the input is blank.
 *
 * @param {unknown} rawSearch
 * @returns {string|null}
 */
export const buildSafeLikePattern = (rawSearch) => {
  if (typeof rawSearch !== 'string') return null;
  const trimmed = rawSearch.trim();
  if (!trimmed) return null;
  return `%${escapeLikePattern(trimmed)}%`;
};
