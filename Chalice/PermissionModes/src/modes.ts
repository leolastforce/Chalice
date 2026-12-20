/**
 * Small shared types that aren't part of the mode schema itself.
 *
 * Workflow and policy definitions live in `schema.ts`. This module holds
 * persisted session state.
 */

/** Persisted per-session so workflow and policy survive reload / resume / tree navigation. */
export interface PermState {
  /** A workflow name; validated against the loaded config's `workflows` on restore. */
  workflow: string;
  /** A policy name; validated against the loaded config's `policies` on restore. */
  policy: string;
}
