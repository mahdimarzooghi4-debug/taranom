import { expect, test } from '@playwright/test';

test('AI-GOV-01 readiness link navigates from the admin panel to the synthetic AI lab', async ({ page }) => {
  await page.goto('/admin/ai-governance');
  const labLink = page.getByRole('link', { name: 'آزمایشگاه هوش مصنوعی — فقط داده و کاندید آزمایشی' });
  await expect(labLink).toBeVisible();
  await labLink.click();
  await expect(page).toHaveURL(/\/operations\/ai-lab$/);
  await expect(page.getByRole('heading', { name: 'مدیریت آزمایشی Dataset و نسخه مدل' })).toBeVisible();
});

test('OPS-01 actual .NET HTTP serves 17 blocked dimensions into React', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', req => { if (new URL(req.url()).origin !== 'http://127.0.0.1:4318') outside.push(req.url()); });
  await page.goto('/operations');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('اتصال واقعی محلی');
  await expect(page.getByRole('status').first()).toContainText('اتصال HTTP به فرایند .NET');
  await expect(page.locator('.dimensions li')).toHaveCount(17);
  await expect(page.getByRole('note')).toContainText('DENIED_BY_DEFAULT');
  expect(outside).toEqual([]);
});
test('OPS-02 all 13 epics, 3 markets and national scope are independently filterable', async ({ page }) => {
  await page.goto('/operations');
  await expect(page.locator('.dimensions li')).toHaveCount(17);
  await page.getByLabel('نمایش').selectOption('EPIC');
  await expect(page.locator('.dimensions li')).toHaveCount(13);
  await page.getByLabel('نمایش').selectOption('MARKET');
  await expect(page.locator('.dimensions li')).toHaveCount(3);
  await page.getByLabel('نمایش').selectOption('NATIONAL');
  await expect(page.locator('.dimensions li')).toHaveCount(1);
  await expect(page.locator('.dimensions li')).toContainText(['NATIONAL-COVERAGE']);
});
test('OPS-03 transport failure never looks like empty successful data', async ({ page }) => {
  await page.route('**/internal/ops/v1/status', route => route.abort());
  await page.goto('/operations');
  await expect(page.getByRole('status')).toContainText('اتصال یا شواهد سرویس معتبر نیست');
  await expect(page.locator('.dimensions li')).toHaveCount(0);
  await expect(page.getByText('17 / 17')).toHaveCount(0);
});
test('OPS-04 immutable no-cache API rejects mutation and preserves blocked state', async ({ request }) => {
  const response = await request.get('/internal/ops/v1/status');
  expect(response.status()).toBe(200);
  expect(response.headers()['cache-control']).toBe('no-store');
  expect(response.headers()['access-control-allow-origin']).toBeUndefined();
  const payload = await response.json();
  expect(payload.releaseAllowed).toBe(false);
  expect(payload.verifiedIntegrations).toBe(false);
  expect(payload.dimensions).toHaveLength(17);
  const mutation = await request.post('/internal/ops/v1/status', { data: { releaseAllowed: true } });
  expect(mutation.status()).toBe(405);
  expect((await (await request.get('/internal/ops/v1/status')).json()).releaseAllowed).toBe(false);
});
test('OPS-05 refresh, keyboard focus and Persian RTL preserve deny-only state', async ({ page }) => {
  await page.goto('/operations');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fa');
  await expect(page.locator('.dimensions li')).toHaveCount(17);
  await page.getByRole('button', { name: 'بازآزمایی اتصال محلی' }).click();
  await expect(page.locator('.dimensions li')).toHaveCount(17);
  await expect(page.getByRole('note')).toContainText('DENIED_BY_DEFAULT');
});


