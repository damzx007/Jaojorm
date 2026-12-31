import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import {Pool} from 'pg';
import QRCode from 'qrcode';

const env=process.env;
const BASE=(env.BASE_URL||'').replace(/\/+$/,'');
const required=['BASE_URL','DATABASE_URL','LINE_CHANNEL_ID','LINE_CHANNEL_SECRET','SESSION_SECRET','QR_SECRET'];
const missing=required.filter(k=>!env[k] || ((k==='SESSION_SECRET'||k==='QR_SECRET')&&env[k].length<32));
const configured=missing.length===0 && BASE.startsWith('https://') && env.SESSION_SECRET!==env.QR_SECRET;
const admins=new Set((env.ADMIN_LINE_IDS||'').split(',').map(s=>s.trim()).filter(Boolean));
let pool=null,prepared=false;
const json=(res,status,obj)=>send(res,status,JSON.stringify(obj),'application/json; charset=utf-8');
function send(res,status,body,type='text/plain; charset=utf-8'){
 res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"});res.end(body);
}
const buf=(v)=>Buffer.from(v).toString('base64url');
const mac=(s,key)=>crypto.createHmac('sha256',key).update(s).digest('base64url');
function sign(payload,key){const body=buf(JSON.stringify(payload));return body+'.'+mac(body,key)}
function verify(token,key){
 if(typeof token!=='string'||token.length>2048)throw Error('bad token');
 const parts=token.split('.');if(parts.length!==2)throw Error('bad token');
 const candidate=mac(parts[0],key),actual=parts[1];
 if(candidate.length!==actual.length||!crypto.timingSafeEqual(Buffer.from(candidate),Buffer.from(actual)))throw Error('bad signature');
 const obj=JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'));
 if(!Number.isFinite(obj.exp)||Date.now()>obj.exp)throw Error('expired');
 return obj;
}
function cookies(req){return Object.fromEntries((req.headers.cookie||'').split(';').map(c=>c.trim().split(/=(.*)/s).slice(0,2)).filter(x=>x[0]))}
function setCookie(res,k,v,seconds){res.setHeader('Set-Cookie',k+'='+v+'; Max-Age='+seconds+'; Path=/; Secure; HttpOnly; SameSite=Lax')}
function redirect(res,path){res.writeHead(302,{'Location':path,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});res.end()}
async function db(){
 if(!pool)pool=new Pool({connectionString:env.DATABASE_URL,ssl:env.DATABASE_URL?.includes('localhost')?false:{rejectUnauthorized:false},max:5});
 if(!prepared){await pool.query(await fs.readFile(new URL('./schema.sql',import.meta.url),'utf8'));prepared=true}
 return pool;
}
function session(req){
 try{const c=cookies(req);const s=verify(c['__Host-jaojorm_session'],env.SESSION_SECRET);if(s.typ!=='sess'||!Number.isSafeInteger(s.mid))return null;return s}catch{return null}
}
function guardOrigin(req){return req.headers.origin===BASE}
async function readJSON(req){
 const bytes=[];let size=0;for await(const ch of req){size+=ch.length;if(size>4096)throw Error('body too large');bytes.push(ch)}
 return JSON.parse(Buffer.concat(bytes).toString('utf8'));
}
function adminAuth(req,res){
 const s=session(req);
 if(!s){json(res,401,{error:'กรุณาเข้าสู่ระบบด้วย LINE'});return null}
 if(!admins.has(s.sub)){json(res,403,{error:'ไม่มีสิทธิ์เจ้าหน้าที่'});return null}
 return s;
}
async function handle(req,res){
 const u=new URL(req.url,'http://localhost');
 const path=u.pathname;
 if(path==='/health')return json(res,200,{ok:true,configured});
 if(path==='/api/status')return json(res,200,{available:configured,lineLogin:configured,points:configured,adminProvisioned:admins.size>0,monthlyPromotions:'managed by storefront'});
 if(path==='/'||path==='/member'||path==='/admin'){
   const page=path==='/admin'?'admin.html':'member.html';
   return send(res,200,await fs.readFile(new URL('./'+page,import.meta.url),'utf8'),'text/html; charset=utf-8');
 }
 if(path==='/app.js')return send(res,200,await fs.readFile(new URL('./app.js',import.meta.url),'utf8'),'application/javascript; charset=utf-8');
 if(path==='/auth/line'){
   if(!configured)return json(res,503,{error:'ยังไม่เปิดใช้งาน LINE Login'});
   const state=buf(crypto.randomBytes(24)),verifier=buf(crypto.randomBytes(32));
   const challenge=crypto.createHash('sha256').update(verifier).digest('base64url');
   setCookie(res,'__Host-jaojorm_oauth',sign({state,verifier,exp:Date.now()+300000},env.SESSION_SECRET),300);
   const p=new URLSearchParams({response_type:'code',client_id:env.LINE_CHANNEL_ID,redirect_uri:BASE+'/auth/callback',state,scope:'openid profile',code_challenge:challenge,code_challenge_method:'S256'});
   return redirect(res,'https://access.line.me/oauth2/v2.1/authorize?'+p);
 }
 if(path==='/auth/callback'){
   if(!configured)return json(res,503,{error:'ระบบยังไม่พร้อม'});
   let sessionState;try{
     sessionState=verify(cookies(req)['__Host-jaojorm_oauth'],env.SESSION_SECRET);
     if(!u.searchParams.get('code')||u.searchParams.get('state')!==sessionState.state)throw Error('oauth state');
   }catch{return json(res,400,{error:'การยืนยันตัวตนหมดอายุหรือไม่ถูกต้อง'})}
   setCookie(res,'__Host-jaojorm_oauth','',0);
   const exchange=new URLSearchParams({grant_type:'authorization_code',code:u.searchParams.get('code'),redirect_uri:BASE+'/auth/callback',client_id:env.LINE_CHANNEL_ID,client_secret:env.LINE_CHANNEL_SECRET,code_verifier:sessionState.verifier});
   const tokenResponse=await fetch('https://api.line.me/oauth2/v2.1/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:exchange,signal:AbortSignal.timeout(12000)});
   if(!tokenResponse.ok)return json(res,401,{error:'LINE Login ไม่สำเร็จ'});
   const tokens=await tokenResponse.json();
   const verifiedResponse=await fetch('https://api.line.me/oauth2/v2.1/verify',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({id_token:tokens.id_token,client_id:env.LINE_CHANNEL_ID}),signal:AbortSignal.timeout(12000)});
   if(!verifiedResponse.ok)return json(res,401,{error:'ตรวจสอบ LINE ID Token ไม่ผ่าน'});
   const profile=await verifiedResponse.json();
   if(!profile.sub||profile.aud!==env.LINE_CHANNEL_ID||profile.iss!=='https://access.line.me')return json(res,401,{error:'บัญชี LINE ไม่ถูกต้อง'});
   const p=await db();
   const {rows}=await p.query('INSERT INTO members(line_subject,display_name) VALUES($1,$2) ON CONFLICT (line_subject) DO UPDATE SET display_name=EXCLUDED.display_name RETURNING id',[profile.sub,String(profile.name||'สมาชิก').slice(0,80)]);
   setCookie(res,'__Host-jaojorm_session',sign({typ:'sess',sub:profile.sub,mid:Number(rows[0].id),exp:Date.now()+7*86400000},env.SESSION_SECRET),7*86400);
   return redirect(res,admins.has(profile.sub)?'/admin':'/member');
 }
 if(path==='/logout'){setCookie(res,'__Host-jaojorm_session','',0);return redirect(res,'/member')}
 if(!configured)return json(res,503,{error:'ระบบสมาชิกยังไม่เปิดใช้งาน กรุณาติดต่อทางร้าน'});
 const s=session(req);
 if(path==='/api/me'&&req.method==='GET'){
   if(!s)return json(res,401,{error:'กรุณาเข้าสู่ระบบด้วย LINE'});
   const p=await db(),{rows}=await p.query('SELECT m.display_name, COALESCE(SUM(l.delta),0)::int AS balance FROM members m LEFT JOIN point_ledger l ON l.member_id=m.id WHERE m.id=$1 GROUP BY m.id',[s.mid]);
   return json(res,200,{name:rows[0]?.display_name||'สมาชิก',balance:rows[0]?.balance||0});
 }
 if(path==='/api/my-line-subject'&&req.method==='GET'){
   if(!s)return json(res,401,{error:'กรุณาเข้าสู่ระบบด้วย LINE'});
   return json(res,200,{lineSubject:s.sub,admin:admins.has(s.sub)});
 }
 if(path==='/api/member/qr'&&req.method==='GET'){
   if(!s)return json(res,401,{error:'กรุณาเข้าสู่ระบบด้วย LINE'});
   const t=sign({typ:'member-qr',mid:s.mid,nonce:buf(crypto.randomBytes(20)),exp:Date.now()+90000},env.QR_SECRET);
   const scanUrl=BASE+'/admin?token='+encodeURIComponent(t);
   const qrDataUrl=await QRCode.toDataURL(scanUrl,{width:360,margin:2,errorCorrectionLevel:'M'});
   return json(res,200,{token:t,scanUrl,qrDataUrl,expiresIn:90});
 }
 if(path==='/api/admin/lookup'&&req.method==='GET'){
   if(!adminAuth(req,res))return;
   let payload;try{payload=verify(u.searchParams.get('token'),env.QR_SECRET);if(payload.typ!=='member-qr')throw Error('bad type')}catch{return json(res,400,{error:'QR หมดอายุหรือไม่ถูกต้อง'})}
   const p=await db(),{rows}=await p.query('SELECT display_name FROM members WHERE id=$1',[payload.mid]);
   if(!rows.length)return json(res,404,{error:'ไม่พบสมาชิก'});
   return json(res,200,{name:rows[0].display_name});
 }
 if(path==='/api/admin/award'&&req.method==='POST'){
   if(!adminAuth(req,res))return;
   if(!guardOrigin(req))return json(res,403,{error:'Origin ไม่ถูกต้อง'});
   let data,payload;
   try{
     data=await readJSON(req);payload=verify(data.token,env.QR_SECRET);
     if(payload.typ!=='member-qr'||!Number.isSafeInteger(payload.mid)||typeof payload.nonce!=='string')throw Error('QR invalid');
     if(!Number.isSafeInteger(data.points)||data.points<1||data.points>100)throw Error('invalid points');
     if(typeof data.receiptId!=='string'||!/^[-A-Za-z0-9_\/]{4,60}$/.test(data.receiptId))throw Error('invalid receipt');
   }catch{return json(res,400,{error:'ข้อมูลแต้ม ใบเสร็จ หรือ QR ไม่ถูกต้อง'})}
   try{
     const p=await db();
     await p.query('INSERT INTO point_ledger(member_id,delta,receipt_id,customer_qr_nonce,granted_by) VALUES($1,$2,$3,$4,$5)',[payload.mid,data.points,data.receiptId,payload.nonce,session(req).sub]);
     return json(res,200,{success:true,points:data.points});
   }catch(e){if(e.code==='23505')return json(res,409,{error:'QR หรือใบเสร็จนี้เคยให้แต้มแล้ว'});throw e}
 }
 return json(res,404,{error:'ไม่พบหน้าที่ร้องขอ'});
}
const server=http.createServer((req,res)=>Promise.resolve().then(()=>handle(req,res)).catch(err=>{console.error('request failed',err?.code||err?.name||'error');if(!res.headersSent)json(res,503,{error:'ระบบขัดข้อง กรุณาติดต่อทางร้าน'});else res.end()}));
server.listen(Number(env.PORT||10000),'0.0.0.0',()=>console.log('jaojorm loyalty backend listening'));
