/* The pullers a fact can name in "pull" (vamos.spec.md, 5). Kept apart so content.ts can check names without loading git. */
export const PULLS = ['git.perDay', 'git.fileMix', 'git.count', 'mcp.tools'] as const;
export type PullName = typeof PULLS[number];