test('TIME-01 exact 90 full days uses actual domain-backed .NET HTTP', async ({ page }) => {
  await page.goto('/operations');
  await page.getByLabel('زمان فرضی فعال‌سازی (UTC؛ اختیاری)').fill('2026-01-01T00:00:00Z');
  await page.getByLabel('لحظه فرضی بررسی (UTC؛ لازم)').fill('2026-04-01T00:00:00Z');
  await page.getByRole('button', { name: 'بررسی شرط زمانی فرضی' }).click();
  await expect(page.getByRole('status').last()).toContainText('فقط شرط زمانیِ فرضی ۹۰ روز کامل شده');
  await expect(page.getByRole('status').last()).toContainText('2026-04-01T00:00:00Z');
  await expect(page.getByRole('status').last()).toContainText('استحقاق عضو: تأییدنشده');
});

test('TIME-02 one second before completion is still waiting', async ({ page }) => {
  await page.goto('/operations');
  await page.getByLabel('زمان فرضی فعال‌سازی (UTC؛ اختیاری)').fill('2026-01-01T00:00:00Z');
  await page.getByLabel('لحظه فرضی بررسی (UTC؛ لازم)').fill('2026-03-31T23:59:59Z');
  await page.getByRole('button', { name: 'بررسی شرط زمانی فرضی' }).click();
  await expect(page.getByRole('status').last()).toContainText('هنوز ۹۰ دوره کامل');
});

test('TIME-03 missing activation refuses to start a waiting period', async ({ page }) => {
  await page.goto('/operations');
  await page.getByLabel('لحظه فرضی بررسی (UTC؛ لازم)').fill('2026-04-01T00:00:00Z');
  await page.getByRole('button', { name: 'بررسی شرط زمانی فرضی' }).click();
  await expect(page.getByRole('status').last()).toContainText('بدون رویداد فعال‌سازی رسمی');
});

test('TIME-04 malformed UTC and extra fields are rejected by real .NET endpoint', async ({ request }) => {
  const url = '/internal/ops/v1/waiting-preview';
  const valid = await request.post(url, { data: { activationUtc: '2026-01-01T00:00:00Z', observedUtc: '2026-04-01T00:00:00Z' } });
  expect(valid.status()).toBe(200);
  const actual = await valid.json();
  expect(actual.state).toBe('NinetyFullDaysElapsed');
  expect(actual.hypotheticalOnly).toBe(true);
  expect(actual.officialActivationVerified).toBe(false);
  expect(actual.memberEligibilityVerified).toBe(false);
  expect(actual.walletCreditAuthorized).toBe(false);
  expect(actual.nationalReleaseAllowed).toBe(false);
  expect((await request.post(url, { data: { activationUtc: '2026-01-01T00:00:00+03:30', observedUtc: '2026-04-01T00:00:00Z' } })).status()).toBe(400);
  expect((await request.post(url, { data: { activationUtc: null, observedUtc: '2026-04-01T00:00:00Z', memberId: 'test:spoof' } })).status()).toBe(400);
  expect((await request.post(url, { data: { activationUtc: null } })).status()).toBe(400);
});

test('TIME-05 failed local service never produces a successful hypothetical result', async ({ page }) => {
  await page.route('**/internal/ops/v1/waiting-preview', route => route.abort());
  await page.goto('/operations');
  await page.getByLabel('زمان فرضی فعال‌سازی (UTC؛ اختیاری)').fill('2026-01-01T00:00:00Z');
  await page.getByLabel('لحظه فرضی بررسی (UTC؛ لازم)').fill('2026-04-01T00:00:00Z');
  await page.getByRole('button', { name: 'بررسی شرط زمانی فرضی' }).click();
  await expect(page.getByRole('status').last()).toContainText('ورودی یا سرویس محاسبه معتبر نیست');
  await expect(page.getByText('فقط شرط زمانیِ فرضی ۹۰ روز کامل شده')).toHaveCount(0);
});


