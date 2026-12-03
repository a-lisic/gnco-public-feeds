import { isReferenceLabel } from "./scripture-pattern";
export type NoteInline = { text: string; bold?: boolean; italic?: boolean; answer?: boolean };
export type NoteBlock =
  | { type: "paragraph" | "heading"; content: NoteInline[]; level?: 3 | 4 }
  | { type: "quote"; reference?: string; children: NoteBlock[] }
  | { type: "list"; ordered: boolean; items: NoteBlock[][] }
  | { type: "divider" };

const clean = (text: string) => text.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "");
export const inlineText = (content: NoteInline[]) => content.map((run) => run.text).join("").replace(/\s+/g, " ").trim();

function inline(node: Node, marks: Omit<NoteInline, "text"> = {}): NoteInline[] {
  if (node.nodeType === 3) return [{ text: clean(node.textContent || ""), ...marks }];
  if (node.nodeType !== 1) return [];
  const element = node as Element;
  const tag = element.tagName.toUpperCase();
  if (/^(SCRIPT|STYLE|INPUT|BUTTON|TEXTAREA|FORM|SVG|IFRAME|OBJECT)$/.test(tag)) return [];
  if (tag === "BR") return [{ text: "\n" }];
  if (element.classList.contains("fill-in-the-blank")) return [{ text: clean(element.getAttribute("data-template-value") || "________"), ...marks, answer: true }];
  const next = { ...marks, ...(/^(STRONG|B)$/.test(tag) ? { bold: true } : {}), ...(/^(EM|I)$/.test(tag) ? { italic: true } : {}) };
  return Array.from(element.childNodes).flatMap((child) => inline(child, next));
}

export function publicNoteBlocks(container: Element, depth = 0): NoteBlock[] {
  if (depth > 8) throw new Error("Public notes nesting exceeds limit");
  const result: NoteBlock[] = [];
  let pending: NoteInline[] = [];
  const flush = () => { if (inlineText(pending)) result.push({ type: "paragraph", content: pending }); pending = []; };
  for (const node of Array.from(container.childNodes)) {
    if (node.nodeType === 3) { pending.push(...inline(node)); continue; }
    if (node.nodeType !== 1) continue;
    const element = node as Element;
    const tag = element.tagName.toUpperCase();
    if (/^(SCRIPT|STYLE|INPUT|BUTTON|TEXTAREA|FORM|SVG|IFRAME|OBJECT)$/.test(tag)) continue;
    if (tag === "A" && (/\/login(?:[?#/]|$)/.test(element.getAttribute("href") || "") || /log in to take notes/i.test(element.textContent || ""))) continue;
    if (/^(SPAN|STRONG|B|EM|I|U|SUB|SUP|SMALL|A|BR)$/.test(tag)) { pending.push(...inline(node)); continue; }
    flush();
    if (tag === "HR") { result.push({ type: "divider" }); continue; }
    if (tag === "UL" || tag === "OL") {
      result.push({ type: "list", ordered: tag === "OL", items: Array.from(element.children).filter((child) => child.tagName.toUpperCase() === "LI").map((li) => publicNoteBlocks(li, depth + 1)) });
      continue;
    }
    if (tag === "BLOCKQUOTE") {
      let reference: string | undefined;
      const children = publicNoteBlocks(element, depth + 1);
      const previous = result.at(-1);
      if (children.length && ((previous?.type === "paragraph" || previous?.type === "heading") && isReferenceLabel(inlineText(previous.content)))) {
        reference = inlineText(previous.content); result.pop();
      }
      if (children.length) result.push({ type: "quote", ...(reference ? { reference } : {}), children });
      continue;
    }
    if (tag === "DIV" || tag === "SECTION") { result.push(...publicNoteBlocks(element, depth + 1)); continue; }
    if (!/^(P|H[1-6])$/.test(tag)) throw new Error(`Unsupported public notes element: ${tag}`);
    const content = inline(element), text = inlineText(content);
    if (!text) continue;
    if (/^[=–_-]{3,}$/.test(text)) { result.push({ type: "divider" }); continue; }
    const firstBreak = content.findIndex((run) => run.text === "\n");
    if (firstBreak > 0 && isReferenceLabel(inlineText(content.slice(0, firstBreak))) && inlineText(content.slice(firstBreak + 1))) {
      result.push({ type: "quote", reference: inlineText(content.slice(0, firstBreak)), children: [{ type: "paragraph", content: content.slice(firstBreak + 1) }] });
      continue;
    }
    const authoredHeading = /^H[1-6]$/.test(tag) || content.every((run) => !run.text.trim() || run.bold);
    const numberedPoint = /^(?:.{1,65} )?\d{1,2}\.\s+\S/.test(text);
    result.push(authoredHeading || numberedPoint ? { type: "heading", level: /H[4-6]/.test(tag) ? 4 : 3, content } : { type: "paragraph", content });
  }
  flush();
  return result;
}
