import {useEffect} from 'react';
import {AppointmentPage} from './figma-booking';
import './patient-membership.css';

type Section='appointments'|'account'|'record'|'home';
type Destination={title:string;description:string;links:readonly (readonly [string,string])[];section:Section};
const records:Destination={title:'نسخه و پرونده',description:'اتصال به مرجع مجاز پرونده سلامت و نسخه‌نویسی برقرار نشده است. وضعیت سوابق، نسخه‌ها و مدارک این حساب نامشخص است؛ این وضعیت به معنی نبود سابقه یا نسخه نیست.',links:[['سوابق درمان','/patient-app/history'],['نسخه‌ها','/patient-app/records'],['پشتیبانی','/patient-app/support']],section:'record'};
const finance:Destination={title:'اعتبار حمایتی',description:'موجودی اعتبار درمانی، گردش مالی و سهم بیمه از مرجع معتبر قابل دریافت نیست. هیچ موجودی، مبلغ یا تراکنشی فرض نمی‌شود؛ سهم بیمه فقط از مرجع معتبر بیمه‌گر دریافت می‌شود.',links:[['سهم بیمه','/patient-app/insurance'],['سوابق مالی','/patient-app/finance-history'],['پشتیبانی','/patient-app/support']],section:'account'};
const guide:Destination={title:'راهنمای هوشمند سلامت',description:'راهنمای هوشمند هنوز فعال نیست. شرح علائم یا اطلاعات سلامت در این صفحه جمع‌آوری یا پردازش نمی‌شود و هیچ پیشنهاد تخصص، تشخیص یا درمان تولید نشده است.',links:[['نوبت و مرکز درمانی','/patient-app/booking'],['پشتیبانی','/patient-app/support']],section:'home'};
const referrals:Destination={title:'ارجاع‌های من',description:'مرجع معتبر ارجاع هنوز متصل نیست. وضعیت ارجاع‌ها نامشخص است؛ هیچ ارجاع، توصیه درمانی یا مرکز منتخب فرض نمی‌شود.',links:[['نوبت و مرکز درمانی','/patient-app/booking'],['پشتیبانی','/patient-app/support']],section:'record'};
const group:Destination={title:'پیگیری دعوت همراهان',description:'وضعیت دعوت فقط از گردش مجاز حساب قابل مشاهده است. نشانی این صفحه، پارامترهای آن یا پرداخت حق عضویت، پذیرش دعوت، فعال‌شدن عضویت، رضایت یا دسترسی به اطلاعات فرد دیگر را اثبات نمی‌کند.',links:[['مدیریت پیش‌نویس‌های دعوت','/patient-app/group-members'],['پیگیری دعوت‌های ارسالی','/patient-app/invitations-sent'],['سابقهٔ پاسخ به دعوت‌ها','/patient-app/invitation-history']],section:'account'};
const destinations:Record<string,Destination>={
 records,prescription:{...records,title:'جزئیات نسخه'},history:{...records,title:'سوابق درمان'},
 credit:finance,insurance:{...finance,title:'سهم بیمه'},'finance-history':{...finance,title:'سوابق مالی'},
 guide,'guide-result':{...guide,title:'نتیجه راهنمای هوشمند'},
 referrals,'referral-detail':{...referrals,title:'جزئیات ارجاع'},
 privacy:{title:'حریم خصوصی و رضایت‌ها',description:'وضعیت رضایت‌ها و دسترسی‌های این حساب از مرجع معتبر دریافت نشده است. در این صفحه هیچ رضایت، لغو رضایت، مجوز دسترسی یا انتقال داده ثبت نمی‌شود.',links:[['حساب من','/patient-app/account'],['پیگیری از پشتیبانی','/patient-app/support']],section:'account'},
 provider:{title:'پروفایل پزشک',description:'مشخصات و صلاحیت پزشک از رجیستری معتبر قابل دریافت نیست. این صفحه نام پزشک، مرکز، زمان مراجعه یا تأیید صلاحیت را فرض نمی‌کند.',links:[['مشاهدهٔ مراکز و نوبت‌گیری','/patient-app/booking']],section:'appointments'},
 requested:{title:'پیگیری درخواست نوبت',description:'ورود به این نشانی، ثبت درخواست یا تأیید نوبت را اثبات نمی‌کند. وضعیت نوبت ثبت‌شده فقط در فهرست مجاز حساب قابل بررسی است.',links:[['نوبت‌های من','/patient-app/appointments'],['پیگیری درخواست‌ها','/patient-app/request-tracking']],section:'appointments'},
 'request-member':group,'join-pending':group,'review-join':group,'join-accepted':group,'join-declined':group,
};
const unknown:Destination={title:'صفحه در دسترس نیست',description:'این نشانی به یکی از مسیرهای فعال ترنم متصل نیست. هیچ داده‌ای از حساب یا وضعیت درخواست از روی نشانی استنباط نمی‌شود.',links:[['همهٔ خدمات','/patient-app/services'],['حساب من','/patient-app/account']],section:'home'};

// Operational fallback only. Active account routes are handled by main.tsx;
// neither URL status hints nor former design previews are data authorities.
export function PatientMobileApp(){
 const path=window.location.pathname.slice('/patient-app/'.length);
 const destination=Object.prototype.hasOwnProperty.call(destinations,path)?destinations[path]:unknown;
 useEffect(()=>{document.title='ترنم | '+destination.title},[destination.title]);
 return <AppointmentPage title={destination.title} subtitle="وضعیت دسترسی به خدمت" activeSection={destination.section}>
  <div className="patient-membership-live" aria-label="وضعیت خدمت">
   <section aria-label="اطلاعات در دسترس نیست"><h2>اطلاعات قابل تأیید نیست</h2><p role="status">{destination.description}</p></section>
   {path==='privacy'&&<>
    <section><h2>دسترسی درمانی</h2><p>کنترل اشتراک‌گذاری با عضو است و تیم درمانی مجاز فقط در حدود نیاز درمانی و دسترسی مصوب می‌تواند از اطلاعات استفاده کند. جزئیات حقوقی و استثناهای فوریت هنوز تعیین نشده‌اند.</p></section>
    <section><h2>پژوهش و آموزش هوش مصنوعی</h2><p>استفاده ثانویه از داده سلامت به رضایت آگاهانه و مستقل عضو، حفاظت معتبر و مجوز قانونی لازم نیاز دارد. عضویت، پرداخت یا رضایت درمانی جایگزین آن نیست.</p></section>
    <section><h2>اختیار پرداخت‌کننده</h2><p>معرف، نهاد حمایتی یا سازمان صرف پرداخت حق عضویت، صاحب دسترسی به پرونده یا کیف پول عضو نمی‌شود.</p></section>
   </>}
   {(path==='guide'||path==='guide-result')&&<section><h2>حدود راهنمایی</h2><p>تشخیص و درمان در اختیار پزشک مجاز است. در وضعیت اورژانسی از خدمات فوری کمک بگیرید؛ این صفحه سرویس فوریت پزشکی نیست.</p></section>}
   <section><h2>مسیرهای قابل پیگیری</h2><nav aria-label="مسیرهای مرتبط">{destination.links.filter(([,href])=>href!==window.location.pathname).map(([label,href])=><a key={href} href={href}>{label}</a>)}</nav></section>
  </div>
 </AppointmentPage>;
}
