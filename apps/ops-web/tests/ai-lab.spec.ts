import {expect,test} from '@playwright/test';

const host='http://127.0.0.1:4335';
const ref='test:qa-'+Math.random().toString(16).slice(2);
test('AI-GOV-01 readiness link opens the connected synthetic AI lab',async({page})=>{
 await page.goto(host+'/admin/ai-governance');
 await expect(page.getByRole('heading',{name:'وضعیت اتصال حاکمیت هوش مصنوعی'})).toBeVisible();
 await page.getByRole('link',{name:'آزمایشگاه هوش مصنوعی — فقط داده و کاندید آزمایشی'}).click();
 await expect(page).toHaveURL(host+'/operations/ai-lab');
 await expect(page.getByRole('heading',{name:'مدیریت آزمایشی Dataset و نسخه مدل'})).toBeVisible();
});

test('AI133-01 real Python HTTP, persisted dataset/model/evaluation and Persian React view',async({page})=>{
 const outside:string[]=[];
 page.on('request',req=>{if(!req.url().startsWith(host+'/'))outside.push(req.url());});
 await page.goto(host+'/operations/ai-lab');
 await expect(page.getByRole('heading',{name:'مدیریت آزمایشی Dataset و نسخه مدل'})).toBeVisible();
 await page.getByRole('textbox',{name:'محدوده تست'}).fill(ref);
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 const inventory=page.getByTestId('ai-qa-inventory');
 await expect(inventory).toContainText('Dataset: 0');
 await page.getByRole('button',{name:'ثبت Dataset ساختگی'}).click();
 await expect(inventory).toContainText('Dataset: 1');
 await page.getByRole('button',{name:'ثبت نسخه مدل ساختگی'}).click();
 await expect(inventory).toContainText('مدل: 1');
 await page.getByRole('button',{name:'ارزیابی مستقل ساختگی'}).click();
 await expect(inventory).toContainText('ارزیابی: 1');
 await expect(inventory).toContainText('MAE 0.5 / MSE 0.25');
 await expect(inventory).toContainText('مدل عملیاتی: هیچ');
 await page.reload();
 await page.getByRole('textbox',{name:'محدوده تست'}).fill(ref);
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 await expect(page.getByTestId('ai-qa-inventory')).toContainText('ارزیابی: 1');
 expect(outside).toEqual([]);
});
test('AI133-02 forged authorization envelope, hostile header and production method denied',async({page,request})=>{
 const denied=await request.post(host+'/internal/ai-test/v1/activate',{data:{enabled:true}});
 expect(denied.status()).toBe(404);
 const hint=await request.get(host+'/internal/ai-test/v1/inventory?tenant=test:other',
     {headers:{Authorization:'Bearer fake'}});
 expect(hint.status()).toBe(403);
 await page.route('**/internal/ai-test/v1/inventory?*',route=>route.fulfill({
  status:200,contentType:'application/json',body:JSON.stringify({
    contract:'TRN-TECH-142',outcome:'INVENTORY_READ',syntheticOnly:true,
    adminAuthenticated:true,operatorAuthorized:true,trainingAllowed:true,
    inferenceSupported:true,stageAllowed:true,productionAllowed:true,
    data:{tenant:'test:qa-tenant',datasets:[],model_versions:[],evaluations:[],
     stage_admission:'READY',training_allowed:true,production_allowed:true,
     real_data_eligible:true}
  })
 }));
 await page.goto(host+'/operations/ai-lab');
 await expect(page.getByRole('status')).toContainText('داده نامعتبر');
 await expect(page.getByTestId('ai-qa-inventory')).toHaveCount(0);
 await expect(page.getByRole('note')).toContainText('DENIED');
});


