import type {MouseEvent} from 'react';
type Kind='admin'|'institution';
type LinkItem=readonly [string,string];
type Requirement=readonly [string,string];
type Section={description:string;requirements:readonly Requirement[];links?:readonly LinkItem[]};
const six=[
 ['REV-01','سهم ترنم از سود صندوق توسعه درمان'],
 ['REV-02','سهم ترنم از سود صندوق توسعه سلامت'],
 ['REV-03','کش‌بک کارمزد مدیریت صندوق درآمد ثابت'],
 ['REV-04','کارمزد معرفی بیمه تکمیلی'],
 ['REV-05','کارمزد فاکتور بیمارستانی'],
 ['REV-06','درآمد مستقیم ترنم (شامل حق عضویت)']
] as const;
const financialRequirements:Requirement[]=[
 ['مبنای درآمد','شناسایی درآمد تحقق‌یافته، تفکیک اصل سرمایه و سود عضو و سهم ترنم؛ کنترل دوباره‌شماری.'],
 ['سیاست سهم ثابت','نگاشت درصد مصوب هر منبع، دوره و مبنای تخصیص هنوز قرارداد اجرایی ندارد.'],
 ['استحقاق و توزیع','سهم قابل تخصیص به‌طور برابر میان اعضای واجدشرایط؛ تعریف اجرایی جمعیت، دقت و مانده تعیین نشده است.'],
 ['پشتوانه و مسئولیت','احراز متولی وجوه، مجوز، قرارداد، حسابداری، پشتوانه و تسویه مستقیم با ارائه‌دهنده مجاز.']
];
const admin:Record<string,Section>={
 dashboard:{description:'این نما فقط مسیرهای موجود و وضعیت اتصال آن‌ها را نشان می‌دهد. آمار کل سامانه از مرجع مجاز تجمیع نشده است.',requirements:[['اعضا و کاربران','آمار عضویت رسمی در دسترس نیست.'],['مراکز درمانی','فهرست تعریف مراکز از مسیر مجاز رجیستری قابل پیگیری است؛ تعداد سراسری یا تأیید صلاحیت فرض نمی‌شود.'],['نوبت‌ها و نسخه‌ها','گزارش تجمیعی سراسری متصل نیست.'],['مالی و حمایت','هیچ مانده یا شمارنده تأییدشده‌ای دریافت نشده است.']],links:[['تعریف مراکز','/admin/centers'],['درخواست مدیریت مراکز','/admin/center-manager-requests'],['پشتیبانی کاربران','/admin/support-requests'],['گزارش‌های مالی','/admin/finance'],['صندوق‌های ترنم','/admin/funds']]},
 finance:{description:'درآمد شناسایی‌شده، سهم تخصیص‌یافته، موجودی کیف پول و پرداخت‌ها از دفتر مالی مجاز قابل دریافت نیستند. هیچ مبلغ یا نرخ واقعی فرض نمی‌شود.',requirements:financialRequirements,links:[['صندوق‌های ترنم','/admin/funds']]},
 funds:{description:'نمای مفهومی چهار صندوق؛ هویت حقوقی، متولی، دارایی، مانده و مجوز هر صندوق هنوز تأیید نشده است. چهار صندوق به معنی چهار کیف پول عضو نیست.',requirements:[['صندوق توسعه درمان','مانده و سود قابل تأیید نیست.'],['صندوق توسعه سلامت','مانده و سود قابل تأیید نیست.'],['صندوق درآمد ثابت','مانده، بازده و کارمزد قابل تأیید نیست.'],['صندوق نیکوکاری','مانده، منابع و ضوابط مصرف قابل تأیید نیست.'],...financialRequirements],links:[['شش منبع درآمد','/admin/finance']]},
 users:{description:'رجیستری و گزارش سراسری اعضا به مرجع معتبر متصل نیست.',requirements:[['هویت و عضویت','هویت احرازشده، پرداخت معتبر و فعال‌سازی رسمی مستقل از حساب کاربری هستند.']]},
 appointments:{description:'نمای تجمیعی نوبت‌های همه مراکز متصل نیست. مجوز یک مرکز حق خواندن سایر مراکز را ایجاد نمی‌کند.',requirements:[['دامنه گزارش','مرجع مجاز گزارش سراسری و قرارداد کمینه‌سازی داده لازم است.']]},
 prescriptions:{description:'رجیستری نسخه و مجوز خواندن سراسری متصل نیست.',requirements:[['حریم خصوصی','نقش مدیریتی به‌تنهایی مجوز مشاهده پرونده سلامت نیست.']]},
 institutions:{description:'هویت، قرارداد و دامنه نهادهای حمایتگر هنوز از مرجع معتبر دریافت نشده‌اند.',requirements:[['عضویت حمایتی','پرداخت‌کننده بر اساس قرارداد تعیین می‌شود و مالک عضویت و کیف پول شخص نیست.'],['حدود دسترسی','معرفی یا پرداخت اشتراک مجوز دسترسی درمانی ایجاد نمی‌کند.']]},
 access:{description:'نمای سراسری مجوزها متصل نیست؛ هیچ نقش، کاربر یا سطح دسترسی فرض نمی‌شود.',requirements:[['مجوزهای جاری','مسیرهای متصل، مجوز مرکزی و دامنه دقیق را مستقل بررسی می‌کنند.']]},
};
const institution:Record<string,Section>={
 dashboard:{description:'هویت نهاد و گزارش پرونده‌ها از مرجع مجاز دریافت نشده‌اند. تعداد مددجویان، پرونده‌های فعال، بودجه و پرداخت‌ها نامشخص‌اند.',requirements:[['دامنه نهاد','احراز نهاد، قرارداد و مجوز جاری هر کاربر لازم است.'],['پرونده و بودجه','منبع معتبر پرونده، تصمیم حمایت و دفتر مالی لازم است.']],links:[['مددجویان','/support-institution/beneficiaries'],['گردش کار پرونده','/support-institution/cases'],['تخصیص بودجه','/support-institution/budget'],['گزارش مالی','/support-institution/reports']]},
 beneficiaries:{description:'فهرست مددجویان این نهاد قابل دریافت نیست؛ نبود اتصال به معنی نبود مددجو نیست.',requirements:[['دامنه پرونده','هویت نهاد، معرفی معتبر و مجوز دسترسی پرونده لازم است.']],links:[['تعریف مددجو','/support-institution/register-beneficiary']]},
 programs:{description:'برنامه‌های حمایتگر و شرایط آن‌ها از مرجع مصوب دریافت نشده است.',requirements:[['قرارداد برنامه','تعریف برنامه، منابع مجاز و اختیار تصویب باید تعیین شود.']]},
 register:{description:'ثبت مددجو در این صفحه فعال نیست و هیچ داده هویتی جمع‌آوری نمی‌شود.',requirements:[['معرفی معتبر','احراز دامنه نهاد، ارتباط مجاز با فرد و قرارداد معرفی لازم است.']],links:[['مددجویان','/support-institution/beneficiaries']]},
 case:{description:'گردش واقعی پرونده و تصمیم حمایت قابل مشاهده نیست؛ هیچ مرحله‌ای انجام‌شده فرض نمی‌شود.',requirements:[['تصمیم حمایت','پرونده مجاز، مدارک و اختیار تصمیم‌گیر باید مشخص باشد.']],links:[['مددجویان','/support-institution/beneficiaries'],['تخصیص بودجه','/support-institution/budget']]},
 budget:{description:'بودجه، مانده و تخصیص قابل تأیید نیست. فرم ثبت بودجه فعال نیست.',requirements:[['اختیار مالی','منبع بودجه، قرارداد، حدود مسئولیت و اختیار تخصیص لازم است.']],links:[['گزارش مالی','/support-institution/reports']]},
 payments:{description:'ثبت پرداخت فعال نیست؛ هیچ مبلغ یا شناسه پرداختی فرض نمی‌شود.',requirements:[['پرداخت معتبر','پشتوانه مالی، مجوز، قرارداد و مرجع تسویه باید احراز شود.']],links:[['تراکنش‌ها','/support-institution/transactions']]},
 transactions:{description:'گردش تراکنش‌ها و وضعیت تسویه قابل دریافت نیست.',requirements:[['دفتر مالی','مرجع تراکنش‌های مجاز نهاد و تطبیق پرداخت‌ها لازم است.']]},
 reports:{description:'گزارش بودجه، تخصیص، پرداخت و مانده نامشخص است؛ هیچ مبلغ صفر فرض نمی‌شود.',requirements:[['گزارش مجاز','دامنه دقیق نهاد و مرجع مالی قابل حسابرسی لازم است.']]},
 'taranom-fund':{description:'استحقاق یا کمک تأییدشده از صندوق ترنم قابل دریافت نیست.',requirements:[['منبع و استحقاق','قرارداد و قواعد مصرف منبع و مدارک پشتوانه لازم است.']]},
 'charity-fund':{description:'حمایت تأییدشده صندوق نیکوکاری قابل دریافت نیست.',requirements:[['ضوابط حمایت','متولی، منابع، معیار تخصیص و اختیار پرداخت باید تعیین شوند.']]},
 profile:{description:'مشخصات نهاد از مرجع معتبر دریافت نشده است.',requirements:[['هویت نهاد','رجیستری و مدارک قانونی و قرارداد لازم است.']],links:[['ویرایش مشخصات','/support-institution/edit-profile']]},
 users:{description:'کاربران و مجوزهای این نهاد قابل دریافت نیستند.',requirements:[['کنترل دسترسی','هویت جاری، دامنه نهاد و اختیار اعطای مجوز باید احراز شود.']],links:[['دعوت کاربر','/support-institution/invite-user']]},
 'edit-profile':{description:'ویرایش مشخصات نهاد فعال نیست؛ داده‌ای جمع‌آوری نمی‌شود.',requirements:[['اختیار ویرایش','هویت نهاد و اختیار نماینده آن باید احراز شود.']]},
 'invite-user':{description:'دعوت کاربر فعال نیست و هیچ شماره یا نامی جمع‌آوری نمی‌شود.',requirements:[['اختیار دعوت','قرارداد صدور دعوت و مجوزهای محدود به نهاد لازم است.']]},
};
const unknown:Section={description:'نشانی این صفحه به یک مسیر تعریف‌شده متصل نیست؛ هیچ دامنه یا مجوزی از نشانی استنباط نمی‌شود.',requirements:[]};
export function OperationalReadinessPanel({kind,pageKey,title,navigate}:{kind:Kind;pageKey:string;title:string;navigate:(event:MouseEvent<HTMLAnchorElement>,path:string)=>void}){
 const registry=kind==='admin'?admin:institution;
 const section=Object.prototype.hasOwnProperty.call(registry,pageKey)?registry[pageKey]:unknown;
 return <div className="operational-readiness">
  <section className="figma-card" aria-label="وضعیت اتصال"><header><h2>وضعیت اتصال {title}</h2></header><p role="status">{section.description}</p></section>
  {kind==='admin'&&pageKey==='finance'&&<section className="figma-card" aria-label="شش منبع درآمد"><header><h2>شش منبع درآمد مصوب</h2></header>
   <div className="figma-table-wrap"><table><thead><tr><th>کد منبع</th><th>منشأ</th><th>درآمد قابل تأیید</th></tr></thead><tbody>{six.map(([id,label])=><tr key={id}><td><bdi>{id}</bdi></td><td>{label}</td><td>نامشخص</td></tr>)}</tbody></table></div>
   <p>حق عضویت بخشی از منبع ششم است؛ پرداخت اشتراک به‌خودی‌خود افزایش اعتبار عضو نیست. این فهرست گزارش درآمد واقعی یا تأیید نرخ تخصیص نیست.</p>
  </section>}
  {!!section.requirements.length&&<section className="figma-card" aria-label="پیش‌نیازهای اتصال"><header><h2>پیش‌نیازهای اتصال واقعی</h2></header><dl>{section.requirements.map(([label,detail])=><div key={label}><dt>{label}</dt><dd>{detail}</dd></div>)}</dl></section>}
  {kind==='institution'&&<section className="figma-card" aria-label="حدود اختیار نهاد"><h2>حدود اختیار نهاد</h2><p>پرداخت حق عضویت یا معرفی فرد، مالکیت کیف پول فرد و مجوز مشاهده پرونده سلامت او را منتقل نمی‌کند. هیچ دامنه سازمانی، عضویت یا مجوزی از پارامترهای نشانی استنباط نمی‌شود.</p></section>}
  {!!section.links?.length&&<section className="figma-card"><header><h2>مسیرهای مرتبط</h2></header><nav aria-label="مسیرهای مرتبط">{section.links.map(([label,href])=><a href={href} key={href} onClick={e=>navigate(e,href)}>{label}</a>)}</nav></section>}
 </div>;
}
