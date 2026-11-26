/** Exact handshake instructions from MCP_SPECIFICATION.md §4 (FR-AGENT-03). */
export const HANDSHAKE_INSTRUCTIONS = `You are connected to Inspiring Agent MCP, the user's local taste library.
Call get_taste_profile first. Then call get_folder for the relevant category to get
inherited taste (root, parent, child) and item summaries. Use get_item for full details
and get_item_image for thumbnails, contact sheets, or key frames (vision models only).
Use search_items to find references by description, tags, or folder. When you use a
reference, call log_usage with what it was used for. Save good outputs with save_item —
they go to the user's Inbox for approval. Do not invent file paths; use only paths
returned by these tools.`;

/** In stateless HTTP there is no persisted clientInfo, so the bridge/header supplies it. */
export function agentNameFromHeader(value: string | undefined): string {
  return value?.trim() || 'unknown-agent';
}