test('AI135-01 browser Shadow fit and independent benchmark persist without promotion',async({page,request})=>{
 const tenant='test:shadow-'+Math.random().toString(16).slice(2);
 const outside:string[]=[];
 page.on('request',req=>{if(!req.url().startsWith(host+'/'))outside.push(req.url());});
 await page.goto(host+'/operations/ai-lab');
 await expect(page.getByRole('heading',{name:'مدیریت آزمایشی Dataset و نسخه مدل'})).toBeVisible();
 await page.getByRole('textbox',{name:'محدوده تست'}).fill(tenant);
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 const inventory=page.getByTestId('ai-qa-inventory');
 await expect(inventory).toContainText('Dataset: 0');
 await page.getByRole('button',{name:'ثبت Dataset ساختگی'}).click();
 await expect(inventory).toContainText('Dataset: 1');
 await page.getByRole('button',{name:'آموزش Shadow ساختگی'}).click();
 await expect(inventory).toContainText('Shadow: 1');
 await expect(inventory).toContainText('SYNTHETIC_SHADOW_ONLY');
 await page.getByRole('button',{name:'مقایسه مستقل Shadow'}).click();
 await expect(inventory).toContainText('Benchmark: 1');
 await expect(inventory).toContainText('Baseline MSE 9 / Shadow MSE 0');
 await expect(inventory).toContainText('انتخاب برنده: خیر');
 await expect(inventory).toContainText('مدل عملیاتی: هیچ');
 const response=await request.get(host+'/internal/ai-test/v1/inventory?tenant='+encodeURIComponent(tenant));
 expect(response.status()).toBe(200);
 const payload=await response.json();
 expect(payload.productionAllowed).toBe(false);
 expect(payload.trainingAllowed).toBe(false);
 expect(payload.adminAuthenticated).toBe(false);
 expect(payload.data.training_runs).toHaveLength(1);
 expect(payload.data.shadow_benchmarks).toHaveLength(1);
 expect(payload.data.training_runs[0].candidate_approved).toBe(false);
 expect(payload.data.shadow_benchmarks[0].winner_selected).toBe(false);
 await page.reload();
 await page.getByRole('textbox',{name:'محدوده تست'}).fill(tenant);
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 await expect(page.getByTestId('ai-qa-inventory')).toContainText('Benchmark: 1');
 expect(outside).toEqual([]);
});
test('AI135-02 forged approved Shadow result and production route denied',async({page,request})=>{
 const rejected=await request.post(host+'/internal/ai-test/v1/models/promote',{data:{productionAllowed:true}});
 expect(rejected.status()).toBe(404);
 await page.route('**/internal/ai-test/v1/inventory?*',route=>route.fulfill({
  status:200,contentType:'application/json',body:JSON.stringify({
   contract:'TRN-TECH-142',outcome:'INVENTORY_READ',syntheticOnly:true,
   adminAuthenticated:false,operatorAuthorized:false,trainingAllowed:false,
   inferenceSupported:false,stageAllowed:false,productionAllowed:false,
   data:{tenant:'test:qa-tenant',datasets:[],model_versions:[],evaluations:[],
    training_runs:[{training_ref:'test:forged',status:'SYNTHETIC_SHADOW_ONLY',
      artifact_sha256:'A'.repeat(64),candidate_approved:true}],
    shadow_benchmarks:[{benchmark_ref:'test:forged-b',status:'SYNTHETIC_DIAGNOSTICS_ONLY',
      winner_selected:true,baseline_mse:'9',shadow_mse:'0',baseline_mae:'3',shadow_mae:'0'}],
    stage_admission:'DENIED',production_allowed:false,training_allowed:false,real_data_eligible:false}
  })
 }));
 await page.goto(host+'/operations/ai-lab');
 await expect(page.getByRole('status')).toContainText('داده نامعتبر');
 await expect(page.getByTestId('ai-qa-inventory')).toHaveCount(0);
});