test('OPS-AUTHORITY-01: ops HTML, status and domain preview deny spoofed HTTP Host', async ({ request }) => {
  for (const route of ['/', '/operations', '/internal/ops/v1/status']) {
    const response = await request.get(route, {
      headers: { Host: 'malicious.example:4318' },
      failOnStatusCode: false
    });
    expect(response.status(), route).toBe(403);
    const denial = await response.json();
    expect(denial.contract).toBe('TRN-TECH-078');
    expect(denial.outcome).toBe('UNTRUSTED_LOOPBACK_AUTHORITY');
    expect(denial.releaseAllowed).toBe(false);
    expect(denial.officialActivationVerified).toBe(false);
    expect(denial.walletCreditAuthorized).toBe(false);
    expect(denial.nationalReleaseAllowed).toBe(false);
  }
  const preview = await request.post('/internal/ops/v1/waiting-preview', {
    data: { activationUtc: null, observedUtc: '2026-04-01T00:00:00Z' },
    headers: { Host: 'evil.example:4318' },
    failOnStatusCode: false
  });
  expect(preview.status()).toBe(403);
  expect((await preview.json()).outcome).toBe('UNTRUSTED_LOOPBACK_AUTHORITY');
});

test('OPS-AUTHORITY-02: never trust proxy forwarding when no reverse proxy is authorized', async ({ request }) => {
  for (const headers of [
    { 'X-Forwarded-Host': 'evil.example' },
    { 'X-Forwarded-Proto': 'https' },
    { 'X-Forwarded-For': '203.0.113.8' },
    { Forwarded: 'host=evil.example' },
  ]) {
    const status = await request.get('/internal/ops/v1/status', { headers, failOnStatusCode: false });
    expect(status.status()).toBe(403);
    const payload = await status.json();
    expect(payload.releaseAllowed).toBe(false);
    expect(payload.verifiedIntegrations).toBe(false);
  }
});

test('OPS-AUTHORITY-03: unknown member, protected, and fake ops routes never render success HTML', async ({ request }) => {
  for (const route of [
    '/login', '/member/login', '/api/v1/records', '/internal/ops/v1/identity',
    '/internal/ops/v1/status/admin', '/operations/deep-link',
    '/member-demo/', '/center/patients', '/finance'
  ]) {
    const response = await request.get(route, { failOnStatusCode: false });
    expect(response.status(), route).toBe(404);
    expect(await response.text()).not.toContain('ترنم | اتصال فنی محلی');
  }
  const actual = await request.get('/operations');
  expect(actual.status()).toBe(200);
  expect(await actual.text()).toContain('ترنم | اتصال فنی محلی');
});

test('OPS-AUTHORITY-04: normal real browser still displays mandatory 17 denied release blockers', async ({ page }) => {
  await page.goto('/operations');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('اتصال واقعی محلی');
  await expect(page.locator('.dimensions li')).toHaveCount(17);
  await expect(page.getByRole('note')).toContainText('DENIED_BY_DEFAULT');
  await page.reload();
  await expect(page.locator('.dimensions li')).toHaveCount(17);
});

