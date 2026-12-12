import {test,expect,type Page} from '@playwright/test';

async function login(page:Page){
 await page.addInitScript(()=>{window.taranomSession={getAccessToken:()=> 'scoped-center-test-token'}});
}
test('authorized center manager saves and reloads an unverified center draft',async({page})=>{
 await login(page);
 let revision=0,displayName='',city='',updates=0;
 await page.route('**/api/v1/**',route=>{
  const req=route.request(),path=new URL(req.url()).pathname;
  expect(req.headers().authorization).toBe('Bearer scoped-center-test-token');
  if(path.endsWith('/center-directory-draft-scopes'))return route.fulfill({json:{scopes:[{capability:'CenterAccessGrantsManage',scopeRef:'center-abc'}]}});
  if(path.endsWith('/directory-draft')&&req.method()==='GET')return route.fulfill({json:{centerRef:'center-abc',profile:{revision,displayName,city},verificationState:'UNVERIFIED_DRAFT'}});
  if(path.endsWith('/directory-draft')&&req.method()==='PUT'){
   const input=req.postDataJSON();expect(input.expectedRevision).toBe(revision);
   expect(input.requestId).toMatch(/^[a-f0-9-]{36}$/);
   revision++;displayName=input.displayName;city=input.city;updates++;
   return route.fulfill({json:{outcome:'Applied',revision,verificationState:'UNVERIFIED_DRAFT'}});
  }
  return route.fulfill({status:404});
 });
 await page.goto('/center-portal/profile');
 await expect(page.getByText('مرجع مرکز:')).toBeVisible();
 await page.getByLabel('نام اعلامی مرکز').fill('مرکز آزمایشی');
 await page.getByLabel('شهر اعلامی').fill('شیراز');
 await page.getByRole('button',{name:'ثبت پیش‌نویس با کنترل نسخه'}).click();
 await expect.poll(()=>updates).toBe(1);
 await expect(page.getByLabel('نام اعلامی مرکز')).toHaveValue('مرکز آزمایشی');
 await expect(page.getByText('نسخه فعلی: ۱')).toBeVisible();
 await expect(page.getByText('اطلاعات اعلامی با رسید ثبت شد؛ هویت و صلاحیت همچنان تأیید نشده‌اند.')).toBeVisible();
 await expect(page.getByText('تأیید صلاحیت پزشکی')).toHaveCount(0);
 expect(await page.evaluate(()=>Object.keys(localStorage).length+Object.keys(sessionStorage).length)).toBe(0);
});

