import {useEffect,useState} from 'react';
import {AppointmentApiError,getMyProfile,getMyAppointments,getMyNotifications,type MemberProfile,type MemberAppointment} from './taranom-api';
type View={profile:MemberProfile|null;appointments:MemberAppointment[]|null;unread:number|null;errors:string[]};
const empty:View={profile:null,appointments:null,unread:null,errors:[]};
const count=(n:number|null)=>n===null?'—':n.toLocaleString('fa-IR');
export function PatientWebOverview(){
 const [view,setView]=useState<View>(empty),[loading,setLoading]=useState(true),[refresh,setRefresh]=useState(0),[now,setNow]=useState(0);
 useEffect(()=>{
  const c=new AbortController();
  Promise.allSettled([getMyProfile(c.signal),getMyAppointments(c.signal),getMyNotifications({},c.signal)]).then(([p,a,n])=>{
   if(c.signal.aborted)return;
   if([p,a,n].some(r=>r.status==='rejected'&&r.reason instanceof AppointmentApiError&&r.reason.status===401)){
    setView({...empty,errors:['برای نمایش اطلاعات حساب، نشست ورود معتبر لازم است.']});setLoading(false);return;
   }
   const errors:string[]=[];
   if(p.status==='rejected')errors.push('دریافت مشخصات حساب ناموفق بود.');
   if(a.status==='rejected')errors.push('دریافت نوبت‌های حساب ناموفق بود.');
   if(n.status==='rejected')errors.push('دریافت اعلان‌های حساب ناموفق بود.');
   setNow(Date.now());setView({profile:p.status==='fulfilled'?p.value:null,appointments:a.status==='fulfilled'?a.value.appointments:null,unread:n.status==='fulfilled'?n.value.unreadCount:null,errors});setLoading(false);
  });
  return()=>c.abort();
 },[refresh]);
 const upcoming=view.appointments?.filter(a=>a.state==='Booked'&&Date.parse(a.startsAt)>=now).sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt))??null;
 const next=upcoming?.[0];
 return <section className="patient-dashboard" aria-labelledby="patient-portal-title" aria-busy={loading}>
  <div className="patient-welcome"><span className="patient-welcome-badge">حساب عضو ترنم</span><h1 id="patient-portal-title" tabIndex={-1}>{view.profile?.fullName.trim()?'سلام، '+view.profile.fullName:'سلام'}</h1><p>مشخصات اعلامی حساب و پیگیری خدمات؛ بدون ادعای عضویت فعال</p><a href="/patient-portal/appointments">رفتن به نوبت‌های من</a></div>
  <button type="button" disabled={loading} onClick={()=>{setView(empty);setLoading(true);setRefresh(n=>n+1)}}>تازه‌سازی نمای کلی</button>
  {loading&&<p role="status">در حال دریافت اطلاعات حساب…</p>}
  {view.errors.length>0&&<div role="alert" className="portal-warning">{view.errors.map(e=><p key={e}>{e}</p>)}</div>}
  <section className="patient-dashboard-stats" aria-label="خلاصه وضعیت حساب">
   <article><span>نوبت آینده</span><strong data-testid="web-upcoming">{count(upcoming?.length??null)}</strong><small>از فهرست نوبت‌های حساب</small></article>
   <article><span>اعلان خوانده‌نشده</span><strong data-testid="web-unread">{count(view.unread)}</strong><a href="/patient-app/notifications">مشاهده اعلان‌ها</a></article>
   <article><span>اعتبار حمایتی</span><strong>—</strong><small>منبع مالی هنوز متصل نیست</small></article>
  </section>
  <div className="patient-dashboard-columns"><section className="patient-dashboard-card"><header><h2>نوبت پیش رو</h2><a href="/patient-portal/appointments">همهٔ نوبت‌ها</a></header>
   {next?<div className="patient-next-appointment"><div><strong>مرجع مرکز: <bdi>{next.centerRef}</bdi></strong><time dateTime={next.startsAt}>{new Intl.DateTimeFormat('fa-IR',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tehran'}).format(new Date(next.startsAt))}</time><small>نام پزشک و نشانی مرکز هنوز تأیید نشده است.</small></div></div>:<p>{upcoming===null?'وضعیت نوبت پیش رو در دسترس نیست.':'نوبت آینده‌ای ثبت نشده است.'}</p>}
  </section><section className="patient-dashboard-card patient-shortcuts"><header><h2>دسترسی سریع</h2></header><div className="patient-shortcut-grid">{[
   ['حساب کاربری','/patient-portal/account'],['عضویت','/patient-app/membership-status'],['پیش‌نویس‌های دعوت','/patient-portal/family'],['پشتیبانی','/patient-app/support'],['نوبت‌گیری','/patient-app/booking'],['اعلان‌ها','/patient-app/notifications']
  ].map(([label,href])=><a href={href} key={href}>{label}</a>)}</div></section></div>
 </section>;
}
