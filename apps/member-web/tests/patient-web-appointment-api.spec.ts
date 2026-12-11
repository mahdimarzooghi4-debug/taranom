import {test,expect} from '@playwright/test';
const item={centerRef:'web-center',scheduleRevision:3,bookingRef:'web-booking',memberRef:'web-member',slotRef:'web-slot',startsAt:'2027-11-20T09:00:00Z',state:'Booked'};
test.beforeEach(async({page})=>{await page.addInitScript(()=>{window.taranomSession={getAccessToken:()=> 'synthetic-web-token'}})});
test('web self appointments, actual counts, details and confirmed cancellation',async({page})=>{
 let cancelled=false,posts=0;
 await page.route('**/api/v1/**',route=>{
  const req=route.request();expect(req.headers().authorization).toBe('Bearer synthetic-web-token');
  if(req.method()==='POST'){
   posts++;expect(req.postDataJSON()).toMatchObject({expectedRevision:3});cancelled=true;
   return route.fulfill({json:{outcome:'Applied',revision:4,appointment:{...item,state:2}}});
  }
  expect(new URL(req.url()).pathname).toBe('/api/v1/me/appointments');
  return route.fulfill({json:{appointments:[{...item,state:cancelled?'CancelledByMember':'Booked'}]}});
 });
 await page.goto('/patient-portal/appointments');
 await expect(page.getByText('web-center',{exact:true})).toBeVisible();
 await expect(page.locator('.appointment-stats article').last().locator('strong')).toHaveText('۱');
 await expect(page.getByText('دکتر سارا رضایی',{exact:true})).toHaveCount(0);
 await page.getByText('جزئیات نوبت',{exact:true}).click();await expect(page.getByText('web-booking',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'لغو نوبت',exact:true}).click();expect(posts).toBe(0);
 await page.getByRole('button',{name:'تأیید لغو نوبت',exact:true}).click();
 await expect(page.getByText('لغوشده توسط شما',{exact:true})).toBeVisible();expect(posts).toBe(1);
 await expect(page.locator('.appointment-stats article').last().locator('strong')).toHaveText('۰');
});
test('web denied refresh removes previous account data',async({page})=>{
 let forbidden=false;await page.route('**/api/v1/me/appointments',route=>forbidden?route.fulfill({status:403}):route.fulfill({json:{appointments:[item]}}));
 await page.goto('/patient-portal/appointments');await expect(page.getByText('web-center',{exact:true})).toBeVisible();
 forbidden=true;await page.getByRole('button',{name:'تازه‌سازی نوبت‌ها'}).click();
 await expect(page.getByRole('alert')).toContainText('دسترسی');await expect(page.getByText('web-center',{exact:true})).toHaveCount(0);
 await expect(page.locator('.appointment-stats article').last().locator('strong')).toHaveText('—');
});
test('empty web history does not show demo patient appointments',async({page})=>{
 await page.route('**/api/v1/me/appointments',route=>route.fulfill({json:{appointments:[]}}));await page.goto('/patient-portal/appointments');
 await expect(page.getByText('نوبت آینده‌ای برای شما ثبت نشده است.')).toBeVisible();await expect(page.getByText('دکتر سارا رضایی',{exact:true})).toHaveCount(0);
});
test('malformed cancellation never claims confirmed success',async({page})=>{
 await page.route('**/api/v1/**',route=>route.request().method()==='POST'?route.fulfill({json:{state:'CancelledByMember'}}):route.fulfill({json:{appointments:[item]}}));
 await page.goto('/patient-portal/appointments');await page.getByRole('button',{name:'لغو نوبت',exact:true}).click();await page.getByRole('button',{name:'تأیید لغو نوبت',exact:true}).click();
 await expect(page.getByRole('alert')).toContainText('قابل تأیید نیست');await expect(page.getByText('لغو نوبت ثبت شد.',{exact:true})).toHaveCount(0);
});
test('web 1440px visual review and local assets',async({page})=>{
 await page.setViewportSize({width:1440,height:1080});await page.route('**/api/v1/me/appointments',route=>route.fulfill({json:{appointments:[item]}}));
 await page.goto('/patient-portal/appointments');await expect(page.getByText('web-center',{exact:true})).toBeVisible();await page.evaluate(()=>document.fonts.ready);
 await expect.poll(()=>page.locator('.patient-portal-app img').evaluateAll(images=>images.filter(i=>!(i as HTMLImageElement).complete||!(i as HTMLImageElement).naturalWidth).map(i=>i.getAttribute('src')))).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();await page.screenshot({path:'/tmp/taranom-web-appointments.png',fullPage:true});
});