test('roster scope can create and edit only draft doctors',async({page})=>{
 await login(page);
 let doc:null|{doctorRef:string;revision:number;displayName:string;specialty:string;verificationState:string}=null;
 let writes=0;
 await page.route('**/api/v1/**',route=>{
  const req=route.request(),path=new URL(req.url()).pathname;
  if(path.endsWith('/center-directory-draft-scopes'))return route.fulfill({json:{scopes:[{capability:'CenterRosterManage',scopeRef:'center-roster'}]}});
  if(path.endsWith('/doctor-drafts')&&req.method()==='GET')return route.fulfill({json:{centerRef:'center-roster',doctors:doc?[doc]:[],nextAfter:null}});
  if(path.endsWith('/doctor-drafts/doctor-one')&&req.method()==='PUT'){
   const command=req.postDataJSON();expect(command.expectedRevision).toBe(doc?.revision??0);
   doc={doctorRef:'doctor-one',revision:(doc?.revision??0)+1,displayName:command.displayName,specialty:command.specialty,verificationState:'UNVERIFIED_DRAFT'};
   writes++;return route.fulfill({json:{outcome:'Applied',revision:doc.revision,verificationState:'UNVERIFIED_DRAFT'}});
  }
  return route.fulfill({status:404});
 });
 await page.goto('/center-portal/doctors');
 await page.getByLabel('شناسه مرجع پزشک در مرکز').fill('doctor-one');
 await page.getByLabel('نام اعلامی پزشک').fill('پزشک معرفی‌شده');
 await page.getByLabel('تخصص اعلامی').fill('تخصص اعلام‌شده');
 await page.getByRole('button',{name:'ثبت پیش‌نویس با کنترل نسخه'}).click();
 await expect.poll(()=>writes).toBe(1);
 await expect(page.getByRole('cell',{name:'doctor-one'})).toBeVisible();
 await expect(page.getByRole('cell',{name:'تأییدنشده'})).toBeVisible();
 await page.getByRole('button',{name:'ویرایش پیش‌نویس'}).click();
 await expect(page.getByLabel('شناسه مرجع پزشک در مرکز')).toBeDisabled();
 await page.getByLabel('تخصص اعلامی').fill('تخصص ویرایش‌شده');
 await page.getByRole('button',{name:'ثبت پیش‌نویس با کنترل نسخه'}).click();
 await expect.poll(()=>writes).toBe(2);
 await expect(page.getByRole('cell',{name:'تخصص ویرایش‌شده'})).toBeVisible();
});
test('missing current grant shows no draft content or writable form',async({page})=>{
 await login(page);
 let otherCalls=0;
 await page.route('**/api/v1/**',route=>{
  if(route.request().url().includes('center-directory-draft-scopes'))return route.fulfill({json:{scopes:[]}});
  otherCalls++;return route.fulfill({status:403});
 });
 await page.goto('/center-portal/doctors');
 await expect(page.getByText('مجوز فعال برای این بخش در دسترس نیست.')).toBeVisible();
 await expect(page.getByRole('button',{name:'ثبت پیش‌نویس با کنترل نسخه'})).toHaveCount(0);
 expect(otherCalls).toBe(0);
});

test('late doctor page from a previous center is ignored after switching scope',async({page})=>{
 await login(page);
 let releaseOld!:()=>void;
 const delayedOldPage=new Promise<void>(resolve=>{releaseOld=resolve});
 await page.route('**/api/v1/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  if(path.endsWith('/center-directory-draft-scopes'))return route.fulfill({json:{scopes:[
   {capability:'CenterRosterManage',scopeRef:'center-a'},
   {capability:'CenterRosterManage',scopeRef:'center-b'}]}});
  if(path.endsWith('/doctor-drafts')&&request.method()==='GET'){
   const center=path.split('/')[4];
   if(center==='center-a'&&url.searchParams.has('after')){
    await delayedOldPage;
    return route.fulfill({json:{centerRef:'center-a',doctors:[{
     doctorRef:'late-old-page',revision:1,displayName:'پزشک مرکز قبلی',
     specialty:'تخصص اعلامی',verificationState:'UNVERIFIED_DRAFT'}],nextAfter:null}});
   }
   if(center==='center-a')return route.fulfill({json:{centerRef:'center-a',doctors:[{
    doctorRef:'first-old-page',revision:1,displayName:'پزشک اول',
    specialty:'تخصص اعلامی',verificationState:'UNVERIFIED_DRAFT'}],nextAfter:'first-old-page'}});
   if(center==='center-b')return route.fulfill({json:{centerRef:'center-b',doctors:[{
    doctorRef:'current-center-doctor',revision:1,displayName:'پزشک مرکز جاری',
    specialty:'تخصص اعلامی',verificationState:'UNVERIFIED_DRAFT'}],nextAfter:null}});
  }
  return route.fulfill({status:404});
 });
 await page.goto('/center-portal/doctors');
 await page.getByLabel('مرکز دارای مجوز').selectOption('center-a');
 await expect(page.getByRole('cell',{name:'first-old-page'})).toBeVisible();
 await page.getByRole('button',{name:'صفحه بعد فهرست'}).click();
 await page.getByLabel('مرکز دارای مجوز').selectOption('center-b');
 await expect(page.getByRole('cell',{name:'current-center-doctor'})).toBeVisible();
 releaseOld();
 await expect(page.getByRole('cell',{name:'late-old-page'})).toHaveCount(0);
});

