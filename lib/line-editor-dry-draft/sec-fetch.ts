/**
 * Block cross-site state-changing requests.
 * Allow same-origin, none, or missing Sec-Fetch-Site (non-browser / older clients).
 */

export function isAllowedSecFetchSite(value: string | null): boolean {
  if (value == null || value === "") return true;
  return value === "same-origin" || value === "none";
}
