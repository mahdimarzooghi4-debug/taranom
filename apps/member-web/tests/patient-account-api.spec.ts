import {test,expect,type Page} from '@playwright/test';
const profile={revision:2,fullName:'کاربر آزمایشی ترنم',birthDate:'1990-05-12',city:'شیراز'};
async function session(page:Page){await page.addInitScript(()=>{window.taranomSession={getAccessToken:()=> 'synthetic-account-token'}})}
test('account reads owner profile and routes to connected personal details and support',async({page})=>{
 await session(page);await page.route('**/api/v1/me/profile',route=>{expect(route.request().method()).toBe('GET');expect(route.request().headers().authorization).toBe('Bearer synthetic-account-token');expect(new URL(route.request().url()).search).toBe('');return route.fulfill({json:{profile}})});
 await page.goto('/patient-app/account?subject=another-user');await expect(page.getByRole('heading',{name:profile.fullName,exact:true})).toBeVisible();await expect(page.locator('.patient-account')).not.toContainText('نیلوفر رضایی');await expect(page.locator('.patient-account')).not.toContainText('۰۹۱۲');
 await expect(page.getByRole('link',{name:'اطلاعات فردی',exact:true})).toHaveAttribute('href','/patient-app/personal-info');await expect(page.getByRole('link',{name:'پشتیبانی',exact:true})).toHaveAttribute('href','/patient-app/support');await expect(page.getByRole('link',{name:'حساب من',exact:true})).toHaveAttribute('aria-current','page');
 await page.getByRole('link',{name:'اطلاعات فردی',exact:true}).click();await expect(page.getByLabel('نام و نام خانوادگی')).toHaveValue(profile.fullName);
});
test('refresh clears stale name on denied session then recovers with new profile',async({page})=>{
 await session(page);let reads=0;await page.route('**/api/v1/me/profile',route=>{reads++;return reads===2?route.fulfill({status:403,json:{}}):route.fulfill({json:{profile:{...profile,fullName:reads===1?profile.fullName:'نام تازهٔ آزمایشی'}}})});
 await page.goto('/patient-app/account');await expect(page.getByRole('heading',{name:profile.fullName,exact:true})).toBeVisible();await page.getByRole('button',{name:'تازه‌سازی حساب'}).click();await expect(page.getByRole('alert')).toContainText('مجاز نیست');await expect(page.getByRole('heading',{name:profile.fullName,exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'تازه‌سازی حساب'}).click();await expect(page.getByRole('heading',{name:'نام تازهٔ آزمایشی',exact:true})).toBeVisible();
});
test('missing session sends no request and shows no sample patient',async({page})=>{
 let calls=0;page.on('request',r=>{if(r.url().includes('/api/'))calls++});await page.goto('/patient-app/account');await expect(page.getByRole('alert')).toContainText('نشست ورود');expect(calls).toBe(0);await expect(page.locator('.account-summary')).not.toContainText(profile.fullName);await expect(page.getByRole('link',{name:'پشتیبانی',exact:true})).toBeVisible();
});
test('unregistered profile does not imply membership or verified identity',async({page})=>{
 await session(page);await page.route('**/api/v1/me/profile',r=>r.fulfill({json:{profile:{revision:0,fullName:'',city:'',birthDate:null}}}));await page.goto('/patient-app/account');await expect(page.getByRole('heading',{name:'نام ثبت نشده',exact:true})).toBeVisible();await expect(page.getByRole('status')).toContainText('تکمیل نام');await expect(page.locator('.account-membership')).toContainText('در انتظار اتصال');await expect(page.getByRole('button',{name:'خروج از حساب',exact:false})).toBeDisabled();
});
test('invalid profile response cannot be displayed as verified data',async({page})=>{
 await session(page);await page.route('**/api/v1/me/profile',r=>r.fulfill({json:{profile:{fullName:'نام نامعتبر',revision:-1}}}));await page.goto('/patient-app/account');await expect(page.getByRole('alert')).toContainText('معتبر نیست');await expect(page.getByRole('heading',{name:'نام نامعتبر',exact:true})).toHaveCount(0);
});
test('account navigation from preview loads the connected component',async({page})=>{
 await session(page);await page.route('**/api/v1/me/profile',r=>r.fulfill({json:{profile}}));await page.goto('/patient-app');await page.getByRole('navigation',{name:'ناوبری اصلی'}).getByRole('link',{name:/حساب من/}).click();await expect(page).toHaveURL(/\/patient-app\/account$/);await expect(page.getByRole('heading',{name:profile.fullName,exact:true})).toBeVisible();
});
test('account matches 390px Figma slots and local asset geometry',async({page})=>{
 await page.setViewportSize({width:390,height:844});await session(page);await page.route('**/api/v1/me/profile',r=>r.fulfill({json:{profile}}));await page.goto('/patient-app/account');await expect(page.getByRole('heading',{name:profile.fullName,exact:true})).toBeVisible();await page.evaluate(()=>document.fonts.ready);
 for(const [selector,w,h] of [['.appointments-logo',140,63],['.appointments-bell img',22,22],['.account-avatar',58,58],['.appointments-nav img',24,24]] as const){for(const image of await page.locator(selector).all()){expect(await image.evaluate(el=>(el as HTMLImageElement).complete&&(el as HTMLImageElement).naturalWidth>0)).toBe(true);const box=await image.boundingBox();expect(box!.width).toBe(w);expect(box!.height).toBe(h)}}
 const summary=await page.locator('.account-summary').boundingBox();expect(summary!.x).toBe(20);expect(summary!.y).toBe(138);expect(summary!.width).toBe(350);expect(summary!.height).toBe(120);expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);await page.screenshot({path:'/tmp/taranom-account-390.png',fullPage:true});
});