test('deterministic stale revision response blocks resubmission until re-read',async({page})=>{
 await login(page);
 let puts=0,reads=0;
 await page.route('**/api/v1/**',route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(path.endsWith('/center-directory-draft-scopes'))return route.fulfill({json:{scopes:[{capability:'CenterAccessGrantsManage',scopeRef:'center-stale'}]}});
  if(path.endsWith('/directory-draft')&&request.method()==='GET'){
   reads++;return route.fulfill({json:{centerRef:'center-stale',profile:{revision:reads>1?1:0,displayName:reads>1?'مرکز نسخه جدید':'',city:reads>1?'قم':''},verificationState:'UNVERIFIED_DRAFT'}});
  }
  if(path.endsWith('/directory-draft')&&request.method()==='PUT'){puts++;return route.fulfill({status:409,json:{code:'DIRECTORY_DRAFT_STALE_REVISION'}})}
  return route.fulfill({status:404});
 });
 await page.goto('/center-portal/profile');
 await page.getByLabel('نام اعلامی مرکز').fill('نام قدیمی');
 await page.getByLabel('شهر اعلامی').fill('تهران');
 await page.getByRole('button',{name:'ثبت پیش‌نویس با کنترل نسخه'}).click();
 await expect(page.getByRole('alert')).toContainText('اطلاعات برنامه تغییر کرده');
 await expect(page.getByRole('button',{name:'ثبت پیش‌نویس با کنترل نسخه'})).toHaveCount(0);
 await page.getByRole('button',{name:'بازخوانی از پایگاه داده'}).click();
 await expect(page.getByLabel('نام اعلامی مرکز')).toHaveValue('مرکز نسخه جدید');
 expect(puts).toBe(1);
});

test('uncertain save is not automatically repeated',async({page})=>{
 await login(page);
 let puts=0;
 await page.route('**/api/v1/**',route=>{
  const req=route.request(),path=new URL(req.url()).pathname;
  if(path.endsWith('/center-directory-draft-scopes'))return route.fulfill({json:{scopes:[{capability:'CenterAccessGrantsManage',scopeRef:'center-uncertain'}]}});
  if(path.endsWith('/directory-draft')&&req.method()==='GET')return route.fulfill({json:{centerRef:'center-uncertain',profile:{revision:0,displayName:'',city:''},verificationState:'UNVERIFIED_DRAFT'}});
  if(path.endsWith('/directory-draft')&&req.method()==='PUT'){puts++;return route.abort('failed')}
  return route.fulfill({status:404});
 });
 await page.goto('/center-portal/profile');
 await page.getByLabel('نام اعلامی مرکز').fill('مرکز تست');
 await page.getByLabel('شهر اعلامی').fill('یزد');
 await page.getByRole('button',{name:'ثبت پیش‌نویس با کنترل نسخه'}).click();
 await expect(page.getByRole('alert')).toContainText('نتیجه ذخیره نامطمئن');
 expect(puts).toBe(1);
 await expect(page.getByRole('button',{name:'ثبت پیش‌نویس با کنترل نسخه'})).toBeDisabled();
});

