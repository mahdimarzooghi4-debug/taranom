import {test,expect,type Page} from '@playwright/test';

test('AI-GOV-01 readiness link navigates from the admin panel to the synthetic AI lab',async({page})=>{
 await page.goto('/admin/ai-governance');
 const labLink=page.getByRole('link',{name:/آزمایشگاه هوش مصنوعی/});
 await expect(labLink).toBeVisible();
 await labLink.click();
 await expect(page).toHaveURL(/\/operations\/ai-lab$/);
 await expect(page.getByRole('heading',{name:'مدیریت آزمایشی Dataset و نسخه مدل'})).toBeVisible();
 await page.getByRole('link',{name:'بازگشت به حاکمیت هوش مصنوعی'}).click();
 await expect(page).toHaveURL(/\/admin\/ai-governance$/);
 await expect(page.getByRole('link',{name:/آزمایشگاه هوش مصنوعی/})).toBeVisible();
});
type Center={centerRef:string;displayName:string;city:string;recordState:'ADMIN_DEFINED_UNVERIFIED';
 licensed:false;published:false;managerAssigned:false};
async function auth(page:Page){await page.addInitScript(()=>{
 window.taranomSession={getAccessToken:()=> 'taranom-admin-scoped-test-token'};
})}
const c=(centerRef:string,displayName:string,city:string):Center=>({
 centerRef,displayName,city,recordState:'ADMIN_DEFINED_UNVERIFIED',
 licensed:false,published:false,managerAssigned:false
});
test('Figma admin center screen creates only a server-issued unverified reference',async({page})=>{
 await auth(page);let created:Center|null=null,posts=0;
 await page.route('**/api/v1/operations/centers**',route=>{
  const req=route.request(),path=new URL(req.url()).pathname;
  expect(req.headers().authorization).toBe('Bearer taranom-admin-scoped-test-token');
  if(req.method()==='GET'&&path.endsWith('/centers'))return route.fulfill({json:{centers:created?[created]:[],nextAfter:null}});
  if(req.method()==='POST'){posts++;const body=req.postDataJSON();
   expect(body).toEqual({requestId:expect.stringMatching(/^[0-9a-f-]{36}$/),
    displayName:'مرکز تست شمال',city:'رشت'});
   expect(body.centerRef).toBeUndefined();expect(body.licensed).toBeUndefined();
   created=c('center-'+ 'a'.repeat(32),body.displayName,body.city);
   return route.fulfill({json:{outcome:'Applied',...created}});
  }
  return route.fulfill({status:404});
 });
 await page.goto('/admin/centers');
 await expect(page.getByText('مرکزی در این صفحه یافت نشد.')).toBeVisible();
 await page.getByLabel('نام اعلامی مرکز').fill('مرکز تست شمال');
 await page.getByLabel('شهر اعلامی مرکز').fill('رشت');
 await page.getByRole('button',{name:'ایجاد مرکز با شناسه مرجع'}).click();
 await expect(page.getByRole('cell', {name:'center-'+ 'a'.repeat(32), exact:true})).toBeVisible();
 await expect(page.getByRole('cell',{name:'تعریف‌شده؛ تأییدنشده'})).toBeVisible();
 await expect(page.getByRole('cell',{name:'تخصیص داده نشده'})).toBeVisible();
 expect(posts).toBe(1);
 expect(await page.evaluate(()=>Object.keys(localStorage).length+Object.keys(sessionStorage).length)).toBe(0);
});
test('lost creation ACK reconciles with original UUID without another POST',async({page})=>{
 await auth(page);let id='',posts=0,lookups=0;const ref='center-'+ 'b'.repeat(32);
 await page.route('**/api/v1/operations/centers**',route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()==='POST'){posts++;id=req.postDataJSON().requestId;return route.abort('failed')}
  if(url.pathname.includes('/creation-requests/')){lookups++;expect(url.pathname).toContain(id);
   return route.fulfill({json:{outcome:'Observed',centerRef:ref,recordState:'ADMIN_DEFINED_UNVERIFIED'}})}
  return route.fulfill({json:{centers:[],nextAfter:null}});
 });
 await page.goto('/admin/centers');
 await page.getByLabel('نام اعلامی مرکز').fill('مرکز پاسخ نامطمئن');
 await page.getByLabel('شهر اعلامی مرکز').fill('قم');
 await page.getByRole('button',{name:'ایجاد مرکز با شناسه مرجع'}).click();
 await expect(page.getByText('نتیجه ثبت نامطمئن است؛ هیچ درخواست دومی ارسال نمی‌شود.')).toBeVisible();
 await expect(page.getByRole('button',{name:'ایجاد مرکز با شناسه مرجع'})).toHaveCount(0);
 await page.getByRole('button',{name:'بررسی نتیجه ثبت'}).click();
 await expect(page.getByRole('status').filter({hasText:ref})).toBeVisible();
 expect(posts).toBe(1);expect(lookups).toBe(1);
});
test('denied admin does not reveal sample center records or enable writes',async({page})=>{
 await auth(page);let posts=0;
 await page.route('**/api/v1/operations/centers**',route=>{
  if(route.request().method()==='POST')posts++;
  return route.fulfill({status:403,json:{code:'FORBIDDEN'}});
 });
 await page.goto('/admin/centers');
 await expect(page.getByRole('alert')).toContainText('مجوز تعریف مراکز');
 await expect(page.getByText('بیمارستان مهرآفرین')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'ایجاد مرکز با شناسه مرجع'})).toBeDisabled();
 expect(posts).toBe(0);
});
test('without session no privileged API request is sent',async({page})=>{
 let count=0;page.on('request',r=>{if(r.url().includes('/api/v1/'))count++});
 await page.goto('/admin/centers');
 await expect(page.getByRole('alert')).toContainText('نشست ورود');
 expect(count).toBe(0);
});
test('registered centers remain private on mobile and no false publication status appears',async({page})=>{
 await page.setViewportSize({width:390,height:844});await auth(page);
 await page.route('**/api/v1/operations/centers**',route=>route.fulfill({json:{
  centers:[c('center-'+ 'c'.repeat(32),'مرکز نام آزمایشی','شیراز')],nextAfter:null
 }}));
 await page.goto('/admin/centers');
 await expect(page.getByRole('cell',{name:'مرکز نام آزمایشی'})).toBeVisible();
 await expect(page.getByText('تعریف مرکز فقط با مجوز ادمین')).toBeVisible();
 await expect(page.getByText('تأیید صلاحیت انجام شد')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

test('admin financial overview shows exactly six origins, unknown amounts and no private requests',async({page})=>{
 let calls=0;page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))calls++});
 await page.goto('/admin/finance?role=admin&balance=12345678');
 const table=page.getByRole('region',{name:'شش منبع درآمد'}).getByRole('table');
 await expect(table.locator('tbody tr')).toHaveCount(6);
 for(const id of ['REV-01','REV-02','REV-03','REV-04','REV-05','REV-06'])await expect(table.getByText(id,{exact:true})).toBeVisible();
 await expect(table.getByRole('cell',{name:'نامشخص',exact:true})).toHaveCount(6);
 await expect(table.locator('tbody tr').last()).toContainText('شامل حق عضویت');
 await expect(page.getByRole('main')).not.toContainText(/12345678|۲۴۸٬۰۰۰٬۰۰۰|۲۴٬۸۰۰٬۰۰۰٬۰۰۰/);
 await page.getByRole('navigation',{name:'مسیرهای مرتبط'}).getByRole('link',{name:'صندوق‌های ترنم'}).click();
 await expect(page.getByRole('heading',{name:'صندوق‌های ترنم',exact:true})).toBeVisible();
 const fundTable=page.getByRole('region',{name:'فهرست مفهومی صندوق‌ها'}).getByRole('table');
 await expect(fundTable.locator('tbody tr')).toHaveCount(4);
 for(const id of ['FND-01','FND-02','FND-03','FND-04']) await expect(fundTable.getByText(id,{exact:true})).toBeVisible();
 for(const source of ['REV-01','REV-02','REV-03']) await expect(fundTable.getByText(source,{exact:true})).toBeVisible();
 await expect(fundTable.locator('tbody tr').last()).toContainText('نگاشت مصوب ندارد');
 await expect(fundTable.getByRole('cell',{name:'نامشخص',exact:true})).toHaveCount(4);
 await expect(page.getByRole('region',{name:'وضعیت اتصال'})).toContainText('چهار صندوق به معنی چهار کیف پول عضو نیست');
 const readiness=page.getByRole('region',{name:'پیش‌نیازهای اتصال'});
 await expect(readiness.locator('dt')).toHaveCount(16);
 for(const label of ['هویت حقوقی و مجوز','متولی و اختیار امضا','دارایی و ارزش‌گذاری','صورت مالی و رویداد تحقق','سهم ترنم و دورهٔ شناسایی','تسویه و تطبیق']) await expect(readiness.getByText(label,{exact:true})).toBeVisible();
 for(const fund of ['صندوق توسعه درمان','صندوق توسعه سلامت','صندوق درآمد ثابت','صندوق نیکوکاری']) await expect(readiness.getByText(fund,{exact:true})).toBeVisible();
 await expect(readiness).toContainText('مانده و سود قابل تأیید نیست');
 await expect(readiness).toContainText('مانده، بازده و کارمزد قابل تأیید نیست');
 await expect(page.locator('main input, main textarea, main select')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'عملیات در انتظار اتصال'})).toBeDisabled();
 await page.goBack();await expect(table.locator('tbody tr')).toHaveCount(6);
 expect(calls).toBe(0);
});
test('all disconnected admin routes are unknown and no implicit support access on unknown URL',async({page})=>{
 let calls=0;page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))calls++});
 for(const path of ['/admin','/admin/users','/admin/appointments','/admin/prescriptions','/admin/support-institutions','/admin/access','/admin/unknown']){
  await page.goto(path+'?subject=foreign&authorized=true');
  await expect(page.getByRole('region',{name:'وضعیت اتصال'})).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText(/۱۲٬۸۴۰|دکتر سارا رضایی|RX-TRN|بنیاد مهرآفرین/);
  await expect(page.locator('main input, main textarea')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'عملیات در انتظار اتصال'})).toBeDisabled();
 }
 expect(calls).toBe(0);
});
test('institution screens do not infer identity, scope, financial state or consent',async({page})=>{
 await page.setViewportSize({width:390,height:844});let calls=0;
 page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))calls++});
 for(const path of ['', '/beneficiaries','/programs','/register-beneficiary','/cases','/budget','/payments','/transactions','/reports','/taranom-fund','/charity-fund','/profile','/users','/edit-profile','/invite-user','/unknown']){
  await page.goto('/support-institution'+path+'?institution=foreign&authorized=true&balance=12345678');
  await expect(page.getByRole('region',{name:'وضعیت اتصال'})).toBeVisible();
  await expect(page.getByRole('region',{name:'حدود اختیار نهاد'})).toContainText('مالکیت کیف پول فرد');
  await expect(page.locator('.figma-organization')).toContainText('نهاد احراز نشده');
  await expect(page.locator('.figma-portal')).not.toContainText(/بنیاد مهرآفرین|مریم احمدی|CASE-TRN|۸۵۰٬۰۰۰٬۰۰۰|12345678/);
  await expect(page.locator('main input, main textarea, main select')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'عملیات در انتظار اتصال'})).toBeDisabled();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 expect(calls).toBe(0);expect(await page.evaluate(()=>Object.keys(localStorage).length+Object.keys(sessionStorage).length)).toBe(0);
});