test('connected membership reads owner profile without activation or payment',async({page})=>{
 await session(page);
 await page.route('**/api/v1/**',r=>{expect(r.request().method()).toBe('GET');const url=new URL(r.request().url());expect(url.search).toBe('');expect(r.request().headers().authorization).toBe('Bearer synthetic-account-token');if(url.pathname==='/api/v1/me/membership-preparation')return r.fulfill({json:{currentProfileRevision:profile.revision,draft:null}});expect(url.pathname).toBe('/api/v1/me/profile');return r.fulfill({json:{profile}})});
 await page.goto('/patient-app/account');
 await page.getByRole('link',{name:'مشاهدهٔ مراحل عضویت'}).click();
 await expect(page.getByRole('region',{name:'مشخصات اعلامی حساب'})).toContainText(profile.fullName);
 await page.getByRole('navigation',{name:'مراحل عضویت'}).getByRole('link',{name:'حق عضویت'}).click();
 await expect(page.getByRole('region',{name:'مشخصات اعلامی حساب'})).toContainText(profile.fullName);
 await page.goto('/patient-app/membership-status?paid=true&identity=verified&subject=other&active=true');
 await expect(page.getByRole('region',{name:'مشخصات اعلامی حساب'})).toContainText(profile.fullName);
 await expect(page.getByRole('region',{name:'فعال‌سازی رسمی'})).toContainText('نامشخص');
 await expect(page.getByRole('region',{name:'دوره انتظار درمان'})).toContainText('قابل تأیید نیست');
 await expect(page.getByRole('button',{name:'پرداخت حق عضویت',exact:true})).toBeDisabled();
 await expect(page.getByRole('button',{name:'فعال‌سازی عضویت',exact:true})).toBeDisabled();
 await expect(page.locator('.patient-membership-live')).not.toContainText('نیلوفر رضایی');
 await page.getByRole('link',{name:'تکمیل یا اصلاح مشخصات'}).click();
 await expect(page.getByLabel('نام و نام خانوادگی')).toHaveValue(profile.fullName);
});
test('membership refresh clears private details on denial and empty profile does not activate',async({page})=>{
 await session(page);let state='initial';
 await page.route('**/api/v1/me/profile',r=>state==='denied'?r.fulfill({status:403}):r.fulfill({json:{profile:state==='empty'?{revision:0,fullName:'',birthDate:null,city:''}:profile}}));
 await page.route('**/api/v1/me/membership-preparation',r=>r.fulfill({json:{currentProfileRevision:state==='empty'?0:profile.revision,draft:null}}));
 await page.goto('/patient-app/membership-status');await expect(page.getByRole('region',{name:'مشخصات اعلامی حساب'})).toContainText(profile.fullName);
 state='denied';await page.getByRole('button',{name:'تازه‌سازی مشخصات'}).click();
 await expect(page.getByRole('alert')).toContainText('مجاز نیست');await expect(page.locator('.patient-membership-live')).not.toContainText(profile.fullName);
 state='empty';await page.getByRole('button',{name:'تازه‌سازی مشخصات'}).click();
 await expect(page.getByRole('region',{name:'مشخصات اعلامی حساب'})).toContainText('ثبت نشده');
 await expect(page.getByRole('button',{name:'فعال‌سازی عضویت',exact:true})).toBeDisabled();
});
test('membership without session makes no API call and no sample identity',async({page})=>{
 let calls=0;page.on('request',r=>{if(r.url().includes('/api/'))calls++});
 await page.goto('/patient-app/verify?verified=true');
 await expect(page.getByRole('alert')).toContainText('نشست ورود');expect(calls).toBe(0);
 await expect(page.locator('.patient-membership-live')).not.toContainText('نیلوفر رضایی');
 await expect(page.getByRole('button',{name:'پرداخت حق عضویت',exact:true})).toBeDisabled();
});