test('department workspace creates and renames a draft then assigns and ends a doctor relation',async({page})=>{
 await login(page);
 const center='center-departments',doctor='doctor-a',marker='UNVERIFIED_DRAFT';
 let dept:{departmentRef:string;revision:number;displayName:string;verificationState:string}|null=null;
 let link:{departmentRef:string;revision:number;assigned:boolean;verificationState:string}|null=null;
 let writes=0;
 await page.route('**/api/v1/**',r=>{
  const req=r.request(),path=new URL(req.url()).pathname,root='/api/v1/centers/'+center;
  expect(req.headers().authorization).toBe('Bearer scoped-center-test-token');
  if(path.endsWith('/center-directory-draft-scopes'))return r.fulfill({json:{scopes:[{capability:'CenterRosterManage',scopeRef:center}]}});
  if(path===root+'/doctor-drafts')return r.fulfill({json:{centerRef:center,doctors:[{doctorRef:doctor,revision:1,displayName:'پزشک آزمایشی',specialty:'تخصص',verificationState:marker}],nextAfter:null}});
  if(path===root+'/department-drafts'&&req.method()==='GET')return r.fulfill({json:{centerRef:center,departments:dept?[dept]:[],nextAfter:null}});
  if(path===root+'/doctor-drafts/'+doctor+'/department-drafts'&&req.method()==='GET')return r.fulfill({json:{centerRef:center,doctorRef:doctor,departments:link?[link]:[],nextAfter:null}});
  if(path.startsWith(root+'/department-drafts/')&&req.method()==='PUT'){
   const cmd=req.postDataJSON(),target=path.split('/').pop()!;
   expect(Object.keys(cmd).sort()).toEqual(['displayName','expectedRevision','requestId']);
   expect(cmd.expectedRevision).toBe(dept?.revision??0);
   if(dept)expect(target).toBe(dept.departmentRef);
   dept={departmentRef:target,revision:cmd.expectedRevision+1,displayName:cmd.displayName,verificationState:marker};writes++;
   return r.fulfill({json:{outcome:'Applied',revision:dept.revision,verificationState:marker}});
  }
  if(dept&&path===root+'/doctor-drafts/'+doctor+'/department-drafts/'+dept.departmentRef&&req.method()==='PUT'){
   const cmd=req.postDataJSON();expect(Object.keys(cmd).sort()).toEqual(['assigned','expectedRevision','requestId']);
   expect(cmd.expectedRevision).toBe(link?.revision??0);expect(cmd.assigned).toBe(!link?.assigned);
   link={departmentRef:dept.departmentRef,revision:cmd.expectedRevision+1,assigned:cmd.assigned,verificationState:marker};writes++;
   return r.fulfill({json:{outcome:'Applied',revision:link.revision,verificationState:marker}});
  }
  return r.fulfill({status:404});
 });
 await page.goto('/center-portal/doctors');
 await page.getByRole('link',{name:'مدیریت بخش‌های مرکز'}).click();
 const sections=page.getByRole('region',{name:'بخش‌های اعلامی مرکز'});
 await sections.getByLabel('نام اعلامی بخش').fill('بخش آزمایشی');
 await sections.getByRole('button',{name:'ثبت بخش جدید'}).click();
 await sections.getByRole('button',{name:'ویرایش بخش بخش آزمایشی'}).click();
 await sections.getByLabel('نام اعلامی بخش').fill('بخش ویرایش‌شده');
 await sections.getByRole('button',{name:'ذخیره ویرایش بخش'}).click();
 await expect(sections.getByRole('button',{name:'ویرایش بخش بخش ویرایش‌شده'})).toBeVisible();
 const relations=page.getByRole('region',{name:'انتساب پزشک به بخش'});
 await relations.getByLabel('پزشک اعلامی').selectOption(doctor);
 await relations.getByLabel('بخش برای انتساب').selectOption({label:'بخش ویرایش‌شده'});
 await relations.getByRole('button',{name:'ثبت انتساب اعلامی'}).click();
 await expect(relations.getByRole('list',{name:'ارتباط‌های اعلامی'})).toContainText('انتساب اعلامی · نسخه 1');
 await relations.getByLabel('بخش برای انتساب').selectOption({label:'بخش ویرایش‌شده'});
 await relations.getByRole('button',{name:'پایان ارتباط اعلامی'}).click();
 await expect(relations.getByRole('list',{name:'ارتباط‌های اعلامی'})).toContainText('ارتباط پایان یافته · نسخه 2');
 expect(writes).toBe(4);
 await page.reload();await relations.getByLabel('پزشک اعلامی').selectOption(doctor);
 await expect(relations.getByRole('list',{name:'ارتباط‌های اعلامی'})).toContainText('ارتباط پایان یافته');
 expect(writes).toBe(4);
 expect(await page.evaluate(()=>Object.keys(localStorage).length+Object.keys(sessionStorage).length)).toBe(0);
});

