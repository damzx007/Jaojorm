(()=>{
 const el=document.getElementById('promo-month');if(!el)return;
 const now=new Date();
 const month=new Intl.DateTimeFormat('th-TH',{timeZone:'Asia/Bangkok',month:'long',year:'numeric'}).format(now);
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit'}).formatToParts(now); const year=parts.find(p=>p.type==='year')?.value; const mo=parts.find(p=>p.type==='month')?.value; const key=year+'-'+mo;
 el.textContent=month;
 const message=document.getElementById('promo-update-text');
 const items=document.getElementById('promo-approved-items');
 if(!message||!items)return;
 fetch('/promotions.json',{cache:'no-store'}).then(r=>r.ok?r.json():Promise.reject(Error('No approved offers'))).then(data=>{
   const all=Array.isArray(data.approvedOffers)?data.approvedOffers:[];
   const valid=all.filter(o=>o && o.month===key && o.approved===true && typeof o.title==='string' && typeof o.description==='string');
   if(!valid.length){message.textContent='โปรโมชันประจำเดือนอยู่ระหว่างการยืนยันกับทางร้าน กรุณาสอบถามข้อเสนอปัจจุบันก่อนใช้บริการ';return}
   message.textContent='รายการโปรโมชันที่ร้านยืนยันสำหรับเดือนนี้';
   items.replaceChildren();
   for(const offer of valid){
      const card=document.createElement('article');
      card.className='month-offer';
      const h=document.createElement('h3');h.textContent=offer.title;
      const p=document.createElement('p');p.textContent=offer.description;
      card.append(h,p);
      if(typeof offer.price==='number'&&offer.price>=0){const b=document.createElement('strong');b.textContent=offer.price.toLocaleString('th-TH')+' บาท';card.append(b)}
      items.append(card);
   }
 }).catch(()=>{message.textContent='สอบถามโปรโมชั่นเดือนนี้ได้โดยตรงกับทางร้าน';});
})();