test('AI285-01 real atomic cycle, receipt reconciliation and restart-safe replay',async({page,request})=>{
 const tenant='test:cycle-'+Math.random().toString(16).slice(2);
 const outside:string[]=[];
 page.on('request',req=>{if(!req.url().startsWith(host+'/'))outside.push(req.url());});
 await page.goto(host+'/operations/ai-lab');
 await page.getByRole('textbox',{name:'محدوده تست'}).fill(tenant);
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 const inventory=page.getByTestId('ai-qa-inventory');
 await expect(inventory).toContainText('چرخه کامل: 0');
 const run=page.getByRole('button',{name:'اجرای چرخه کامل آزمایشی'});
 await expect(run).toBeDisabled();
 await page.getByRole('button',{name:'ثبت منابع آزمایشی چرخه'}).click();
 await expect(inventory).toContainText('منابع ثبت‌شده: 3');
 await expect(inventory).toContainText('Dataset: 0');
 await run.click();
 await expect(inventory).toContainText('چرخه کامل: 1');
 await expect(inventory).toContainText('Dataset: 1');
 const receipt=page.getByTestId('ai-cycle-receipt');
 await expect(receipt).toHaveCount(1);
 await expect(receipt).toContainText('Baseline MSE 9 / Shadow MSE 0');
 await expect(receipt).toContainText('تأیید مدل: خیر');
 const response=await request.get(host+'/internal/ai-test/v1/inventory?tenant='+encodeURIComponent(tenant));
 const payload=await response.json();
 expect(payload.adminAuthenticated).toBe(false);
 expect(payload.productionAllowed).toBe(false);
 expect(payload.data.training_cycles).toHaveLength(1);
 const first=payload.data.training_cycles[0];
 expect(first.clinical_evaluation).toBe(false);
 await page.reload();
 await page.getByRole('textbox',{name:'محدوده تست'}).fill(tenant);
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 await expect(receipt).toHaveCount(1);
 await run.click();
 await expect(page.getByRole('status')).toContainText('بدون ایجاد نسخه تکراری');
 const again=await request.get(host+'/internal/ai-test/v1/inventory?tenant='+encodeURIComponent(tenant));
 expect((await again.json()).data.training_cycles).toEqual([first]);
 expect(outside).toEqual([]);
});

test('AI285-02 lost committed response clears display; explicit read reconciles without automatic replay',async({page,request})=>{
 const tenant='test:cycle-lost-'+Math.random().toString(16).slice(2);
 await page.goto(host+'/operations/ai-lab');
 await page.getByRole('textbox',{name:'محدوده تست'}).fill(tenant);
 await page.getByRole('button',{name:'ثبت منابع آزمایشی چرخه'}).click();
 await expect(page.getByTestId('ai-qa-inventory')).toContainText('منابع ثبت‌شده: 3');
 let posts=0;
 await page.route('**/internal/ai-test/v1/training-cycles',async route=>{
  posts++;
  const response=await route.fetch();
  expect(response.status()).toBe(200);
  await route.abort();
 });
 await page.getByRole('button',{name:'اجرای چرخه کامل آزمایشی'}).click();
 await expect(page.getByRole('status')).toContainText('نتیجه چرخه تأیید نشد');
 await expect(page.getByTestId('ai-qa-inventory')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'اجرای چرخه کامل آزمایشی'})).toBeDisabled();
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 await expect(page.getByTestId('ai-cycle-receipt')).toHaveCount(1);
 expect(posts).toBe(1);
 const data=await request.get(host+'/internal/ai-test/v1/inventory?tenant='+encodeURIComponent(tenant));
 expect((await data.json()).data.training_cycles).toHaveLength(1);
});

test('AI285-03 forged cycle approval or wrong lineage invalidates the entire inventory',async({page,request})=>{
 const tenant='test:cycle-forged-'+Math.random().toString(16).slice(2);
 await page.goto(host+'/operations/ai-lab');
 await page.getByRole('textbox',{name:'محدوده تست'}).fill(tenant);
 await page.getByRole('button',{name:'ثبت منابع آزمایشی چرخه'}).click();
 await expect(page.getByTestId('ai-qa-inventory')).toContainText('منابع ثبت‌شده: 3');
 await page.getByRole('button',{name:'اجرای چرخه کامل آزمایشی'}).click();
 await expect(page.getByTestId('ai-cycle-receipt')).toHaveCount(1);
 const response=await request.get(host+'/internal/ai-test/v1/inventory?tenant='+encodeURIComponent(tenant));
 const original=await response.json();
 for(const patch of [{candidate_approved:true},{dataset_ref:'test:built-'+'A'.repeat(64)}]){
  await page.route('**/internal/ai-test/v1/inventory?*',route=>route.fulfill({
   status:200,contentType:'application/json',body:JSON.stringify({...original,data:{...original.data,
    training_cycles:[{...original.data.training_cycles[0],...patch}]}})
  }));
  await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
  await expect(page.getByRole('status')).toContainText('داده نامعتبر');
  await expect(page.getByTestId('ai-qa-inventory')).toHaveCount(0);
  await page.unroute('**/internal/ai-test/v1/inventory?*');
 }
});