test('department workspace denies unscoped users and clears malformed or revoked reads',async({page})=>{
 await login(page);let allow=false,malformed=true,requests=0;
 await page.route('**/api/v1/**',r=>{
  const path=new URL(r.request().url()).pathname;
  if(path.endsWith('/center-directory-draft-scopes'))return r.fulfill({json:{scopes:allow?[{capability:'CenterRosterManage',scopeRef:'center-own'}]:[{capability:'CenterAccessGrantsManage',scopeRef:'center-own'}]}});
  requests++;
  if(path.endsWith('/doctor-drafts'))return r.fulfill({json:{centerRef:'center-own',doctors:[],nextAfter:null}});
  if(path.endsWith('/department-drafts'))return malformed?r.fulfill({json:{centerRef:'center-foreign',departments:[{departmentRef:'foreign',revision:1,displayName:'بخش محرمانه دیگر',verificationState:'UNVERIFIED_DRAFT'}],nextAfter:null}}):r.fulfill({status:403});
  return r.fulfill({status:404});
 });
 await page.goto('/center-portal/departments?centerRef=center-foreign');
 await expect(page.getByText('مجوز فعال برای مدیریت بخش‌ها وجود ندارد.')).toBeVisible();expect(requests).toBe(0);
 allow=true;await page.getByRole('button',{name:'بازخوانی مجوزها'}).click();
 await expect(page.getByRole('alert')).toContainText('معتبر نیست');
 await expect(page.getByText('بخش محرمانه دیگر')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'ثبت بخش جدید'})).toHaveCount(0);
 malformed=false;await page.getByRole('button',{name:'بازخوانی ساختار مرکز'}).click();
 await expect(page.getByRole('alert')).toContainText('دسترسی فعال ندارید');
 await expect(page.getByRole('button',{name:'ثبت بخش جدید'})).toHaveCount(0);
});

test('department uncertain mutation is not repeated and stale data clears on reload',async({page})=>{
 await login(page);let writes=0,denied=false;
 await page.route('**/api/v1/**',r=>{
  const req=r.request(),path=new URL(req.url()).pathname;
  if(path.endsWith('/center-directory-draft-scopes'))return r.fulfill({json:{scopes:[{capability:'CenterRosterManage',scopeRef:'center-owned'}]}});
  if(req.method()==='PUT'){writes++;return r.abort('failed')}
  if(path.endsWith('/doctor-drafts'))return r.fulfill({json:{centerRef:'center-owned',doctors:[],nextAfter:null}});
  if(path.endsWith('/department-drafts'))return denied?r.fulfill({status:403}):r.fulfill({json:{centerRef:'center-owned',departments:[{departmentRef:'dept',revision:2,displayName:'بخش قبلی',verificationState:'UNVERIFIED_DRAFT'}],nextAfter:null}});
  return r.fulfill({status:404});
 });
 await page.goto('/center-portal/departments');
 await page.getByRole('button',{name:'ویرایش بخش بخش قبلی'}).click();
 await page.getByLabel('نام اعلامی بخش').fill('ویرایش نامطمئن');
 await page.getByRole('button',{name:'ذخیره ویرایش بخش'}).click();
 await expect(page.getByRole('alert')).toContainText('نتیجه ثبت نامطمئن');expect(writes).toBe(1);
 await expect(page.getByText('بخش قبلی',{exact:true})).toHaveCount(0);
 denied=true;await page.getByRole('button',{name:'بازخوانی ساختار مرکز'}).click();
 await expect(page.getByRole('alert')).toContainText('دسترسی فعال ندارید');expect(writes).toBe(1);
});
