import { afterEach, describe, expect, it, vi } from "vitest";
import { assertCompleteMessageArchive } from "../src/message-archive";
import { ChurchCenterClient } from "../src/planning-center";
import { parsePublicNotes, addPublicNotes } from "../src/message-notes";
import type { MessageDraft } from "../src/types";
afterEach(() => vi.unstubAllGlobals());
function provider(pages: unknown[]) {
  const fetcher = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes("sessions/tokens") ? {data:{attributes:{token:"public-org-token"}}} : pages.shift()), {status:200}));
  vi.stubGlobal("fetch", fetcher); return fetcher;
}
describe("complete public message archive", () => {
  it("traverses pagination and retains included speakers from all pages", async () => {
    const fetcher = provider([{data:[{id:"1"}],included:[{id:"s1",type:"Speaker"}],meta:{total_count:2},links:{next:"https://api.churchcenter.com/publishing/v2/episodes?offset=100"}}, {data:[{id:"2"}],included:[{id:"s2",type:"Speaker"}],meta:{total_count:2}}]);
    const archive = await new ChurchCenterClient({}).messages();
    expect(archive.data).toEqual([{id:"1"},{id:"2"}]); expect(archive.included).toHaveLength(2);
    expect(fetcher.mock.calls[1]?.[0]).toContain("per_page=100"); expect(fetcher.mock.calls[2]?.[0]).toContain("offset=100");
  });
  it("rejects truncated archives and duplicated IDs rather than publishing a partial collection", async () => {
    provider([{data:[{id:"1"}],meta:{total_count:2}}]);
    await expect(new ChurchCenterClient({}).messages()).rejects.toThrow("completeness");
    provider([{data:[{id:"1"},{id:"1"}],meta:{total_count:2}}]);
    await expect(new ChurchCenterClient({}).messages()).rejects.toThrow("changed during pagination");
  });
  it("refuses untrusted or repeating pagination URLs without sending token there", async () => {
    const fetcher=provider([{data:[{id:"1"}],links:{next:"https://evil.example/publishing/v2/episodes?offset=100"}}]);
    await expect(new ChurchCenterClient({}).messages()).rejects.toThrow("Invalid message archive pagination"); expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
it("imports public outline and references without scripts, Bible quotation blocks or personal controls", () => {
  const notes=parsePublicNotes('<h2 class="notes-header">Notes</h2><div><p>Title</p><p>Alex</p><p>December 2, 2026</p><p>Grace <span class="fill-in-the-blank" data-template-value="welcomes">user answer</span> us.<br>John 3:16<br>‭‭Romans‬ ‭5‬:‭8‬‬</p><blockquote>Copyright Bible passage</blockquote><form><textarea>private response</textarea></form><script>secret()</script><ul><li>Keep growing.</li></ul></div>');
  expect(notes).toMatchObject({outline:["Grace welcomes us.","John 3:16","Romans 5:8","Keep growing."],scriptures:["John 3:16","Romans 5:8"]});
  expect(() => parsePublicNotes('<p>Sign in or unexpected provider page</p>')).toThrow("Unrecognized public notes");
  expect(parsePublicNotes('<h2 class="notes-header">Notes</h2><div></div>')).toEqual({outline:[],scriptures:[],notes:[]});
});
it("does not silently drop notes after a source outage; missing notes are explicitly empty",async()=>{
  const draft={sourceId:"123"} as MessageDraft;
  vi.stubGlobal("fetch",vi.fn(async()=>new Response("offline",{status:503})));
  await expect(addPublicNotes(draft)).rejects.toThrow("Public notes refresh failed");
  vi.stubGlobal("fetch",vi.fn(async()=>new Response("missing",{status:404})));
  expect(await addPublicNotes(draft)).toMatchObject({outline:[],scriptures:[]});
});

it("rejects mixed valid/invalid messages and unpublished or foreign channel resources", () => {
 const episode={id:"123",type:"Episode",attributes:{published_to_library:true},relationships:{channel:{data:{id:"25787",type:"Channel"}}}};
 const draft={sourceId:"123"} as MessageDraft;
 expect(()=>assertCompleteMessageArchive({data:[episode, {...episode,id:"456"}]},[draft],"25787")).toThrow("Not every public message");
 expect(()=>assertCompleteMessageArchive({data:[episode]},[draft],"25787")).not.toThrow();
 expect(()=>assertCompleteMessageArchive({data:[episode]},[draft],"foreign")).toThrow("outside");
 expect(()=>assertCompleteMessageArchive({data:[{...episode,attributes:{published_to_library:false}}]},[draft],"25787")).toThrow("outside");
});
