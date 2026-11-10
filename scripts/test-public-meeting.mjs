// Explicit, paid end-to-end acceptance run. Large files and credentials stay local.
import { open, readFile, writeFile, stat, chmod } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
if (process.env.RUN_PAID_ACCEPTANCE !== '1') throw Error('This invokes paid production AI. Set RUN_PAID_ACCEPTANCE=1 explicitly.');
const origin = 'https://meeting-assistant.gaojieli2020.workers.dev';
const directory = '.local-test';
const path = `${directory}/acceptance.json`;
let saved = await readFile(path, 'utf8').then(JSON.parse).catch(() => null);
let cookie = '';
async function api(route, method='GET', body) {
  const response = await fetch(`${origin}/api${route}`, { method, headers: { Origin: origin, 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
  if (!response.ok) throw Error(`API ${route}: ${response.status} ${await response.text()}`);
  return response.status === 204 ? null : response.json();
}
async function persist() { await writeFile(path, JSON.stringify(saved, null, 2), { mode: 0o600 }); await chmod(path, 0o600); }
if (!saved) {
  const access = await api('/access/codes','POST',{});
  saved = { accessCode: access.accessCode, source: 'https://groups.inf.ed.ac.uk/ami/ICSIsignals/NXT/Btr002.interaction.wav', durationSeconds: 5318.904, beganAt: new Date().toISOString() };
  await persist();
} else await api('/access/session','POST',{ code: saved.accessCode });
if (!saved.meetingId) {
  const { meeting } = await api('/meetings','POST',{ title: 'ICSI Btr002 · 88分钟多人会议验收' });
  saved.meetingId = meeting.id; await persist();
}
const route = `/meetings/${saved.meetingId}`;
const { meeting } = await api(route);
if (!meeting.audio) {
  const filePath = `${directory}/Btr002.interaction.wav`;
  const info = await stat(filePath);
  const hash = createHash('sha256'); for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  const { upload } = await api(`${route}/upload`,'POST',{ name:'Btr002.interaction.wav', size:info.size, durationMs:5318904, fingerprint:hash.digest('hex') });
  const file = await open(filePath,'r');
  const partSize=8*1024*1024;
  try {
    for(let part=1; part<=Math.ceil(info.size/partSize); part++) {
      if(upload.parts.some(p=>p.partNumber===part))continue;
      const size = Math.min(partSize, info.size-(part-1)*partSize);
      const buffer=Buffer.alloc(size);await file.read(buffer,0,size,(part-1)*partSize);
      let complete=false;
      for(let attempt=0;attempt<3;attempt++) {
        const target=await api(`${route}/uploads/${upload.id}/parts/${part}/sign`,'POST',{});
        const response=await fetch(target.url,{method:'PUT',body:buffer,headers:{'Content-Type':'application/octet-stream'},signal:AbortSignal.timeout(120000)});
        if(!response.ok){if(attempt===2)throw Error(`R2 part ${part}: ${response.status}`);continue;}
        const etag=response.headers.get('etag')?.replaceAll('"','');
        await api(`${route}/uploads/${upload.id}/parts/${part}/receipt`,'POST',{etag});complete=true;break;
      }
      if(!complete)throw Error('Upload failed');
      console.log(`Uploaded part ${part}/${Math.ceil(info.size/partSize)}`);
    }
  } finally {await file.close();}
  await api(`${route}/uploads/${upload.id}/complete`,'POST',{});
  saved.uploadedAt=new Date().toISOString();await persist();
}
const processing=await api(`${route}/processing`);
if(processing.status!=='completed' && !['transcribing','generating'].includes(processing.status)) {
  await api(`${route}/process`,'POST',{}); saved.processingStartedAt=new Date().toISOString();await persist();console.log('Real paid processing started');
}
console.log(`Meeting ${saved.meetingId}; credentials saved locally (not printed)`);
