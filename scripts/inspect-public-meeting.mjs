import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const a=JSON.parse(await fs.readFile('.local-test/acceptance.json','utf8'));
const origin='https://meeting-assistant.gaojieli2020.workers.dev';
const login=await fetch(origin+'/api/access/session',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({code:a.accessCode})});
assert.equal(login.status,200);
const cookie=login.headers.get('set-cookie').split(';')[0];
async function get(path){const r=await fetch(origin+'/api'+path,{headers:{Cookie:cookie}});assert.equal(r.status,200);return r.json();}
const route=`/meetings/${a.meetingId}`;
const state=await get(route+'/processing');
console.log({status:state.status,errorCode:state.errorCode,startedAt:state.startedAt,completedAt:state.completedAt,hasTranscript:state.hasTranscript});
if(state.hasTranscript){
 let offset=0,pages=[],segments=[];
 do {const page=await get(route+`/transcript?offset=${offset}`);pages.push(page);segments.push(...page.segments);offset=page.next;}while(offset!==null);
 assert.equal(segments.length,pages[0].total);
 const transcript={...pages[0],segments};delete transcript.next;delete transcript.total;
 await fs.writeFile('.local-test/actual-transcript.json',JSON.stringify(transcript,null,2));
 const speakers=[...new Set(segments.map(s=>s.speaker))];
 const stats={segments:segments.length,speakers,language:transcript.language,model:transcript.model,durationSeconds:transcript.durationSeconds,firstStartMs:segments[0]?.start,lastEndMs:segments.at(-1)?.end};
 console.log(stats);await fs.writeFile('.local-test/transcript-statistics.json',JSON.stringify(stats,null,2));
 if(state.notes){
   await fs.writeFile('.local-test/actual-notes.json',JSON.stringify(state.notes,null,2));
   const ids=new Set(segments.map(s=>s.id));
   for(const category of ['topics','decisions','actions','openQuestions'])for(const item of state.notes[category]){assert.ok(item.text.zh && item.text.en);assert.ok(item.evidence.length>0 && item.evidence.every(id=>ids.has(id)));}
   console.log('Bilingual notes and all evidence references valid');
   console.log(Object.fromEntries(['topics','decisions','actions','openQuestions'].map(k=>[k,state.notes[k].length])));
   await fs.writeFile('.local-test/actual-processing.json',JSON.stringify(state,null,2));
 }
}
