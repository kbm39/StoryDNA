/**
 * Local/dev Developmental Editor dry-draft UI fence.
 * Production Node and Vercel production fail closed.
 * Does not enable Coming Soon catalog selection or Execute Expert.
 */

export function isDevelopmentalEditorDryDraftUiAllowed(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (env.VERCEL_ENV === "production") return false;
  if (env.STORYDNA_ENV === "production") return false;
  if (env.NODE_ENV === "production") return false;
  return true;
}