test('membership preparation records one owner draft and reconciles lost acknowledgement via exact read',async({page})=>{
 await session(page);
 let saved:{requestId:string;profileRevision:number;createdAt:string}|null=null,posts=0,exactReads=0;
 await page.route('**/api/v1/me/profile',r=>r.fulfill({json:{profile}}));
 await page.route('**/api/v1/me/membership-preparation**',async r=>{
  const req=r.request(),url=new URL(req.url());
  expect(req.headers().authorization).toBe('Bearer synthetic-account-token');
  if(req.method()==='POST'){
   posts++;const cmd=req.postDataJSON();
   expect(Object.keys(cmd).sort()).toEqual(['expectedProfileRevision','requestId']);
   expect(cmd.expectedProfileRevision).toBe(profile.revision);
   saved={requestId:cmd.requestId,profileRevision:cmd.expectedProfileRevision,createdAt:'2026-12-10T12:00:00Z'};
   return r.abort('failed');
  }
  expect(req.method()).toBe('GET');
  if(url.searchParams.has('requestId')){exactReads++;expect(url.searchParams.get('requestId')).toBe(saved?.requestId);}
  return r.fulfill({json:{currentProfileRevision:profile.revision,draft:saved}});
 });
 await page.goto('/patient-app/membership-status');
 const region=page.getByRole('region',{name:'پیش‌نویس درخواست عضویت'});
 await expect(region).toContainText('پیش‌نویسی ثبت نشده است');
 await region.getByRole('button',{name:'ثبت پیش‌نویس درخواست'}).click();
 await expect(region).toContainText('پیش‌نویس برای نسخه فعلی مشخصات ثبت شده است');
 expect(posts).toBe(1);expect(exactReads).toBe(1);
 await expect(region.getByRole('button',{name:'ثبت پیش‌نویس درخواست'})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'فعال‌سازی عضویت',exact:true})).toBeDisabled();
 await page.reload();await expect(region).toContainText('پیش‌نویس برای نسخه فعلی مشخصات ثبت شده است');expect(posts).toBe(1);
});
test('membership preparation retry is explicit and uses the same command after confirmed absence',async({page})=>{
 await session(page);const ids:string[]=[];let exactReads=0;
 await page.route('**/api/v1/me/profile',r=>r.fulfill({json:{profile}}));
 await page.route('**/api/v1/me/membership-preparation**',r=>{
  const req=r.request(),url=new URL(req.url());
  if(req.method()==='POST'){ids.push(req.postDataJSON().requestId);return r.abort('failed')}
  if(url.searchParams.has('requestId')){exactReads++;expect(url.searchParams.get('requestId')).toBe(ids[0]);}
  const draft=ids.length===2?{requestId:ids[0],profileRevision:profile.revision,createdAt:'2026-12-10T12:00:00Z'}:null;
  return r.fulfill({json:{currentProfileRevision:profile.revision,draft}});
 });
 await page.goto('/patient-app/membership-status');
 const region=page.getByRole('region',{name:'پیش‌نویس درخواست عضویت'});
 await region.getByRole('button',{name:'ثبت پیش‌نویس درخواست'}).click();
 await expect(region).toContainText('برای همین شناسه رسیدی یافت نشد');expect(ids).toHaveLength(1);
 await region.getByRole('button',{name:'تلاش مجدد با همان شناسه'}).click();
 await expect(region).toContainText('پیش‌نویس برای نسخه فعلی مشخصات ثبت شده است');
 expect(ids).toHaveLength(2);expect(ids[1]).toBe(ids[0]);expect(exactReads).toBe(2);
});
test('membership preparation fails closed on profile revision mismatch and forged receipt',async({page})=>{
 await session(page);let mismatch=true,posts=0;
 await page.route('**/api/v1/me/profile',r=>r.fulfill({json:{profile}}));
 await page.route('**/api/v1/me/membership-preparation**',r=>{
  const url=new URL(r.request().url());
  if(r.request().method()==='POST'){posts++;return r.fulfill({json:{outcome:'Applied',draft:{requestId:'00000000-0000-0000-0000-000000000001',profileRevision:profile.revision,createdAt:'2026-12-10T12:00:00Z'}}});}
  return r.fulfill({json:{currentProfileRevision:mismatch?profile.revision+1:profile.revision,draft:url.searchParams.has('requestId')?{requestId:'00000000-0000-0000-0000-000000000001',profileRevision:profile.revision,createdAt:'2026-12-10T12:00:00Z'}:null}});
 });
 await page.goto('/patient-app/membership-status');
 const region=page.getByRole('region',{name:'پیش‌نویس درخواست عضویت'});
 await expect(region).toContainText('نسخه مشخصات تغییر کرده است');expect(posts).toBe(0);
 await expect(region.getByRole('button',{name:'ثبت پیش‌نویس درخواست'})).toHaveCount(0);
 mismatch=false;await page.getByRole('button',{name:'تازه‌سازی مشخصات'}).click();
 await region.getByRole('button',{name:'ثبت پیش‌نویس درخواست'}).click();
 await expect(region).toContainText('نتیجه ثبت هنوز قابل تأیید نیست');expect(posts).toBe(1);
 await expect(region.getByRole('button',{name:'تلاش مجدد با همان شناسه'})).toHaveCount(0);
 await expect(region.getByRole('button',{name:'ثبت پیش‌نویس درخواست'})).toHaveCount(0);
});
