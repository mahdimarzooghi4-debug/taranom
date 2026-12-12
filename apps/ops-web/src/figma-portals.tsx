import {SupportDesk} from './support-desk';
import {AdminCenters} from './admin-centers';
import {AdminManagerRequests} from './admin-manager-requests';
import {OperationalReadinessPanel} from './operational-readiness-panel';
import { useEffect, useState, type MouseEvent } from 'react';

type PortalKind = 'admin' | 'institution';
type PortalPage = { key: string; title: string; group: string; icon: string; path: string };
const adminPages: PortalPage[] = [
  {key:'support',title:'پشتیبانی کاربران',group:'مدیریت سامانه',icon:'◌',path:'/admin/support-requests'},
  { key: 'dashboard', title: 'نمای کلی', group: 'مدیریت سامانه', icon: '⌂', path: '/admin' },
  { key: 'users', title: 'اعضا و کاربران', group: 'مدیریت سامانه', icon: '♙', path: '/admin/users' },
  { key: 'centers', title: 'مراکز درمانی', group: 'خدمات درمانی', icon: '▦', path: '/admin/centers' },
  { key: 'manager-requests', title: 'درخواست مدیریت مراکز', group: 'خدمات درمانی', icon: '♙', path: '/admin/center-manager-requests' },
  { key: 'appointments', title: 'نوبت‌ها', group: 'خدمات درمانی', icon: '◷', path: '/admin/appointments' },
  { key: 'prescriptions', title: 'نسخه‌ها', group: 'خدمات درمانی', icon: '▤', path: '/admin/prescriptions' },
  { key: 'finance', title: 'گزارش‌های مالی', group: 'مالی و حمایت', icon: '◈', path: '/admin/finance' },
  { key: 'insurance', title: 'بیمه و پیگیری مطالبات', group: 'بیمه و هماهنگی', icon: '◇', path: '/admin/insurance' },
  { key: 'ai-governance', title: 'حاکمیت هوش مصنوعی', group: 'هوش مصنوعی و مدل', icon: '✦', path: '/admin/ai-governance' },
  { key: 'institutions', title: 'نهادهای حمایتی', group: 'مالی و حمایت', icon: '♧', path: '/admin/support-institutions' },
  { key: 'funds', title: 'صندوق‌های ترنم', group: 'مالی و حمایت', icon: '◉', path: '/admin/funds' },
  { key: 'access', title: 'سطوح دسترسی', group: 'مدیریت سامانه', icon: '⌑', path: '/admin/access' },
];
const institutionPages: PortalPage[] = [
  { key: 'dashboard', title: 'نمای کلی', group: 'مدیریت پرونده‌ها', icon: '⌂', path: '/support-institution' },
  { key: 'beneficiaries', title: 'مددجویان', group: 'مدیریت پرونده‌ها', icon: '♙', path: '/support-institution/beneficiaries' },
  { key: 'programs', title: 'برنامه‌های حمایتی', group: 'مدیریت پرونده‌ها', icon: '▦', path: '/support-institution/programs' },
  { key: 'register', title: 'تعریف مددجو', group: 'مدیریت پرونده‌ها', icon: '+', path: '/support-institution/register-beneficiary' },
  { key: 'case', title: 'گردش کار پرونده', group: 'مدیریت پرونده‌ها', icon: '↗', path: '/support-institution/cases' },
  { key: 'budget', title: 'تخصیص بودجه', group: 'بودجه و پرداخت', icon: '◈', path: '/support-institution/budget' },
  { key: 'payments', title: 'ثبت پرداخت', group: 'بودجه و پرداخت', icon: '↙', path: '/support-institution/payments' },
  { key: 'transactions', title: 'تراکنش‌ها', group: 'بودجه و پرداخت', icon: '≋', path: '/support-institution/transactions' },
  { key: 'reports', title: 'گزارش مالی', group: 'بودجه و پرداخت', icon: '▤', path: '/support-institution/reports' },
  { key: 'taranom-fund', title: 'حمایت صندوق ترنم', group: 'منابع حمایتی', icon: '♥', path: '/support-institution/taranom-fund' },
  { key: 'charity-fund', title: 'صندوق نیکوکاری ترنم', group: 'منابع حمایتی', icon: '♡', path: '/support-institution/charity-fund' },
  { key: 'profile', title: 'مشخصات نهاد', group: 'تنظیمات نهاد', icon: '▧', path: '/support-institution/profile' },
  { key: 'users', title: 'کاربران نهاد', group: 'تنظیمات نهاد', icon: '♧', path: '/support-institution/users' },
  { key: 'edit-profile', title: 'ویرایش مشخصات', group: 'تنظیمات نهاد', icon: '✎', path: '/support-institution/edit-profile' },
  { key: 'invite-user', title: 'دعوت کاربر', group: 'تنظیمات نهاد', icon: '+', path: '/support-institution/invite-user' },
];

function pageKeyFor(kind: PortalKind, path: string) {
  const pages = kind === 'admin' ? adminPages : institutionPages;
  return pages.find((p) => p.path === path) ?? {key:'unknown',title:'صفحه در دسترس نیست',group:'راهنما',icon:'?',path};
}