test('PROGRESS107-01 real Ops API projects all 39 unaccepted candidate evidence slots and 17 denied gates',async({request})=>{
 const response=await request.get('/internal/ops/v1/epic-progress');
 expect(response.status()).toBe(200);
 expect(response.headers()['cache-control']).toBe('no-store');
 expect(response.headers()['access-control-allow-origin']).toBeUndefined();
 const body=await response.json();
 expect(body.contract).toBe('TRN-TECH-116');
 expect(body.status).toBe('DRAFT_EVIDENCE_CATALOG_ONLY');
 expect(body.releaseAdmission).toBe('DENIED_BY_DEFAULT');
 expect(body.epics).toHaveLength(13);
 expect(body.provisionalCapabilities).toBe(39);
 expect(body.epics.flatMap((e:{capabilities:unknown[]})=>e.capabilities)).toHaveLength(39);
 expect(body.blockedDimensions).toHaveLength(17);
 expect(body.linkedNonProductionCodeTestPairs).toBe(27);
 expect(body.candidatesWithoutReferences).toBe(12);
 const recovery=body.epics.flatMap((e:{capabilities:{id:string,evidenceClass:string,codeRef:string,testRef:string,formallyAccepted:boolean}[]})=>e.capabilities).find((c:{id:string})=>c.id==='TRN-CAP-12-03');
 expect(recovery).toMatchObject({evidenceClass:'EPHEMERAL_CI_INTEGRATION_ONLY',codeRef:'tools/recovery/rehearse_ephemeral_postgres.py',testRef:'tests/policy_checks/test_ephemeral_pg_recovery.py',formallyAccepted:false});
 expect(body.overallImplementationCompletionPct).toBeNull();
 expect(body.formalAcceptancePct).toBeNull();
 expect(body.weightsApproved).toBe(false);
 expect(body.nationalReleaseAllowed).toBe(false);
 expect((await request.post('/internal/ops/v1/epic-progress',{data:{weightsApproved:true}})).status()).toBe(405);
 expect((await request.get('/operations/progress')).status()).toBe(200);
 expect((await request.post('/operations/progress',{data:{status:'APPROVED'}})).status()).toBe(405);
});
test('PROGRESS107-02 real Persian React Operations displays complete filterable source and no Done estimate',async({page})=>{
 await page.goto('/operations/progress');
 await expect(page.getByRole('heading',{name:'میز عملیاتی شواهد پیشرفت ترنم'})).toBeVisible();
 await expect(page.getByTestId('progress-source-status')).toContainText('تصویب‌نشده');
 await expect(page.locator('[data-progress-epic]')).toHaveCount(13);
 await page.getByLabel('نوع شاهد فنی').selectOption('EPHEMERAL_CI_INTEGRATION_ONLY');
 await expect(page.locator('[data-progress-capability]')).toHaveCount(1);
 await expect(page.locator('[data-progress-capability]')).toContainText('آزمون یکپارچهٔ موقت CI');
 await page.getByLabel('نوع شاهد فنی').selectOption('NO_EVIDENCE');
 await expect(page.locator('[data-progress-capability]')).toHaveCount(12);
 await page.getByLabel('نوع شاهد فنی').selectOption('ALL');
 await page.getByLabel('جست‌وجوی Epic و معیار').fill('TRN-CAP-01-02');
 await expect(page.locator('[data-progress-epic]')).toHaveCount(1);
 await expect(page.locator('[data-progress-capability]')).toHaveCount(1);
 await expect(page.getByRole('note')).toContainText('DENIED_BY_DEFAULT');
 await expect(page.getByText('درصد تکمیل: 100')).toHaveCount(0);
});
test('PROGRESS107-03 forged approval/percentage or bad registry response does not become a successful UI',async({page})=>{
 await page.route('**/internal/ops/v1/epic-progress',async route=>{
  const response=await route.fetch();
  const bad=await response.json();
  bad.overallImplementationCompletionPct=100;
  bad.officialAcceptanceObserved=true;
  await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(bad)});
 });
 await page.goto('/operations/progress');
 await expect(page.getByTestId('progress-source-status')).toContainText('منبع قابل تأیید نیست');
 await expect(page.locator('[data-progress-epic]')).toHaveCount(0);
});
test('PROGRESS107-04 losing the actual evidence source clears a prior good result',async({page})=>{
 await page.goto('/operations/progress');
 await expect(page.locator('[data-progress-epic]')).toHaveCount(13);
 await page.route('**/internal/ops/v1/epic-progress',route=>route.abort());
 await page.getByRole('button',{name:'بازخوانی شواهد'}).click();
 await expect(page.getByTestId('progress-source-status')).toContainText('منبع قابل تأیید نیست');
 await expect(page.locator('[data-progress-epic]')).toHaveCount(0);
 expect(await page.evaluate(()=>[localStorage.length,sessionStorage.length])).toEqual([0,0]);
});
test('PROGRESS107-05 unknown progress impersonation and forged authority fail closed',async({request})=>{
 expect((await request.get('/operations/progress/admin')).status()).toBe(404);
 expect((await request.get('/internal/ops/v1/epic-progress/approved')).status()).toBe(404);
 const hostile=await request.get('/internal/ops/v1/epic-progress',
  {headers:{Host:'untrusted.example:4318'},failOnStatusCode:false});
 expect(hostile.status()).toBe(403);
 expect((await hostile.json()).nationalReleaseAllowed).toBe(false);
 const forwarded=await request.get('/internal/ops/v1/epic-progress',
  {headers:{'X-Forwarded-Host':'hostile.example'},failOnStatusCode:false});
 expect(forwarded.status()).toBe(403);
});
