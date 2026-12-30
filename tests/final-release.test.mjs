import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {extractYouTubeId,nextPublicVideos} from '../js/public-video.mjs';
import {withDeadline} from '../js/performance.mjs';
const id='AbCdEf123_-',other='Zyxwv987654';
test('YouTube direct IDs and standard share/watch/shorts/live/embed links are accepted',()=>{
 for(const url of [id,'https://youtu.be/'+id+'?si=a','https://www.youtube.com/watch?v='+id,'https://m.youtube.com/shorts/'+id,'https://www.youtube.com/live/'+id,'https://www.youtube-nocookie.com/embed/'+id])assert.equal(extractYouTubeId(url),id);
});
test('YouTube IDs must be exact safe tokens on recognized hosts',()=>{
 for(const value of ['https://notyoutube.test/watch?v='+id,'https://youtu.be.example.test/'+id,'https://www.youtube.com/watch?v='+id+'extra','https://www.youtube.com/watch?v=%22%20onload%3D','https://name@www.youtube.com/watch?v='+id,'javascript:'+id,42,null])assert.equal(extractYouTubeId(value),'');
});
test('publication keeps latest and previous unique validated videos only',()=>{
 const entry={videoId:id,title:'A "quoted" title',description:'Math & Science'};
 const output=nextPublicVideos(entry,[{videoId:id,title:'Old title'},null,{url:'https://other.test/watch?v='+id},{url:'https://youtu.be/'+other,title:'Previous'}]);
 assert.deepEqual(output,[entry,{videoId:other,title:'Previous',description:''}]);
});
test('optional catalog failure is bounded and does not reject other data',async()=>{
 const [exam,attendance]=await Promise.allSettled([withDeadline(()=>new Promise(()=>{}),10),Promise.resolve({present:2,total:3})]);
 assert.equal(exam.status,'rejected');assert.deepEqual(attendance.value,{present:2,total:3});
});
test('public and admin share validation, escape dynamic content and publish video documents atomically',()=>{
 const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8'),html=read('index.html'),admin=read('admin.html');
 for(const s of [html,admin])assert.match(s,/import \{ extractYouTubeId[^}]*\} from "\.\/js\/public-video\.mjs/);
 assert.match(html,/const title=escapeHtml\(v.title\|\|/);
 assert.match(html,/Class \$\{escapeHtml\(b.class/);
 assert.match(admin,/const safe=escapeHtml\(v.title/);
 assert.match(admin,/batch.set\(doc\(db,'siteSettings','youtube'\),\{videos,/);
 assert.match(admin,/batch.set\(doc\(db,'stats','public'\),\{youtubeVideos:videos,/);
 assert.match(admin,/await batch.commit\(\)/);
 assert.match(admin,/score-row-name">\$\{escapeHtml\(s.data.name/);
 assert.match(html,/withDeadline\(\(\)=>sparkTests.refresh\(\),8000\)/);
 assert.match(html,/Online results may be incomplete/);
});
