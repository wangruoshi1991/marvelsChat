import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import express from 'express';
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import { query, closeDatabase } from '../src/db.js';
import { authenticate, hashToken } from '../src/auth.js';
import { registerChatAttachmentRoutes } from '../src/routes/chat-attachment-routes.js';
import { registerMessageRoutes } from '../src/routes/message-routes.js';
import { registerGroupChatRoutes } from '../src/routes/group-chat-routes.js';
import { createRequestErrorHandler } from '../src/request-observability.js';
const enabled=process.env.RUN_CHAT_ATTACHMENTS_POSTGRES==='1';
test('chat attachment HTTP upload, message/sync projection, peer/group access and recall use real PostgreSQL',{
 skip:!enabled&&'RUN_CHAT_ATTACHMENTS_POSTGRES=1 requires a dedicated loopback *_migration_test database',timeout:60000,
},async t=>{
 const url=new URL(process.env.DATABASE_URL);assert.ok(['localhost','127.0.0.1'].includes(url.hostname));assert.match(url.pathname,/_migration_test$/);
 const owners=[];let server;
 const asyncHandler=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
 const fixture=async()=>{
  const id=crypto.randomUUID(),token=crypto.randomBytes(32).toString('hex'),threadId=crypto.randomUUID();owners.push(id);
  await query("INSERT INTO users(id,email,password_hash,display_name,ai_id) VALUES(?,?,'test',?,?)",[id,`${id}@example.invalid`,`Attachment ${id}`,String(crypto.randomInt(100000000000,999999999999))]);
  await query("INSERT INTO user_profiles(user_id,nickname,avatar_text) VALUES(?,'Canonical Contact','C')",[id]);
  await query("INSERT INTO auth_sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,CURRENT_TIMESTAMP+INTERVAL '1 hour')",[crypto.randomUUID(),id,hashToken(token)]);
  await query("INSERT INTO chat_threads(id,user_id,title,kind) VALUES(?,?,'private conversation','direct')",[threadId,id]);
  return{id,token,threadId};
 };
 let origin;
 const call=async(path,{owner,method='GET',body,headers={},status=200,binary=false,envelope=false}={})=>{
  const response=await fetch(`${origin}${path}`,{method,headers:{...(owner?{Authorization:`Bearer ${owner.token}`} : {}),...(body&&!(body instanceof Buffer)?{'Content-Type':'application/json'}:{}),...headers},...(body?{body:body instanceof Buffer?body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)});
  const payload=binary?Buffer.from(await response.arrayBuffer()):await response.json();
  assert.equal(response.status,status,`${method} ${path}: ${JSON.stringify(binary?response.status:payload)}`);
  return binary||envelope?payload:payload.data||payload;
 };
 const upload=(owner,threadId,bytes,key=crypto.randomUUID(),status=201)=>call(`/api/threads/${threadId}/attachments/upload`,{owner,method:'POST',status,body:bytes,headers:{'Content-Type':'application/octet-stream','Idempotency-Key':key,'X-Miaoxun-Filename':'note.txt','X-Miaoxun-Attachment-Kind':'file','X-Miaoxun-Attachment-Mime':'text/plain'}});
 const send=(owner,threadId,attachmentIds,status=201,content='Here is the selected file')=>call(`/api/threads/${threadId}/messages`,{owner,method:'POST',status,body:{content,attachmentIds,clientMessageId:crypto.randomUUID()}});
 try{
  const app=express();app.use(express.json());
  registerChatAttachmentRoutes(app,{authenticate,asyncHandler});
  registerMessageRoutes(app,{authenticate,asyncHandler,getOnlineUserIds:()=>[],sendRealtimeToUser(){}});
  registerGroupChatRoutes(app,{authenticate,asyncHandler,sendRealtimeToUser(){}});
  app.use(createRequestErrorHandler({production:true,logger:{error(){}}}));
  await new Promise(resolve=>{server=app.listen(0,'127.0.0.1',resolve);});origin=`http://127.0.0.1:${server.address().port}`;
  const [owner,peer,third,stranger]=await Promise.all([fixture(),fixture(),fixture(),fixture()]);
  for(const other of [peer,third])for(const [from,to] of [[owner,other],[other,owner]])await query("INSERT INTO social_relationships(id,follower_user_id,followed_user_id,relation_type,status) VALUES(?,?,?,'friend','active')",[crypto.randomUUID(),from.id,to.id]);
  await query('UPDATE chat_threads SET peer_user_id=? WHERE id=?',[peer.id,owner.threadId]);
  await query('UPDATE chat_threads SET peer_user_id=? WHERE id=?',[owner.id,peer.threadId]);
  let file,message;
  await t.test('authentication, concurrent upload retry and filename/MIME validation',async()=>{
   await call(`/api/threads/${owner.threadId}/attachments`,{method:'POST',body:{kind:'location',latitude:1,longitude:2},status:401});
   const key=crypto.randomUUID();const results=await Promise.all([upload(owner,owner.threadId,Buffer.from('private selected content'),key),upload(owner,owner.threadId,Buffer.from('private selected content'),key)]);
   assert.equal(results[0].id,results[1].id);file=results[0];
   assert.equal(file.downloadPath,`/api/chat-attachments/${file.id}/content`);
   await upload(owner,owner.threadId,Buffer.from('changed'),key,409);
   await call(file.downloadPath,{owner,status:404});
   await upload(stranger,owner.threadId,Buffer.from('cannot upload to other owner'),crypto.randomUUID(),404);
  });
  await t.test('message response and GET carry canonical attachment; peer reads actual bytes; stranger cannot',async()=>{
   const result=await send(owner,owner.threadId,[file.id],201,'');message=result.messages[0];
   assert.equal(message.content,'');
   assert.equal(message.metadata.attachments[0].id,file.id);
   assert.equal(message.metadata.attachments[0].filename,'note.txt');
   const peerMessages=await call(`/api/threads/${peer.threadId}/messages`,{owner:peer});
   assert.equal(peerMessages.at(-1).metadata.attachments[0].id,file.id);
   assert.equal((await call(file.downloadPath,{owner:peer,binary:true})).toString(),'private selected content');
   await call(file.downloadPath,{owner:stranger,status:404});
   await send(stranger,stranger.threadId,[file.id],404);
   await send(owner,owner.threadId,[file.id,file.id],400);
  });
  await t.test('recall removes public metadata from both copies and denies byte access',async()=>{
   await call(`/api/threads/${owner.threadId}/messages/${message.id}/recall`,{owner,method:'POST'});
   const ownMessages=await call(`/api/threads/${owner.threadId}/messages`,{owner});
   assert.equal(ownMessages.at(-1).metadata.attachments,undefined);
   await call(file.downloadPath,{owner,status:404});await call(file.downloadPath,{owner:peer,status:404});
  });
  await t.test('original JPEG uploads acknowledge mode, preserve exact bytes and keep the existing receiver contract',async()=>{
   const source = await sharp({create:{width:80,height:60,channels:3,background:'#88aaaa'}})
    .withMetadata({orientation:6,exif:{IFD0:{Artist:'public fixture'}}})
    .jpeg({progressive:true}).toBuffer();
   const path = `/api/threads/${owner.threadId}/attachments/upload`;
   const key = crypto.randomUUID();
   const put = ({bytes=source,imageMode='original',kind='image',mimeType='image/jpeg',requestKey=key,status=201,actor=owner}={}) => call(path,{
    owner:actor,method:'POST',body:bytes,status,envelope:true,
    headers:{
     'Content-Type':'application/octet-stream','Idempotency-Key':requestKey,'X-Miaoxun-Filename':'photo.jpg',
     'X-Miaoxun-Attachment-Kind':kind,'X-Miaoxun-Attachment-Mime':mimeType,
     ...(imageMode===null?{}:{'X-Miaoxun-Attachment-Image-Mode':imageMode}),
    },
   });
   const original = await put();
   assert.equal(original.imageMode,'original');
   assert.deepEqual(await put(),original);
   assert.equal(original.data.byteSize,source.length);
   assert.deepEqual(original.data.data,{});
   const [row]=await query('SELECT content,data,checksum_sha256 FROM chat_attachments WHERE id=?',[original.data.id]);
   assert.deepEqual(row.content,source);
   assert.deepEqual(row.data,{width:60,height:80});
   assert.equal(row.checksum_sha256,crypto.createHash('sha256').update(source).digest('hex'));
   await put({imageMode:null,status:409});
   await put({bytes:await sharp(source).rotate().jpeg().toBuffer(),status:409});
   await put({imageMode:'standard',status:400});
   await put({kind:'audio',mimeType:'audio/mp4',status:400});
   await put({mimeType:'image/png',status:415});
   await put({bytes:await sharp(source).png().toBuffer(),status:415});
   await put({actor:stranger,status:404});
   await call(`/api/threads/${owner.threadId}/attachments`,{
    owner,method:'POST',status:400,
    headers:{'Idempotency-Key':crypto.randomUUID(),'X-Miaoxun-Attachment-Image-Mode':'original'},
    body:{kind:'location',latitude:1,longitude:2},
   });
   const standard = await put({imageMode:null,requestKey:crypto.randomUUID()});
   assert.equal(standard.imageMode,undefined);
   assert.deepEqual(standard.data.data,{});
   const [standardRow]=await query('SELECT content FROM chat_attachments WHERE id=?',[standard.data.id]);
   assert.notDeepEqual(standardRow.content,source);
   assert.equal((await sharp(standardRow.content).metadata()).exif,undefined);
   const {id, downloadPath}=original.data;
   await call(downloadPath,{owner,status:404});
   const sent=(await send(owner,owner.threadId,[id],201,'')).messages[0];
   const received=(await call(`/api/threads/${peer.threadId}/messages`,{owner:peer})).at(-1);
   assert.deepEqual(received.metadata.attachments[0],original.data);
   assert.deepEqual(await call(downloadPath,{owner:peer,binary:true}),source);
   await call(downloadPath,{status:401});
   await call(downloadPath,{owner:stranger,status:404});

   const group=await call('/api/chat-groups',{
    owner,method:'POST',status:201,body:{title:'Original photo forward',memberUserIds:[peer.id,third.id],idempotencyKey:crypto.randomUUID()},
   });
   const forwarded=await call(`/api/threads/${owner.threadId}/messages/${sent.id}/forward`,{
    owner,method:'POST',status:201,body:{targetThreadId:group.thread.id,clientMessageId:crypto.randomUUID()},
   });
   const copy=forwarded.messages[0].metadata.attachments[0];
   assert.notEqual(copy.id,id);
   assert.deepEqual(await call(copy.downloadPath,{owner:third,binary:true}),source);
   await call(copy.downloadPath,{owner:stranger,status:404});

   await call(`/api/threads/${owner.threadId}/messages/${sent.id}/recall`,{owner,method:'POST'});
   await call(downloadPath,{owner:peer,status:404});
   assert.deepEqual(await call(copy.downloadPath,{owner:third,binary:true}),source);
  });
  await t.test('structured contact uses canonical current friend record and rejects forged/unrelated data',async()=>{
   const path=`/api/threads/${owner.threadId}/attachments`;
   const created=await call(path,{owner,method:'POST',status:201,headers:{'Idempotency-Key':crypto.randomUUID()},body:{kind:'contact',userId:peer.id}});
   assert.equal(created.title,'Canonical Contact');assert.equal(created.data.userId,peer.id);assert.ok(created.data.aiId);
   await call(path,{owner,method:'POST',status:400,headers:{'Idempotency-Key':crypto.randomUUID()},body:{kind:'contact',userId:peer.id,name:'spoofed'}});
   await call(path,{owner,method:'POST',status:404,headers:{'Idempotency-Key':crypto.randomUUID()},body:{kind:'contact',userId:stranger.id}});
   await call(path,{owner,method:'POST',status:400,headers:{'Idempotency-Key':crypto.randomUUID()},body:{kind:'location',latitude:91,longitude:1}});
  });
  await t.test('location snapshots preserve coordinates and address across retries, recipients and forwarding',async()=>{
   const path = `/api/threads/${owner.threadId}/attachments`;
   const key = crypto.randomUUID();
   const coordinates = {kind:'location',latitude:31.2304,longitude:121.4737};
   const locationInput = {...coordinates,label:'示例地点',address:'示例城市示例路 100 号'};
   const create = (user, body = locationInput, status = 201) => call(path, {
    owner:user, method:'POST', status, headers:{'Idempotency-Key':key}, body,
   });
   await create(stranger, locationInput, 404);
   await create(owner, {...locationInput, address:' '.repeat(10)}, 400);
   await create(owner, {...locationInput, address:'x'.repeat(513)}, 400);
   const location = await create(owner);
   assert.equal((await create(owner)).id, location.id);
   assert.equal(location.downloadPath, null);
   await create(owner, {...locationInput, longitude: 1}, 409);
   await create(owner, {...locationInput, address:'另一个地址'}, 409);
   const legacyKey = crypto.randomUUID();
   const legacy = () => call(path, {
    owner, method:'POST', status:201, headers:{'Idempotency-Key':legacyKey}, body:coordinates,
   });
   const legacyLocation = await legacy();
   assert.deepEqual(legacyLocation.data, {latitude:31.2304,longitude:121.4737,label:'位置'});
   assert.equal((await legacy()).id, legacyLocation.id);
   const sent = (await send(owner, owner.threadId, [location.id], 201, '[位置]')).messages[0];
   const peerMessages = await call(`/api/threads/${peer.threadId}/messages`, {owner:peer});
   const original = peerMessages.at(-1);
   assert.deepEqual(original.metadata.attachments[0], sent.metadata.attachments[0]);
   assert.deepEqual(original.metadata.attachments[0].data, {
    latitude:31.2304,longitude:121.4737,label:locationInput.label,address:locationInput.address,
   });
   await send(stranger, stranger.threadId, [location.id], 404);
   const group = await call('/api/chat-groups', {
    owner,method:'POST',status:201,body:{title:'Location forward',memberUserIds:[peer.id,third.id],idempotencyKey:crypto.randomUUID()},
   });
   const forward = `/api/threads/${owner.threadId}/messages/${sent.id}/forward`;
   const body = {targetThreadId:group.thread.id,clientMessageId:crypto.randomUUID()};
   const receipt = (await call(forward,{owner,method:'POST',status:201,body})).messages[0];
   assert.equal((await call(forward,{owner,method:'POST',body})).messages[0].id,receipt.id);
   const copy = receipt.metadata.attachments[0];
   assert.notEqual(copy.id, location.id);
   assert.deepEqual(copy.data, location.data);
   await call(`/api/threads/${owner.threadId}/messages/${sent.id}/recall`,{owner,method:'POST'});
   const recalled = (await call(`/api/threads/${peer.threadId}/messages`,{owner:peer})).at(-1);
   assert.equal(recalled.metadata.attachments,undefined);
   const targetMessages = await call(`/api/threads/${group.thread.id}/messages`,{owner});
   assert.deepEqual(targetMessages.at(-1).metadata.attachments[0].data,location.data);
  });
  await t.test('group mirrors share one protected asset; sender recall closes access for all members',async()=>{
   const group=await call('/api/chat-groups',{owner,method:'POST',status:201,body:{title:'Attachment group',memberUserIds:[peer.id,third.id],idempotencyKey:crypto.randomUUID()}});
   const attachment=await upload(owner,group.thread.id,Buffer.from('group content'));
   const sent=await send(owner,group.thread.id,[attachment.id],201,'');
   assert.equal(sent.messages[0].content,'');
   assert.equal(sent.messages[0].metadata.attachments[0].id,attachment.id);
   for(const recipient of [owner,peer,third])assert.equal((await call(attachment.downloadPath,{owner:recipient,binary:true})).toString(),'group content');
   await call(attachment.downloadPath,{owner:stranger,status:404});
   await call(`/api/threads/${group.thread.id}/messages/${sent.messages[0].id}/recall`,{owner,method:'POST'});
   for(const recipient of [owner,peer,third])await call(attachment.downloadPath,{owner:recipient,status:404});
  });
  await t.test('private H.264 video supports real upload, read, forward and recall', async () => {
   const video = await readFile(new URL('./fixtures/chat-video.mp4', import.meta.url));
   const path = `/api/threads/${owner.threadId}/attachments/upload`;
   const uploadVideo = (bytes, mimeType, status) => call(path, {
    owner, method: 'POST', status, body: bytes, headers: {
     'Content-Type': 'application/octet-stream', 'Idempotency-Key': crypto.randomUUID(),
     'X-Miaoxun-Filename': 'chat-video.mp4', 'X-Miaoxun-Attachment-Kind': 'video',
     'X-Miaoxun-Attachment-Mime': mimeType,
    },
   });
   await uploadVideo(video, 'video/quicktime', 415);
   await uploadVideo(video.subarray(0, 20), 'video/mp4', 415);
   await uploadVideo(Buffer.alloc(8 * 1024 * 1024 + 1), 'video/mp4', 413);
   const asset = await uploadVideo(video, 'video/mp4', 201);
   assert.equal(asset.kind, 'video');
   assert.ok(asset.durationMs > 1800 && asset.durationMs <= 2100);
   const sent = (await send(owner, owner.threadId, [asset.id], 201, '')).messages[0];
   const peerMessages = await call(`/api/threads/${peer.threadId}/messages`, { owner: peer });
   const received = peerMessages.at(-1);
   assert.equal(received.metadata.attachments[0].id, asset.id);
   assert.deepEqual(await call(asset.downloadPath, { owner: peer, binary: true }), video);
   await call(asset.downloadPath, { status: 401 });
   await call(asset.downloadPath, { owner: stranger, status: 404 });

   for (const [from, to] of [[peer, third], [third, peer]]) {
    await query("INSERT INTO social_relationships(id,follower_user_id,followed_user_id,relation_type,status) VALUES(?,?,?,'friend','active')",
     [crypto.randomUUID(), from.id, to.id]);
   }
   const group = await call('/api/chat-groups', {
    owner: peer, method: 'POST', status: 201,
    body: { title: 'Video forward', memberUserIds: [owner.id, third.id], idempotencyKey: crypto.randomUUID() },
   });
   const forward = `/api/threads/${peer.threadId}/messages/${received.id}/forward`;
   const body = { targetThreadId: group.thread.id, clientMessageId: crypto.randomUUID() };
   const first = (await call(forward, { owner: peer, method: 'POST', status: 201, body })).messages[0];
   const retry = (await call(forward, { owner: peer, method: 'POST', body })).messages[0];
   assert.equal(first.id, retry.id);
   const copy = first.metadata.attachments[0];
   assert.notEqual(copy.id, asset.id);
   assert.deepEqual(await call(copy.downloadPath, { owner, binary: true }), video);
   await call(copy.downloadPath, { owner: stranger, status: 404 });

   await call(`/api/threads/${owner.threadId}/messages/${sent.id}/recall`, { owner, method: 'POST' });
   await call(asset.downloadPath, { owner: peer, status: 404 });
   await call(forward, { owner: peer, method: 'POST', body: { ...body, clientMessageId: crypto.randomUUID() }, status: 404 });
   await call(`/api/threads/${group.thread.id}/messages/${first.id}/recall`, { owner: peer, method: 'POST' });
   await call(copy.downloadPath, { owner, status: 404 });
  });
  await t.test('migration replay is nondestructive and account deletion cascades actual blob rows',async()=>{
   const attachment=await upload(stranger,stranger.threadId,Buffer.from('delete with owner'));
   const sql=await readFile(new URL('../database/053_chat_attachments.sql',import.meta.url),'utf8');await query(sql);await query(sql);
   assert.equal((await query('SELECT id FROM chat_attachments WHERE id=?',[attachment.id])).length,1);
   await query('DELETE FROM users WHERE id=?',[stranger.id]);
   assert.equal((await query('SELECT id FROM chat_attachments WHERE id=?',[attachment.id])).length,0);
  });
 }finally{
  if(server)await new Promise(resolve=>server.close(resolve));
  for(const id of owners)await query('DELETE FROM users WHERE id=?',[id]);
  await closeDatabase();
 }
});
