import { publicNoteBlocks, inlineText, type NoteBlock } from "./note-blocks";
import { createRequire } from "node:module";
import type { MessageDraft } from "./types";
const { JSDOM } = createRequire(import.meta.url)("jsdom") as { JSDOM: new (html: string) => { window: { document: Document; close(): void } } };
import { books } from "./scripture-pattern";

export function parsePublicNotes(html: string): { outline: string[]; scriptures: string[]; notes: NoteBlock[] } {
  const dom = new JSDOM(html); // No script execution, resource loading or visitor session.
  try {
    const document = dom.window.document;
    let notes = document.querySelector(".notes-header")?.nextElementSibling;
    while (notes && notes.tagName !== "DIV") notes = notes.nextElementSibling;
    if (!notes) throw new Error("Unrecognized public notes document; refusing to clear notes");
    const structured = publicNoteBlocks(notes);
    const structuredDate = structured.findIndex((block) => (block.type === "paragraph" || block.type === "heading") && /^(January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}$/.test(inlineText(block.content)));
    const blocks = structuredDate >= 0 && structuredDate < 4 ? structured.slice(structuredDate + 1) : structured;
    notes.querySelectorAll("style,script,blockquote,a,button,input,textarea,form,svg").forEach((el) => el.remove());
    notes.querySelectorAll("br").forEach((el) => el.replaceWith("\n"));
    notes.querySelectorAll(".fill-in-the-blank").forEach((el) => el.replaceWith(el.getAttribute("data-template-value") || "________"));
    const paragraphs = Array.from(notes.children).flatMap((el) => /^(UL|OL)$/.test(el.tagName) ? Array.from(el.children) : /^(P|H[1-4])$/.test(el.tagName) ? [el] : [])
      .flatMap((el) => (el.textContent || "").split(/\n+/)).map((line) => line.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "").replace(/\s+/g, " ").trim()).filter((line) => Boolean(line) && !/^[=–_-]{3,}$/.test(line));
    const header = paragraphs.findIndex((line) => /^(January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}$/.test(line));
    const outline = header >= 0 && header < 4 ? paragraphs.slice(header + 1) : paragraphs;
    const reference = new RegExp(`\\b(?:[1-3] ?|I{1,3} )?(?:${books}) \\d+:\\d+[a-z]?(?:[–-]\\d+(?::\\d+)?[a-z]?)?(?:, ?\\d+)?`, "g");
    const scriptures = [...new Set(outline.flatMap((line) => line.match(reference) || []).map((line) => line.replace(/^(III|II|I) (?=[A-Z])/, (_, p: string) => `${p.length} `).replace(/^([1-3])(?=[A-Z])/, "$1 ")))];
    return { outline, scriptures, notes: blocks };
  } finally { dom.window.close(); }
}

export async function addPublicNotes(draft: MessageDraft): Promise<MessageDraft> {
  if (!/^\d+$/.test(draft.sourceId)) throw new Error("Invalid public episode ID");
  const notesSource = `https://goodnewsco.churchcenter.com/episodes/${draft.sourceId}/notes`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(notesSource, { signal: AbortSignal.timeout(15_000), redirect: "error" });
      if (response.status === 404) return { ...draft, outline: [], scriptures: [], notes: [], notesSource };
      if (!response.ok) throw new Error(`Public notes returned ${response.status}`);
      const html = await response.text();
      if (html.length > 2_000_000) throw new Error("Public notes document exceeds size limit");
      return { ...draft, ...parsePublicNotes(html), notesSource };
    } catch (error) { if (attempt === 1) throw new Error(`Public notes refresh failed for ${draft.sourceId}: ${error instanceof Error ? error.message : "request failed"}`); }
  }
  throw new Error("Public notes request failed");
}
