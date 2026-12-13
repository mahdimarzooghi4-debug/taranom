import {test,expect,type Page} from '@playwright/test';
const center='center-synthetic-1',doctor='doctor-synthetic-1';
const start='2026-11-21T09:00:00Z',end='2026-11-21T09:45:00Z';
const slot=(centerRef=center,slotRef='slot-synthetic-1',revision=4,state:number|string=2)=>({centerRef,slotRef,doctorRef:doctor,startsAt:start,endsAt:end,revision,state,bookingRef:null});
const booking=(centerRef=center,state:number|string=2)=>({centerRef,bookingRef:'booking-synthetic-1',memberRef:'member-synthetic-1',slotRef:'slot-synthetic-1',doctorRef:doctor,startsAt:start,endsAt:end,state,revision:4});
async function login(page:Page){await page.addInitScript(()=>{Object.defineProperty(window,'taranomSession',{value:{getAccessToken:()=> 'synthetic-ci-token'}})})}
async function fillSlot(page:Page){
 await page.getByLabel('مرجع پزشک در سامانه').fill(doctor);
 await page.getByLabel('زمان شروع (UTC)',{exact:true}).fill('2026-11-21T09:00');
 await page.getByLabel('زمان پایان (UTC)',{exact:true}).fill('2026-11-21T09:45');
}
test('FIGMA-CENTER-API: current grants gate live schedule read and revisioned slot mutation',async({page})=>{
 await login(page);const calls:string[]=[];let revision=4;
 let saved:ReturnType<typeof slot>|null=null;
 await page.route('**/api/v1/**',async route=>{
  const req=route.request(),url=new URL(req.url());calls.push(req.method()+' '+url.pathname);
  expect(req.headers().authorization).toBe('Bearer synthetic-ci-token');
  if(url.pathname==='/api/v1/me/appointment-scopes')return route.fulfill({json:{appointmentScopes:[{capability:'CenterAppointmentsManage',scopeRef:center}]}});
  if(url.pathname.endsWith('/appointment-slots')&&req.method()==='GET')return route.fulfill({json:{centerRef:center,revision,slots:saved?[saved]:[]}});
  if(url.pathname.endsWith('/appointments'))return route.fulfill({json:{centerRef:center,revision,appointments:[booking()]}});
  if(url.pathname.endsWith('/appointment-slots')&&req.method()==='POST'){
   const body=req.postDataJSON();expect(body.expectedRevision).toBe(4);expect(body.requestId).toBeTruthy();
   expect(body.startsAt).toBe('2026-11-21T09:00:00.000Z');expect(body.endsAt).toBe('2026-11-21T09:45:00.000Z');
   revision=5;saved=slot(center,body.slotRef,revision,1);
   return route.fulfill({json:{outcome:'Applied',revision,slot:saved,appointment:null}});
  }
  return route.fulfill({status:404});
 });
 await page.goto('/center-portal/schedules');
 await expect(page.getByText('booking-synthetic-1')).toBeVisible();
 await expect(page.getByRole('cell',{name:'لغوشده توسط بیمار'})).toBeVisible();
 await fillSlot(page);
 await page.getByLabel('زمان پایان (UTC)',{exact:true}).fill('2026-11-21T08:30');
 await page.getByRole('button',{name:'ثبت ظرفیت'}).click();
 await expect(page.getByRole('alert')).toContainText('پایان باید بعد از شروع باشد');
 expect(calls.filter(x=>x.startsWith('POST'))).toHaveLength(0);
 await page.getByLabel('زمان پایان (UTC)',{exact:true}).fill('2026-11-21T09:45');
 await page.getByRole('button',{name:'ثبت ظرفیت'}).click();
 await expect(page.getByText('رسید ثبت ظرفیت داخلی دریافت شد.')).toBeVisible();
 await expect(page.getByRole('cell',{name:'باز',exact:true})).toBeVisible();
 expect(calls.filter(x=>x.endsWith('POST /api/v1/centers/'+center+'/appointment-slots'))).toHaveLength(1);
 expect(await page.evaluate(()=>Object.keys(localStorage).length+Object.keys(sessionStorage).length)).toBe(0);
});
test('mismatched revisions or foreign row fail closed; denied refresh clears prior records',async({page})=>{
 await login(page);let state='mismatch',writes=0;
 await page.route('**/api/v1/**',r=>{
  const req=r.request(),path=new URL(req.url()).pathname;
  if(path.endsWith('/appointment-scopes'))return r.fulfill({json:{appointmentScopes:[{capability:'CenterAppointmentsManage',scopeRef:center}]}});
  if(req.method()==='POST'){writes++;return r.fulfill({status:500})}
  if(path.endsWith('/appointment-slots'))return r.fulfill({json:{centerRef:center,revision:4,slots:[slot(state==='foreign'?'foreign-center':center)]}});
  if(path.endsWith('/appointments'))return state==='denied'?r.fulfill({status:403}):r.fulfill({json:{centerRef:center,revision:state==='mismatch'?5:4,appointments:[booking()]}});
  return r.fulfill({status:404});
 });
 await page.goto('/center-portal/schedules?centerRef=foreign-center');
 await expect(page.getByRole('alert')).toContainText('نسخه برنامه و نوبت‌ها یکسان نیست');
 await expect(page.getByRole('button',{name:'ثبت ظرفیت'})).toHaveCount(0);
 state='foreign';await page.getByRole('button',{name:'بازخوانی برنامه مرکز'}).click();
 await expect(page.getByRole('alert')).toContainText('پاسخ برنامه مرکز معتبر نیست');
 state='ready';await page.getByRole('button',{name:'بازخوانی برنامه مرکز'}).click();
 await expect(page.getByText('booking-synthetic-1')).toBeVisible();
 state='denied';await page.getByRole('button',{name:'بازخوانی برنامه مرکز'}).click();
 await expect(page.getByRole('alert')).toContainText('دسترسی فعال ندارید');
 await expect(page.getByText('booking-synthetic-1')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'ثبت ظرفیت'})).toHaveCount(0);
 expect(writes).toBe(0);
});
test('malformed mutation receipt is never confirmed and no write is automatically repeated',async({page})=>{
 await login(page);let writes=0;
 await page.route('**/api/v1/**',r=>{
  const req=r.request(),path=new URL(req.url()).pathname;
  if(path.endsWith('/appointment-scopes'))return r.fulfill({json:{appointmentScopes:[{capability:'CenterAppointmentsManage',scopeRef:center}]}});
  if(req.method()==='POST'){writes++;return r.fulfill({json:{outcome:'Applied',revision:5,slot:slot('foreign-center','foreign-slot',5,1),appointment:null}})}
  if(path.endsWith('/appointment-slots'))return r.fulfill({json:{centerRef:center,revision:4,slots:[]}});
  if(path.endsWith('/appointments'))return r.fulfill({json:{centerRef:center,revision:4,appointments:[]}});
  return r.fulfill({status:404});
 });
 await page.goto('/center-portal/schedules');await fillSlot(page);
 await page.getByRole('button',{name:'ثبت ظرفیت'}).click();
 await expect(page.getByRole('alert')).toContainText('رسید ثبت ظرفیت معتبر نیست');
 await expect(page.getByText('رسید ثبت ظرفیت داخلی دریافت شد.')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'ثبت ظرفیت'})).toHaveCount(0);
 await page.getByRole('button',{name:'بازخوانی برنامه مرکز'}).click();
 await expect(page.getByRole('button',{name:'ثبت ظرفیت'})).toBeEnabled();expect(writes).toBe(1);
});
test('multiple authorized centers require explicit selection and delayed prior scope is ignored',async({page})=>{
 await login(page);let release!:()=>void;const hold=new Promise<void>(resolve=>{release=resolve});let reads=0;
 await page.route('**/api/v1/**',async r=>{
  const path=new URL(r.request().url()).pathname;
  if(path.endsWith('/appointment-scopes'))return r.fulfill({json:{appointmentScopes:[{capability:'CenterAppointmentsManage',scopeRef:'center-a'},{capability:'CenterAppointmentsManage',scopeRef:'center-b'}]}});
  reads++;const c=path.split('/')[4];
  if(c==='center-a')await hold;
  if(path.endsWith('/appointment-slots'))return r.fulfill({json:{centerRef:c,revision:4,slots:[]}});
  if(path.endsWith('/appointments'))return r.fulfill({json:{centerRef:c,revision:4,appointments:[{...booking(c),bookingRef:c+'-booking'}]}});
  return r.fulfill({status:404});
 });
 await page.goto('/center-portal/schedules?centerRef=center-a');
 const select=page.getByLabel('مرکز فعال');await expect(select).toHaveValue('');expect(reads).toBe(0);
 await select.selectOption('center-a');await expect.poll(()=>reads).toBe(2);
 await select.selectOption('center-b');await expect(page.getByText('center-b-booking')).toBeVisible();
 release();await expect(page.getByText('center-a-booking')).toHaveCount(0);
});