export function FigmaPortal({ kind }: { kind: PortalKind }) {
  const pages = kind === 'admin' ? adminPages : institutionPages;
  const isAdmin = kind === 'admin';
  const portalTitle = isAdmin ? 'پنل مدیریت ترنم' : 'پنل نهاد حمایتگر';
  const organization = isAdmin ? 'سامانه ترنم' : 'نهاد احراز نشده';
  const [page, setPage] = useState(() => pageKeyFor(kind, window.location.pathname));
  const [mobileMenu, setMobileMenu] = useState(false);
  useEffect(() => {
    const onPop = () => { setPage(pageKeyFor(kind, window.location.pathname)); setMobileMenu(false); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [kind]);
  useEffect(() => { document.title = `ترنم | ${page.title} · ${portalTitle}`; }, [page, portalTitle]);
  function navigate(event: MouseEvent<HTMLAnchorElement>, path: string) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    if (path === window.location.pathname) return;
    if (!pages.some((item) => item.path === path)) {
      window.location.assign(path);
      return;
    }
    window.history.pushState({}, '', path);
    setPage(pageKeyFor(kind, path));
    setMobileMenu(false);
    document.getElementById('figma-portal-title')?.focus();
  }
  const groups = [...new Set(pages.map((item) => item.group))];
  return <div className={`figma-portal${page.key==='support'?' support-connected':''}`} dir="rtl">
    <aside className="figma-sidebar" aria-label={portalTitle}>
      <div className="figma-brand"><img src="/assets/taranom-logo.png" alt="ترنم · اکوسیستم سلامت" /></div>
      <div className="figma-organization"><span className="figma-organization-mark">{isAdmin ? 'ت' : 'م'}</span><span><small>{isAdmin ? 'محیط مدیریت' : 'دامنه نهاد'}</small><strong>{organization}</strong></span><i aria-hidden="true">⌄</i></div>
      <button className="figma-mobile-menu" type="button" aria-expanded={mobileMenu} onClick={() => setMobileMenu(!mobileMenu)}>{mobileMenu ? 'بستن منو' : 'فهرست پنل'} <span aria-hidden="true">☰</span></button>
      <nav className={mobileMenu ? 'figma-nav is-open' : 'figma-nav'} aria-label="صفحه‌های پنل">
        {groups.map((group) => <section className="figma-nav-group" key={group}><h2>{group}</h2>{pages.filter((item) => item.group === group).map((item) => <a key={item.key} href={item.path} className={item.key === page.key ? 'active' : ''} aria-current={item.key === page.key ? 'page' : undefined} onClick={(event) => navigate(event, item.path)}><span aria-hidden="true">{item.icon}</span>{item.title}<b aria-hidden="true">‹</b></a>)}</section>)}
      </nav>
      <div className="figma-sidebar-footer"><strong>{['support','centers','manager-requests'].includes(page.key)?'دسترسی از مجوز جاری':'دسترسی تأیید نشده'}</strong><span>{['support','centers','manager-requests'].includes(page.key)?'دسترسی و ثبت با مجوز مرکزی حساب':'وضعیت عملیاتی از مرجع معتبر دریافت نشده است.'}</span></div>
    </aside>
    <div className="figma-workspace">
      <header className="figma-topbar"><div className="figma-crumb">ترنم <span>›</span> {portalTitle} <span>›</span> {page.title}</div><div className="figma-topbar-user">{page.key==='support'?'پشتیبانی کاربران':page.key==='centers'?'مدیریت مراکز':page.key==='manager-requests'?'بررسی درخواست‌های مدیریت':'اتصال عملیاتی در انتظار تکمیل'}<span className="figma-user-avatar">•</span></div></header>
      <main className="figma-main"><div className="figma-page-heading"><div><p>{portalTitle} / {page.group}</p><h1 id="figma-portal-title" tabIndex={-1}>{page.title}</h1><span>{page.key==='support'?'رسیدگی به درخواست‌های ثبت‌شده':page.key==='centers'?'تعریف مراکز صرفاً توسط ادمین · فاقد تأیید صلاحیت و انتشار':page.key==='manager-requests'?'بررسی انسانی درخواست‌ها · بدون صدور خودکار مجوز مرکز':'اطلاعات قابل تأیید نیست · اتصال عملیاتی هنوز برقرار نیست'}</span></div>{!['support','centers','manager-requests'].includes(page.key)&&<button type="button" disabled>عملیات در انتظار اتصال</button>}</div>
        <PortalContent kind={kind} page={page} navigate={navigate} />
      </main>
    </div>
  </div>;
}

function PortalContent({kind,page,navigate}:{kind:PortalKind;page:PortalPage;navigate:(event:MouseEvent<HTMLAnchorElement>,path:string)=>void}){
 if(kind==='admin'&&page.key==='support')return <SupportDesk/>;
 if(kind==='admin'&&page.key==='centers')return <AdminCenters/>;
 if(kind==='admin'&&page.key==='manager-requests')return <AdminManagerRequests/>;
 return <OperationalReadinessPanel kind={kind} pageKey={page.key} title={page.title} navigate={navigate}/>;
}
