import type { JsonApiDocument, MessageDraft } from "./types";

export function assertCompleteMessageArchive(document: JsonApiDocument, drafts: MessageDraft[], channelId: string): void {
  if (!Array.isArray(document.data) || document.data.length !== drafts.length) {
    throw new Error("Not every public message passed normalization; refusing incomplete archive");
  }
  if (drafts.some((record) => !/^\d{1,15}$/.test(record.sourceId))) throw new Error("Invalid public message identifier");
  for (const episode of document.data) {
    const channel = episode.relationships?.channel?.data;
    if (episode.type !== "Episode" || episode.attributes?.published_to_library !== true || !channel || Array.isArray(channel) || channel.id !== channelId) {
      throw new Error("Message archive contained an episode outside the published church channel");
    }
  }
}
