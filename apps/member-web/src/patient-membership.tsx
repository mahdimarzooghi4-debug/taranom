import {useEffect,useState} from 'react';
import {AppointmentPage} from './figma-booking';
import {AppointmentApiError,getMyProfile,type MemberProfile} from './taranom-api';
import {MembershipPreparation} from './membership-preparation';
import './patient-membership.css';
export const membershipPaths=['/patient-app/join','/patient-app/verify','/patient-app/membership-method','/patient-app/membership-fee','/patient-app/membership-status'];
const titles=['ورود یا عضویت','تأیید هویت','روش عضویت','حق عضویت','وضعیت بررسی عضویت'];
type Load={kind:'loading'}|{kind:'ready';profile:MemberProfile}|{kind:'error';message:string};
export function PatientMembership(){
 const index=membershipPaths.indexOf(window.location.pathname),title=titles[index]??titles[4];
 const [load,setLoad]=useState<Load>({kind:'loading'}),[attempt,setAttempt]=useState(0);
 useEffect(()=>{document.title='ترنم | '+title},[title]);
 useEffect(()=>{
  const controller=new AbortController();setLoad({kind:'loading'});
  getMyProfile(controller.signal).then(profile=>{if(!controller.signal.aborted)setLoad({kind:'ready',profile})}).catch((e:unknown)=>{
   if(!controller.signal.aborted)setLoad({kind:'error',message:e instanceof AppointmentApiError&&e.status===403?'دسترسی به مشخصات حساب مجاز نیست.':e instanceof Error?e.message:'دریافت اطلاعات حساب ناموفق بود.'});
  });
  return()=>controller.abort();
 },[attempt]);
 const profile=load.kind==='ready'?load.profile:null;
 return <AppointmentPage title={title} subtitle="مراحل آماده‌سازی عضویت ترنم" activeSection="account" backHref="/patient-app/account"><div className="patient-membership-live">
  <nav aria-label="مراحل عضویت">{membershipPaths.slice(2).map((path,i)=><a key={path} href={path} aria-current={index===i+2?'page':undefined}>{titles[i+2]}</a>)}</nav>
  <section aria-label="مشخصات اعلامی حساب" aria-busy={load.kind==='loading'}><h2>مشخصات اعلامی حساب</h2>
   {load.kind==='loading'?<p role="status">در حال دریافت مشخصات…</p>:load.kind==='error'?<p role="alert">{load.message}</p>:profile&&<>
   <dl><dt>نام و نام خانوادگی</dt><dd>{profile.fullName.trim()||'ثبت نشده'}</dd><dt>تاریخ تولد اعلامی</dt><dd>{profile.birthDate?<bdi>{profile.birthDate}</bdi>:'ثبت نشده'}</dd><dt>شهر</dt><dd>{profile.city.trim()||'ثبت نشده'}</dd></dl>
   <a href="/patient-app/complete-profile">تکمیل یا اصلاح مشخصات</a></>}
   <button type="button" disabled={load.kind==='loading'} onClick={()=>{setLoad({kind:'loading'});setAttempt(x=>x+1)}}>تازه‌سازی مشخصات</button><p>مشخصات اعلامی، تأیید هویت یا عضویت رسمی نیست.</p>
  </section>
  {index===4&&profile&&<MembershipPreparation profileRevision={profile.revision}/>}
  <section aria-label="احراز هویت"><h2>احراز هویت</h2><p>در انتظار اتصال مرجع مجاز احراز هویت؛ تأیید شماره همراه یا هویت در این صفحه انجام نمی‌شود.</p><p>در صورت عدم تطابق، اصلاح اطلاعات و احراز مجدد لازم است.</p></section>
  <section aria-label="روش تأمین حق عضویت"><h2>روش تأمین حق عضویت</h2><p>عضویت فردی؛ یا پرداخت حق عضویت توسط معرف، نهاد حمایتی یا سازمان طبق قرارداد معتبر.</p><p>عضویت و کیف پول درمانی متعلق به شخص است؛ پرداخت‌کننده به‌صرف پرداخت صاحب دسترسی درمانی یا اعتبار شخص نمی‌شود.</p><p>پرداخت‌کنندهٔ این حساب: تأیید نشده.</p><a href="/patient-app/group-members">مدیریت دعوت افراد همراه</a></section>
  <section aria-label="پرداخت حق عضویت"><h2>پرداخت حق عضویت</h2><p>مبلغ مصوب و وضعیت پرداخت از مرجع مالی متصل دریافت نشده است.</p><button disabled type="button">پرداخت حق عضویت</button></section>
  <section aria-label="فعال‌سازی رسمی"><h2>فعال‌سازی رسمی</h2><p>وضعیت عضویت رسمی: نامشخص؛ مرجع فعال‌سازی متصل نیست.</p><p>فعال‌سازی مستلزم احراز معتبر هویت، پرداخت تأییدشده و همه شرایط مصوب است.</p><button type="button" disabled>فعال‌سازی عضویت</button></section>
  <section aria-label="دوره انتظار درمان"><h2>دوره انتظار درمان</h2><p>۹۰ روز کامل از فعال‌سازی رسمی محاسبه می‌شود، نه از ساخت حساب یا ثبت مشخصات. تاریخ آغاز و پایان برای این حساب قابل تأیید نیست.</p><p>سپری شدن دوره انتظار به‌تنهایی مجوز مصرف اعتبار نیست.</p></section>
  <a href="/patient-app/support">پیگیری از پشتیبانی ترنم</a>
 </div></AppointmentPage>;
}
