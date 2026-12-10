import { useEffect, useState, type MouseEvent } from 'react';
import { PatientPortalScreen, type PatientPortalScreenKey } from './patient-portal-screens';
import {PatientWebOverview} from './patient-web-overview';

const base = '/patient-portal';
const pages = [
  { key: 'overview', path: base, label: 'نمای کلی', icon: '⌂', group: 'خدمات درمانی' },
  { key: 'appointments', path: `${base}/appointments`, label: 'نوبت‌های من', icon: '◷', group: 'خدمات درمانی' },
  { key: 'records', path: `${base}/records`, label: 'نسخه و پرونده', icon: '▤', group: 'خدمات درمانی' },
  { key: 'credit', path: `${base}/credit`, label: 'اعتبار درمان', icon: '◉', group: 'خدمات درمانی' },
  { key: 'family', path: `${base}/family`, label: 'اعضای خانواده', icon: '♧', group: 'حساب و همراهان' },
  { key: 'referrals', path: `${base}/referrals`, label: 'ارجاع‌های من', icon: '↗', group: 'حساب و همراهان' },
  { key: 'account', path: `${base}/account`, label: 'حساب کاربری', icon: '◎', group: 'حساب و همراهان' },
] as const;

function pageFromPath(path: string) {
  if(path===base+'/prescriptions')return {...pages[2],key:'prescriptions' as const,path:base+'/prescriptions'};
  return pages.find((page) => page.path === path) ?? pages[0];
}

export function PatientWebPortal() {
  const [page, setPage] = useState(() => pageFromPath(window.location.pathname));
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    const sync = () => { setPage(pageFromPath(window.location.pathname)); setMobileMenu(false); };
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  useEffect(() => { document.title = `ترنم | ${page.label}`; }, [page]);

  function go(event: MouseEvent<HTMLAnchorElement>, href: string) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    if (href === window.location.pathname) return;
    window.history.pushState({}, '', href);
    setPage(pageFromPath(href));
    setMobileMenu(false);
    document.getElementById('patient-portal-title')?.focus();
  }

  return <div className="patient-portal-app" dir="rtl">
    <a className="patient-skip" href="#patient-portal-main">پرش به محتوای اصلی</a>
    <aside className="patient-sidebar" aria-label="پورتال بیمار">
      <div className="patient-sidebar-brand"><img src="/assets/taranom-logo.png" alt="ترنم · اکوسیستم سلامت" /></div>
      <div className="patient-sidebar-account"><span className="patient-avatar">•</span><span><strong>حساب بیمار</strong><small>مشخصات از بخش حساب</small></span><i aria-hidden="true">⌄</i></div>
      <button className="patient-menu-toggle" type="button" aria-expanded={mobileMenu} onClick={() => setMobileMenu(!mobileMenu)}>{mobileMenu ? 'بستن فهرست' : 'منوی پورتال'} <span aria-hidden="true">☰</span></button>
      <nav className={mobileMenu ? 'patient-nav is-open' : 'patient-nav'} aria-label="بخش‌های پورتال">
        {['خدمات درمانی', 'حساب و همراهان'].map((group) => <div className="patient-nav-group" key={group}>
          <h2>{group}</h2>
          {pages.filter((item) => item.group === group).map((item) => <a key={item.key} href={item.path} aria-current={(page.key === item.key || (page.key==='prescriptions'&&item.key==='records')) ? 'page' : undefined} className={(page.key === item.key || (page.key==='prescriptions'&&item.key==='records')) ? 'active' : ''} onClick={(event) => go(event, item.path)}><span aria-hidden="true">{item.icon}</span>{item.label}<b aria-hidden="true">‹</b></a>)}
        </div>)}
      </nav>
      <div className="patient-sidebar-help"><strong>پشتیبانی ترنم</strong><span>راهنمایی دربارهٔ عضویت و خدمات</span><a href="/patient-app/support">ثبت درخواست پشتیبانی</a></div>
      <div className="patient-sidebar-footer">اطلاعات متصل از حساب مجاز دریافت می‌شوند؛ سایر خدمات هنوز آماده نیستند.</div>
    </aside>
    <div className="patient-workspace">
      <header className="patient-topbar"><div className="patient-breadcrumb">ترنم <span>›</span> پورتال بیمار <span>›</span> {page.label}</div><div className="patient-topbar-actions"><a className="patient-notification" href="/patient-app/notifications" aria-label="اعلان‌ها"><img src="/assets/header-bell-dome.svg" alt="" /><img src="/assets/header-bell-clapper.svg" alt="" /></a><span className="patient-user">حساب بیمار</span></div></header>
      <main id="patient-portal-main" className="patient-main">
        {page.key === 'overview' ? <PatientWebOverview/> : <PatientPortalScreen pageKey={page.key as PatientPortalScreenKey} go={go} />}
      </main>
    </div>
  </div>;
}