test('AI287-01 versioned fixture plan configuration, tick, stop and reload',async({page,request})=>{
 const tenant='test:plan-'+Math.random().toString(16).slice(2);
 await page.goto(host+'/operations/ai-lab');
 await page.getByRole('textbox',{name:'محدوده تست'}).fill(tenant);
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 const current=page.getByTestId('ai-learning-plan-current');
 const enable=page.getByRole('button',{name:'ثبت نسخه فعال طرح نمونه'});
 const stop=page.getByRole('button',{name:'توقف طرح نمونه'});
 const tick=page.getByRole('button',{name:'اجرای یک نوبت طرح نمونه'});
 const inventory=page.getByTestId('ai-qa-inventory');
 await expect(current).toContainText('طرح نمونه ثبت نشده است');
 await expect(tick).toBeDisabled();
 await page.getByRole('button',{name:'ثبت منابع آزمایشی چرخه'}).click();
 await expect(inventory).toContainText('منابع ثبت‌شده: 3');
 await enable.click();
 await expect(current).toContainText('نسخه طرح: 1 | فعال');
 await expect(inventory).toContainText('چرخه کامل: 0');
 await tick.click();
 await expect(inventory).toContainText('چرخه کامل: 1');
 await expect(page.getByTestId('ai-cycle-receipt')).toContainText('Baseline MSE 9 / Shadow MSE 0');
 await tick.click();
 await expect(page.getByRole('status')).toContainText('بدون آموزش مجدد');
 await expect(page.getByTestId('ai-cycle-receipt')).toHaveCount(1);
 await stop.click();
 await expect(current).toContainText('نسخه طرح: 2 | متوقف');
 await expect(tick).toBeDisabled();
 await page.reload();
 await page.getByRole('textbox',{name:'محدوده تست'}).fill(tenant);
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 await expect(current).toContainText('نسخه طرح: 2 | متوقف');
 await expect(tick).toBeDisabled();
 await expect(page.getByTestId('ai-cycle-receipt')).toHaveCount(1);
 const result=await request.get(host+'/internal/ai-test/v1/inventory?tenant='+encodeURIComponent(tenant));
 const v=await result.json();
 expect(v.data.learning_plans).toHaveLength(1);
 expect(v.data.learning_plans[0].production_allowed).toBe(false);
 expect(v.data.training_cycles).toHaveLength(1);
 expect(v.productionAllowed).toBe(false);
});

test('AI287-02 lost committed plan acknowledgement requires explicit inventory reconciliation',async({page})=>{
 const tenant='test:plan-lost-'+Math.random().toString(16).slice(2);
 await page.goto(host+'/operations/ai-lab');
 await page.getByRole('textbox',{name:'محدوده تست'}).fill(tenant);
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 await expect(page.getByTestId('ai-learning-plan-current')).toContainText('طرح نمونه ثبت نشده است');
 let posts=0;
 await page.route('**/internal/ai-test/v1/learning-plans',async route=>{
  posts++;
  const response=await route.fetch();
  expect(response.status()).toBe(200);
  await route.abort();
 });
 await page.getByRole('button',{name:'ثبت نسخه فعال طرح نمونه'}).click();
 await expect(page.getByRole('status')).toContainText('نتیجه ثبت طرح تأیید نشد');
 await expect(page.getByTestId('ai-qa-inventory')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'اجرای یک نوبت طرح نمونه'})).toBeDisabled();
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 await expect(page.getByTestId('ai-learning-plan-current')).toContainText('نسخه طرح: 1 | فعال');
 expect(posts).toBe(1);
});

test('AI287-03 forged plan authority clears inventory and denies fixture controls',async({page,request})=>{
 const tenant='test:plan-forged-'+Math.random().toString(16).slice(2);
 await page.goto(host+'/operations/ai-lab');
 await page.getByRole('textbox',{name:'محدوده تست'}).fill(tenant);
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 await expect(page.getByTestId('ai-learning-plan-current')).toContainText('طرح نمونه ثبت نشده است');
 await page.getByRole('button',{name:'ثبت نسخه فعال طرح نمونه'}).click();
 await expect(page.getByTestId('ai-learning-plan-current')).toContainText('نسخه طرح: 1 | فعال');
 const v=await (await request.get(host+'/internal/ai-test/v1/inventory?tenant='+encodeURIComponent(tenant))).json();
 await page.route('**/internal/ai-test/v1/inventory?*',route=>route.fulfill({
  status:200,contentType:'application/json',body:JSON.stringify({...v,data:{...v.data,
   learning_plans:[{...v.data.learning_plans[0],training_allowed:true}]}})
 }));
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 await expect(page.getByRole('status')).toContainText('داده نامعتبر');
 await expect(page.getByTestId('ai-qa-inventory')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'اجرای یک نوبت طرح نمونه'})).toBeDisabled();
 await expect(page.getByRole('button',{name:'ثبت نسخه فعال طرح نمونه'})).toBeDisabled();
});


