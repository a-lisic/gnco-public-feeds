import { describe, expect, it } from "vitest";
import { isReferenceLabel } from "../src/scripture-pattern";
import { parsePublicNotes } from "../src/message-notes";
const page = (body: string) => `<h2 class="notes-header">Notes</h2><div>${body}</div>`;
const text = (value: unknown) => JSON.stringify(value);
describe("faithful public notes structure", () => {
  it("keeps Scripture text beside its reference, and public answers/strong/emphasis", () => {
    const result = parsePublicNotes(page('<p>Title</p><p>Alex</p><p>December 2, 2026</p><p><strong>John 3:16 NKJV</strong></p><blockquote><p>(NKJV) For God <em>so loved</em> the world.</p></blockquote><p><strong>1. Receive <span class="fill-in-the-blank" data-template-value="grace" data-current-value="PRIVATE ANSWER"><input value="PRIVATE ANSWER"></span></strong></p>'));
    expect(result.notes[0]).toMatchObject({type:'quote',reference:'John 3:16 NKJV',children:[{type:'paragraph'}]});
    expect(text(result.notes)).toContain('For God');expect(text(result.notes)).toContain('"italic":true');
    expect(result.notes[1]).toMatchObject({type:'heading',content:[{text:'1. Receive ',bold:true},{text:'grace',bold:true,answer:true}]});
    expect(text(result.notes)).not.toContain('PRIVATE ANSWER');expect(text(result.notes)).not.toContain('Title');
  });
  it("retains nested lists, explicit line breaks and old-format Scripture paragraphs", () => {
    const result=parsePublicNotes(page('<p>Judges 2:10<br>The next generation.</p><ol><li>One <strong>truth</strong><ul><li>Support</li></ul></li><li><p>Another paragraph<br>Second line</p></li></ol>'));
    expect(result.notes[0]).toMatchObject({type:'quote',reference:'Judges 2:10'});
    expect(result.notes[1]).toMatchObject({type:'list',ordered:true,items:[[{type:'paragraph'},{type:'list',ordered:false}],[{type:'paragraph'}]]});
    expect(text(result.notes)).toContain('Second line');
  });
  it("excludes login/personal controls and executable markup, including SVG namespaces", () => {
    const result=parsePublicNotes(page('<a href="/login">Log in to take notes</a><p>Keep <a href="javascript:bad()">useful text</a><svg><script>BAD SCRIPT</script><text>BAD SVG</text></svg><iframe>BAD FRAME</iframe></p><form>PRIVATE</form><style>BAD CSS</style><script>BAD JS</script>'));
    expect(text(result.notes)).toContain('useful text');
    for(const unsafe of ['BAD','PRIVATE','javascript','Log in'])expect(text(result.notes)).not.toContain(unsafe);
  });
  it("keeps non-Scripture teaching before quotations and rejects excessive nesting", () => {
    const result=parsePublicNotes(page('<p>Point 1</p><blockquote><p>Some quotation.</p></blockquote>'));
    expect(result.notes[0]).toMatchObject({type:'paragraph'});expect(result.notes[1]).toMatchObject({type:'quote'});
    expect(()=>parsePublicNotes(page('<div>'.repeat(12)+'<p>too deep</p>'+'</div>'.repeat(12)))).toThrow('nesting');
  });
});

it("preserves mixed inline/block quotation text and list ordering without duplication",()=>{
 const result=parsePublicNotes(page('<p>John 3:16</p><blockquote>Before <em>emphasized</em><br>after<p>Another paragraph.</p></blockquote><ul><li>One<strong> truth</strong><ul><li>Support</li></ul>Final</li></ul>'));
 expect(result.notes[0]).toMatchObject({type:'quote',reference:'John 3:16',children:[{type:'paragraph'},{type:'paragraph'}]});
 expect(text(result.notes).match(/One/g)).toHaveLength(1);
 expect(text(result.notes).match(/Final/g)).toHaveLength(1);
});

it("does not remove a passage reference when the following source quotation is empty",()=>{
 const result=parsePublicNotes(page('<p>John 3:16</p><blockquote></blockquote><p>Keep teaching.</p>'));
 expect(result.notes).toEqual([{type:'paragraph',content:[{text:'John 3:16'}]},{type:'paragraph',content:[{text:'Keep teaching.'}]}]);
});

it("only attaches actual Scripture labels, never teaching after a reference",()=>{
 for(const label of ['John 3:16','John 3:16-4:3 (NKJV)','Romans 3:23, 25–26 NIV','II Corinthians 5:17'])expect(isReferenceLabel(label)).toBe(true);
 for(const teaching of ['John 3:16 gives us hope','John 3:16 says','Point 1'])expect(isReferenceLabel(teaching)).toBe(false);
 const notes=parsePublicNotes(page('<p>John 3:16 gives us hope</p><blockquote><p>A quotation.</p></blockquote>')).notes;expect(notes[0]).toMatchObject({type:'paragraph'});expect(notes[1]).toMatchObject({type:'quote'});
});
