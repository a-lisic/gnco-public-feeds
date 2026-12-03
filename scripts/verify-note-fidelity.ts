// Read-only source audit: compare public source text with structured reading output.
import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import { parsePublicNotes } from "../src/message-notes";
import type { NoteBlock } from "../src/note-blocks";
const { JSDOM } = createRequire(import.meta.url)("jsdom") as { JSDOM: new (html:string)=>{window:{document:Document;close():void}} };
const normalize=(s:string)=>s.replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g,'').split('\n').filter(line=>!/^\s*[=–_-]{3,}\s*$/.test(line)).join(' ').replace(/\s+/g,' ').trim();
function structuredText(blocks:NoteBlock[]):string{return blocks.map(b=>b.type==='divider'?'':b.type==='list'?b.items.map(structuredText).join('\n'):b.type==='quote'?[b.reference||'',structuredText(b.children)].join('\n'):b.content.map(r=>r.text).join('')).join('\n');}
function sourceText(html:string):string{
 const dom=new JSDOM(html);try{const doc=dom.window.document;let root=doc.querySelector('.notes-header')?.nextElementSibling;while(root&&root.tagName!=='DIV')root=root.nextElementSibling;if(!root)throw Error('Missing source notes');
 root.querySelectorAll('.fill-in-the-blank').forEach(el=>el.replaceWith(el.getAttribute('data-template-value')||'________'));
 root.querySelectorAll('script,style,input,button,textarea,form,svg,iframe,object').forEach(el=>el.remove());
 root.querySelectorAll('a').forEach(el=>{if(/\/login(?:[?#/]|$)/.test(el.getAttribute('href')||'')||/log in to take notes/i.test(el.textContent||''))el.remove();});
 const children=Array.from(root.children);const date=children.findIndex(el=>/^(January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4}$/.test((el.textContent||'').trim()));if(date>=0&&date<4)children.slice(0,date+1).forEach(el=>el.remove());
 function walk(node:Node):string{if(node.nodeType===3)return node.textContent||'';if(node.nodeType!==1)return'';const el=node as Element;if(el.tagName==='BR')return'\n';const text=Array.from(el.childNodes).map(walk).join('');return /^(P|H[1-6]|LI|DIV|SECTION|BLOCKQUOTE|UL|OL|HR)$/.test(el.tagName)?'\n'+text+'\n':text;}
 return normalize(walk(root));
 }finally{dom.window.close();}}
const feed=JSON.parse(await readFile(new URL('../dist-pages/v1/messages.json',import.meta.url),'utf8'));
const results:{id:string;equal:boolean;sourceChars:number;structuredChars:number;difference?:string}[]=[];let next=0;
await Promise.all(Array.from({length:4},async()=>{while(next<feed.records.length){const record=feed.records[next++];const response=await fetch(`https://goodnewsco.churchcenter.com/episodes/${record.sourceId}/notes`,{signal:AbortSignal.timeout(25000)});if(!response.ok)throw Error(`${record.sourceId}: ${response.status}`);const html=await response.text();const expected=sourceText(html),actual=normalize(structuredText(parsePublicNotes(html).notes));let difference; if(expected!==actual){let pos=0;while(pos<Math.min(expected.length,actual.length)&&expected[pos]===actual[pos])pos++;difference=JSON.stringify({at:pos,source:expected.slice(Math.max(0,pos-60),pos+180),structured:actual.slice(Math.max(0,pos-60),pos+180)});}results.push({id:record.sourceId,equal:expected===actual,sourceChars:expected.length,structuredChars:actual.length,...(difference?{difference}:{})});}}));
const failures=results.filter(r=>!r.equal);const report={at:new Date().toISOString(),checked:results.length,failures,results};
if(process.env.NOTES_AUDIT_OUTPUT)await writeFile(process.env.NOTES_AUDIT_OUTPUT,JSON.stringify(report,null,2));
console.log(JSON.stringify({checked:results.length,failures},null,2));if(failures.length)process.exitCode=1;
