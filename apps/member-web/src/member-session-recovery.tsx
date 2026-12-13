import {useEffect,useState} from 'react';

type SessionBridge=Window['taranomSession'];
export function MemberSessionRecovery(){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [,setHostReady]=useState(false);
 useEffect(()=>{
  const show=()=>{setOpen(true);setError('')};
  const hostReady=()=>setHostReady(true);
  window.addEventListener('taranom:session-required',show);
  window.addEventListener('taranom:session-host-ready',hostReady);
  return()=>{
   window.removeEventListener('taranom:session-required',show);
   window.removeEventListener('taranom:session-host-ready',hostReady);
  };
 },[]);
 async function signIn(){
  const bridge:SessionBridge=window.taranomSession;
  if(!bridge?.beginSignIn){setError('اتصال ورود امن از میزبان این صفحه در دسترس نیست. پس از برقراری اتصال، دوباره تلاش کنید.');return}
  setBusy(true);setError('');
  try{
   await bridge.beginSignIn();
   window.location.reload();
  }catch{
   setError('شروع ورود امن ناموفق بود. وضعیت اتصال را بررسی و دوباره تلاش کنید.');
  }finally{setBusy(false)}
 }
 if(!open)return null;
 return <div className="session-recovery-backdrop" role="presentation">
  <section className="session-recovery-card" role="status" aria-live="polite" aria-labelledby="session-recovery-title" aria-describedby="session-recovery-description" dir="rtl">
   <h2 id="session-recovery-title">نشست ورود نیاز به بررسی دارد</h2>
   <p id="session-recovery-description">برای ادامه، نشست معتبر ترنم را برقرار کنید. این صفحه رمز یا کد ورود دریافت نمی‌کند.</p>
   {!window.taranomSession?.beginSignIn&&<p className="session-recovery-note">اتصال ورود امن از میزبان صفحه هنوز در دسترس نیست.</p>}
   {error&&<p className="session-recovery-error" role="alert">{error}</p>}
   <div className="session-recovery-actions">
    {window.taranomSession?.beginSignIn&&<button type="button" disabled={busy} onClick={()=>void signIn()}>{busy?'در حال انتقال به ورود…':'ورود امن ترنم'}</button>}
    <button className="secondary" type="button" disabled={busy} onClick={()=>setOpen(false)}>بستن</button>
   </div>
  </section>
 </div>;
}