test('web overview shows only owner data and clears everything after rejected session',async({page})=>{
 let denied=false,partial=false;
 await page.clock.setFixedTime(new Date('2026-12-10T12:00:00Z'));
 await page.route('**/api/v1/**',r=>{
  const req=r.request(),url=new URL(req.url());
  expect(req.method()).toBe('GET');expect(req.headers().authorization).toBe('Bearer synthetic-web-token');expect(url.search).toBe('');
  if(url.pathname.endsWith('/profile'))return denied?r.fulfill({status:401}):r.fulfill({json:{profile:{revision:1,fullName:'عضو آزمایشی وب',birthDate:null,city:'قم'}}});
  if(url.pathname.endsWith('/appointments'))return partial?r.fulfill({status:403}):r.fulfill({json:{appointments:[item,{...item,bookingRef:'past',startsAt:'2000-01-01T10:00:00Z'}]}});
  if(url.pathname.endsWith('/notifications'))return r.fulfill({json:{notifications:[],unreadCount:2,nextBefore:null}});
  return r.fulfill({status:404});
 });
 await page.goto('/patient-portal?subject=foreign');
 await expect(page.getByRole('heading',{name:'سلام، عضو آزمایشی وب'})).toBeVisible();
 await expect(page.getByTestId('web-upcoming')).toHaveText('۱');await expect(page.getByTestId('web-unread')).toHaveText('۲');
 await expect(page.getByText('web-center',{exact:true})).toBeVisible();
 await expect(page.locator('.patient-portal-app')).not.toContainText('نیلوفر');
 await expect(page.locator('.patient-portal-app')).not.toContainText('۲٬۵۰۰٬۰۰۰');
 partial=true;await page.getByRole('button',{name:'تازه‌سازی نمای کلی'}).click();
 await expect(page.getByRole('alert')).toContainText('دریافت نوبت‌های حساب ناموفق بود');await expect(page.getByTestId('web-upcoming')).toHaveText('—');
 denied=true;await page.getByRole('button',{name:'تازه‌سازی نمای کلی'}).click();
 await expect(page.getByRole('alert')).toContainText('نشست ورود معتبر');
 await expect(page.getByRole('heading',{name:'سلام',exact:true})).toBeVisible();
 await expect(page.getByTestId('web-unread')).toHaveText('—');await expect(page.getByText('web-center',{exact:true})).toHaveCount(0);
});
test('web family reads owner invitation drafts with paging and denial clears names',async({page})=>{
 let denied=false;
 const draft={draftRef:'550e8400-e29b-41d4-a716-446655440000',requestId:'550e8400-e29b-41d4-a716-446655440001',method:'ExistingMember',recipientLabel:'همراه آزمایشی',state:'Draft',createdAt:'2026-11-07T09:00:00Z',withdrawnAt:null,latestInvitation:null};
 await page.route('**/api/v1/**',r=>{
  const req=r.request(),url=new URL(req.url());expect(req.method()).toBe('GET');expect(url.pathname).toBe('/api/v1/me/group-invitation-drafts');
  if(denied)return r.fulfill({status:403});
  return r.fulfill({json:{drafts:url.searchParams.has('before')?[]:[draft],nextBefore:url.searchParams.has('before')?null:'1'}});
 });
 await page.goto('/patient-portal/family?subject=other');
 await expect(page.getByText('همراه آزمایشی',{exact:true})).toBeVisible();
 await expect(page.getByText('پذیرش دعوت به معنی فعال شدن عضویت',{exact:false})).toBeVisible();
 await page.getByRole('button',{name:'صفحه بعد پیش‌نویس‌ها'}).click();
 await expect(page.getByText('پیش‌نویسی در این صفحه ثبت نشده است.')).toBeVisible();
 await page.getByRole('button',{name:'صفحه اول پیش‌نویس‌ها'}).click();await expect(page.getByText('همراه آزمایشی',{exact:true})).toBeVisible();
 denied=true;await page.getByRole('button',{name:'بازخوانی پیش‌نویس‌ها'}).click();
 await expect(page.getByRole('alert')).toBeVisible();await expect(page.getByText('همراه آزمایشی',{exact:true})).toHaveCount(0);
});
test('unconnected clinical and financial web pages display unknown rather than sample data',async({page})=>{
 let calls=0;page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))calls++});
 for(const path of ['records','prescriptions','credit','referrals']){
  await page.goto('/patient-portal/'+path);
  await expect(page.getByRole('status')).toBeVisible();
  await expect(page.locator('.patient-portal-app')).not.toContainText(/نیلوفر|RX-TRN|Medicine A|۲٬۵۰۰٬۰۰۰|درمانگاه مهر ترنم/);
 }
 expect(calls).toBe(0);
});