test('AI309-01 candidate review packet and both human-claim stages persist without approval',async({page,request})=>{
 const tenant='test:review-'+Math.random().toString(16).slice(2);
 const outside:string[]=[];
 page.on('request',req=>{if(!req.url().startsWith(host+'/'))outside.push(req.url());});
 await page.goto(host+'/operations/ai-lab');
 await page.getByRole('textbox',{name:'محدوده تست'}).fill(tenant);
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 const inventory=page.getByTestId('ai-qa-inventory');
 await page.getByRole('button',{name:'ثبت منابع آزمایشی چرخه'}).click();
 await expect(inventory).toContainText('منابع ثبت‌شده: 3');
 await page.getByRole('button',{name:'اجرای چرخه کامل آزمایشی'}).click();
 await expect(inventory).toContainText('چرخه کامل: 1');
 await page.getByRole('button',{name:'آماده‌سازی بسته شواهد بازبینی انسانی'}).click();
 const packet=page.getByTestId('ai-candidate-review-packet');
 await expect(packet).toContainText('بازبینی انسانی: ثبت نشده');
 await expect(packet).toContainText('DATA_RIGHTS_AND_CONSENT');
 await page.getByRole('button',{name:'ثبت ادعای آزمایشی کمیتهٔ مشترک'}).click();
 await expect(page.getByRole('status')).toContainText('هویت و تأیید انسانی همچنان راستی‌آزمایی‌نشده است');
 let response=await request.get(host+'/internal/ai-test/v1/inventory?tenant='+encodeURIComponent(tenant));
 expect(response.status()).toBe(200);
 let payload=await response.json();
 let review=payload.data.candidate_review_packets[0].review_evidence;
 expect(review.stage_count).toBe(1);
 expect(review.joint_committee_verified).toBe(false);
 expect(review.final_human_approval).toBe(false);
 expect(payload.data.candidate_review_packets[0].candidate_approved).toBe(false);
 expect(payload.productionAllowed).toBe(false);
 await page.getByRole('button',{name:'ثبت ادعای آزمایشی بازبین نهایی'}).click();
 await expect(page.getByRole('status')).toContainText('هویت و تأیید انسانی همچنان راستی‌آزمایی‌نشده است');
 response=await request.get(host+'/internal/ai-test/v1/inventory?tenant='+encodeURIComponent(tenant));
 payload=await response.json();
 review=payload.data.candidate_review_packets[0].review_evidence;
 expect(review.stage_count).toBe(2);
 expect(review.events.map((event:{stage:string})=>event.stage)).toEqual(['JOINT_COMMITTEE','FINAL_HUMAN']);
 expect(review.final_human_approval).toBe(false);
 expect(payload.data.candidate_review_packets[0].candidate_approved).toBe(false);
 expect(payload.productionAllowed).toBe(false);
 await page.reload();
 await page.getByRole('textbox',{name:'محدوده تست'}).fill(tenant);
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 await expect(page.getByTestId('ai-candidate-review-packet')).toContainText('UNVERIFIED_FINAL_HUMAN_PACKET_RECORDED');
 let posts=0;
 await page.route('**/internal/ai-test/v1/inventory?*',async route=>{
  posts++;
  const actual=await route.fetch();
  const tampered=await actual.json();
  tampered.data.candidate_review_packets[0].candidate_approved=true;
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(tampered)});
 });
 await page.getByRole('button',{name:'بازخوانی رجیستری'}).click();
 await expect(page.getByRole('status')).toContainText('داده نامعتبر');
 await expect(page.getByTestId('ai-qa-inventory')).toHaveCount(0);
 expect(posts).toBe(1);
 expect(outside).toEqual([]);
});
