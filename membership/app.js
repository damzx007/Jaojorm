(async()=>{
const $=(id)=>document.getElementById(id);
const isAdmin=location.pathname==='/admin';
const status=$('status'),login=$('login-area');
const notice=(t)=>{status.textContent=t;status.classList.remove('hidden')};
async function api(path,options){const r=await fetch(path,{credentials:'same-origin',cache:'no-store',...options});let v;try{v=await r.json()}catch{v={error:'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์'}}if(!r.ok)throw Error(v.error||'เกิดข้อผิดพลาด');return v}
try{
const config=await api('/api/status');
if(!config.available){notice('ระบบสมาชิกและสะสมแต้มอยู่ระหว่างการเตรียมเปิดใช้งาน กรุณาติดต่อร้านโดยตรง');return}
let profile;
try{profile=await api('/api/me')}catch(e){if(e.message.includes('เข้าสู่ระบบ')){login.classList.remove('hidden');notice('เข้าสู่ระบบด้วย LINE เพื่อใช้งาน');return}throw e}
status.classList.add('hidden');
if(!isAdmin){
$('member-area').classList.remove('hidden');$('member-name').textContent=profile.name;$('balance').textContent=Number(profile.balance).toLocaleString('th-TH');
let countdown=null;
async function makeQR(){clearInterval(countdown);const d=await api('/api/member/qr');const img=$('member-qr');img.src=d.qrDataUrl;img.classList.remove('hidden');let remain=d.expiresIn;$('qr-countdown').textContent='QR หมดอายุใน '+remain+' วินาที';countdown=setInterval(()=>{remain--;if(remain<=0){clearInterval(countdown);img.classList.add('hidden');$('qr-countdown').textContent='QR หมดอายุแล้ว กรุณาสร้างใหม่';return}$('qr-countdown').textContent='QR หมดอายุใน '+remain+' วินาที'},1000)}
$('refresh-qr').addEventListener('click',()=>makeQR().catch(e=>notice(e.message)));await makeQR();
}else{
const area=$('staff-area');const token=$('token'),form=$('award-form'),customer=$('customer-result');
const scanned=new URL(location.href).searchParams.get('token'); if(scanned)sessionStorage.setItem('jaojorm.pendingScan',scanned); const supplied=scanned||sessionStorage.getItem('jaojorm.pendingScan');
if(supplied){token.value=supplied;history.replaceState(null,'','/admin')}
area.classList.remove('hidden');
function value(){const v=token.value.trim();if(v.startsWith('http')){try{return new URL(v).searchParams.get('token')||''}catch{}}return v}
$('lookup').addEventListener('click',async()=>{try{const d=await api('/api/admin/lookup?token='+encodeURIComponent(value()));customer.textContent='สมาชิก: '+d.name;customer.classList.remove('hidden');form.classList.remove('hidden')}catch(e){form.classList.add('hidden');notice(e.message)}});
form.addEventListener('submit',async(e)=>{e.preventDefault();const button=$('award-button');button.disabled=true;try{const d=await api('/api/admin/award',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:value(),receiptId:$('receipt').value.trim(),points:Number($('points').value)})});customer.textContent='บันทึกสำเร็จ '+d.points+' แต้ม';form.classList.add('hidden');token.value='';sessionStorage.removeItem('jaojorm.pendingScan');}catch(err){notice(err.message)}finally{button.disabled=false}});
if(supplied)$('lookup').click();
}
}catch(e){notice(e.message)}
})();