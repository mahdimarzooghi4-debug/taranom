import {useEffect,useState} from 'react';
import {PatientProfile} from './patient-profile';
import {PatientWebAppointments} from './patient-web-appointments';
import {getMyGroupDrafts,type GroupDraftPage} from './taranom-api';
import type {MouseEvent} from 'react';

export type PatientPortalScreenKey='appointments'|'records'|'prescriptions'|'credit'|'family'|'referrals'|'account';
type Navigate=(event:MouseEvent<HTMLAnchorElement>,href:string)=>void;
const states={Pending:'منتظر پاسخ',Accepted:'دعوت پذیرفته شده',Declined:'دعوت رد شده',Revoked:'پیوند لغو شده',Expired:'پیوند منقضی شده'};
function FamilyDrafts(){
 const [page,setPage]=useState<GroupDraftPage|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[cursor,setCursor]=useState<string|undefined>(),[refresh,setRefresh]=useState(0);
 useEffect(()=>{
  const c=new AbortController();
  getMyGroupDrafts(cursor?{before:cursor}:{},c.signal).then(result=>{if(!c.signal.aborted)setPage(result)}).catch(e=>{if(!c.signal.aborted){setPage(null);setError(e instanceof Error?e.message:'دریافت پیش‌نویس‌ها ناموفق بود.')}}).finally(()=>{if(!c.signal.aborted)setLoading(false)});
  return()=>c.abort();
 },[cursor,refresh]);
 function load(next?:string){setPage(null);setError('');setLoading(true);setCursor(next);setRefresh(n=>n+1)}
 return <section className="portal-page" aria-labelledby="portal-page-title" aria-busy={loading}>
  <header className="portal-page-heading"><div><h1 id="portal-page-title" tabIndex={-1}>اعضای خانواده و همراهان</h1><p>پیش‌نویس‌های دعوت ثبت‌شده توسط این حساب</p></div><a href="/patient-app/add-member">افزودن پیش‌نویس دعوت</a></header>
  <p className="portal-info-note">پذیرش دعوت به معنی فعال شدن عضویت یا ایجاد دسترسی به اطلاعات درمانی و کیف پول فرد دیگر نیست. اعضای فعال و تعهد پرداخت هنوز از مرجع معتبر قابل دریافت نیستند.</p>
  <button type="button" disabled={loading} onClick={()=>load()}>بازخوانی پیش‌نویس‌ها</button>
  {loading&&<p role="status">در حال دریافت پیش‌نویس‌ها…</p>}{error&&<p role="alert" className="portal-warning">{error}</p>}
  {page&&<section className="portal-list-section"><h2>پیش‌نویس‌های دعوت</h2>{page.drafts.length?<div className="portal-table family-table">{page.drafts.map(d=><div key={d.draftRef}><strong>{d.recipientLabel}</strong><span>{d.state==='Draft'?'پیش‌نویس':'بایگانی‌شده'}</span><small>{d.latestInvitation?states[d.latestInvitation.state]:'پیوند دعوت ثبت نشده'}</small><a href="/patient-app/group-members">مدیریت در حساب من</a></div>)}</div>:<p>پیش‌نویسی در این صفحه ثبت نشده است.</p>}
   {page.nextBefore&&<button type="button" onClick={()=>load(page.nextBefore!)}>صفحه بعد پیش‌نویس‌ها</button>}{cursor&&<button type="button" onClick={()=>load()}>صفحه اول پیش‌نویس‌ها</button>}
  </section>}
  <p><a href="/patient-app/group-members">مدیریت پیش‌نویس‌ها</a> · <a href="/patient-app/invitations-sent">پیگیری دعوت‌های ارسالی</a> · <a href="/patient-app/invitation-history">سابقه پاسخ به دعوت‌ها</a></p>
 </section>;
}
export function PatientPortalScreen({pageKey,go}:{pageKey:PatientPortalScreenKey;go:Navigate}){
 if(pageKey==='appointments')return <PatientWebAppointments/>;
 if(pageKey==='account')return <PatientProfile web/>;
 if(pageKey==='family')return <FamilyDrafts/>;
 if(pageKey==='records'||pageKey==='prescriptions')return <section className="portal-page" aria-labelledby="portal-page-title">
  <header className="portal-page-heading"><div><h1 id="portal-page-title" tabIndex={-1}>نسخه‌ها و پرونده</h1><p>سوابق درمانی و نسخه‌های حساب</p></div></header>
  <div className="portal-tabs"><a className={pageKey==='prescriptions'?'active':''} href="/patient-portal/prescriptions" onClick={e=>go(e,'/patient-portal/prescriptions')}>نسخه‌های من</a><a className={pageKey==='records'?'active':''} href="/patient-portal/records" onClick={e=>go(e,'/patient-portal/records')}>سوابق درمان</a></div>
  <section className="portal-list-section"><h2>{pageKey==='records'?'سوابق درمان':'نسخه‌های ثبت‌شده'}</h2><p role="status" className="portal-info-note">اطلاعات در دسترس نیست؛ اتصال به مرجع مجاز پرونده سلامت و نسخه‌نویسی برقرار نشده است. این وضعیت به معنی نبود سابقه یا نسخه نیست.</p></section>
  <p>دسترسی به پرونده نیازمند اختیار معتبر و کنترل مستقل داده است.</p><a href="/patient-app/support">پیگیری از پشتیبانی</a>
 </section>;
 if(pageKey==='credit')return <section className="portal-page" aria-labelledby="portal-page-title">
  <header className="portal-page-heading"><div><h1 id="portal-page-title" tabIndex={-1}>حمایت درمانی</h1><p>اعتبار درمانی و گردش مالی حساب</p></div></header>
  <section className="wallet-hero"><div><span>اعتبار حمایتی ترنم</span><strong>—</strong><small>موجودی قابل تأیید نیست</small></div></section>
  <section className="portal-list-section"><h2>گردش اعتبار و سهم بیمه</h2><p role="status" className="portal-info-note">منبع مالی و استحقاق بیمه هنوز متصل نیست. هیچ مبلغ، تراکنش، سهم بیمه یا موجودی صفر فرض نمی‌شود.</p></section><a href="/patient-app/support">پیگیری از پشتیبانی</a>
 </section>;
 if(pageKey==='referrals')return <section className="portal-page" aria-labelledby="portal-page-title">
  <header className="portal-page-heading"><div><h1 id="portal-page-title" tabIndex={-1}>ارجاع‌های من</h1><p>پیگیری ارجاع‌های صادرشده توسط مرجع مجاز</p></div></header>
  <section className="portal-list-section"><h2>فهرست ارجاع‌ها</h2><p role="status" className="portal-info-note">مرجع معتبر ارجاع هنوز متصل نیست؛ وضعیت ارجاع‌ها نامشخص است و هیچ ارجاع یا توصیه درمانی فرض نمی‌شود.</p></section><a href="/patient-app/support">پیگیری از پشتیبانی</a>
 </section>;
 return null;
}
