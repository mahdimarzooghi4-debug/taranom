import {test,expect} from '@playwright/test';
test('catalog exposes only connected destinations and never queries private data',async({page})=>{
 let calls=0;page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))calls++});await page.goto('/patient-app/services');await expect(page.getByRole('heading',{name:'همهٔ خدمات',exact:true})).toBeVisible();expect(calls).toBe(0);
 await expect(page.locator('.all-service-row[href]')).toHaveCount(1);await expect(page.getByRole('link',{name:'نوبت و پزشک یا مرکز',exact:true})).toHaveAttribute('href','/patient-app/booking');
 for(const label of ['عضویت و گروه اعضا','اعتبار حمایتی و سوابق مالی','راهنمای هوشمند','پرونده و نسخه‌ها','ارجاع‌های درمانی'])await expect(page.getByRole('button',{name:label,exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'خدمات حساب و پیگیری',exact:true}).click();await expect(page.locator('#all-services-account a')).toHaveCount(10);await expect(page.locator('#all-services-account').getByRole('link',{name:'پشتیبانی',exact:true})).toHaveAttribute('href','/patient-app/support');await expect(page.getByRole('button',{name:'خدمات حساب و پیگیری',exact:true})).toHaveAttribute('aria-expanded','true');
});
test('booking destination keeps its real session gate',async({page})=>{
 let calls=0;page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))calls++});await page.goto('/patient-app/services');await page.getByRole('link',{name:'نوبت و پزشک یا مرکز',exact:true}).click();await expect(page).toHaveURL(/\/patient-app\/booking$/);await expect(page.getByRole('alert')).toContainText('نشست ورود معتبر');expect(calls).toBe(0);
});
test('account and notification destinations use connected components',async({page})=>{
 await page.goto('/patient-app/services');await page.getByRole('button',{name:'خدمات حساب و پیگیری',exact:true}).click();await page.locator('#all-services-account').getByRole('link',{name:'اعلان‌ها',exact:true}).click();await expect(page).toHaveURL(/\/patient-app\/notifications$/);await expect(page.getByRole('alert')).toContainText('نشست ورود');await page.goBack();await expect(page.getByRole('heading',{name:'همهٔ خدمات',exact:true})).toBeVisible();await page.getByRole('navigation',{name:'ناوبری اصلی'}).getByRole('link',{name:'حساب من',exact:true}).click();await expect(page.getByRole('alert')).toContainText('نشست ورود');
});
test('unavailable record screen and connected home reach the catalog without retaining preview data',async({page})=>{
 await page.goto('/patient-app/records');await page.getByRole('navigation',{name:'ناوبری اصلی'}).getByRole('link',{name:/خانه/}).click();await expect(page.getByRole('heading',{name:'سلام',exact:true})).toBeVisible();await page.getByRole('button',{name:'همهٔ خدمات',exact:true}).click();await page.getByRole('link',{name:'فهرست همهٔ خدمات',exact:true}).click();await expect(page).toHaveURL(/\/patient-app\/services$/);await expect(page.locator('.patient-all-services')).not.toContainText('نیلوفر');await expect(page.locator('.patient-all-services')).not.toContainText('پیش‌نمایش فیگما');
});
test('390px catalog follows Figma card and navigation geometry',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/patient-app/services');await page.evaluate(()=>document.fonts.ready);const cards=page.locator('.all-service-row');await expect(cards).toHaveCount(6);
 for(const [i,y] of [170,238,328,396,464,532].entries()){const b=await cards.nth(i).boundingBox();expect(b!.x).toBe(20);expect(b!.y).toBe(y);expect(b!.width).toBe(350);expect(b!.height).toBe(60)}
 for(const [selector,w,h] of [['.appointments-logo',140,63],['.appointments-bell img',22,22],['.appointments-nav img',24,24]] as const)for(const image of await page.locator(selector).all()){expect(await image.evaluate(i=>(i as HTMLImageElement).complete&&(i as HTMLImageElement).naturalWidth>0)).toBe(true);const b=await image.boundingBox();expect(b!.width).toBe(w);expect(b!.height).toBe(h)}
 await expect(page.getByRole('link',{name:'خانه',exact:true})).toHaveAttribute('aria-current','page');expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);await page.screenshot({path:'/tmp/taranom-all-services-390.png',fullPage:true});
});
test('320px expanded catalog stays inside the viewport',async({page})=>{
 await page.setViewportSize({width:320,height:740});await page.goto('/patient-app/services');await page.getByRole('button',{name:'خدمات حساب و پیگیری',exact:true}).click();await expect(page.locator('#all-services-account').getByRole('link',{name:'اطلاعات فردی',exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
});

test('mobile fallback routes expose unknown states without sample data or private traffic',async({page})=>{
 await page.addInitScript(()=>{window.taranomSession={getAccessToken:()=> 'synthetic-fallback-token'}});
 let calls=0;page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))calls++});
 const paths=['records','prescription','history','credit','insurance','finance-history','guide','guide-result','referrals','referral-detail','privacy','provider','requested','request-member','join-pending','review-join','join-accepted','join-declined','unknown','constructor','__proto__'];
 for(const path of paths){
  await page.goto('/patient-app/'+path+'?subject=other&accepted=true&verified=true&balance=12345678');
  await expect(page.getByRole('region',{name:'اطلاعات در دسترس نیست'})).toContainText('اطلاعات قابل تأیید نیست');
  await expect(page.getByRole('main')).not.toContainText(/نیلوفر|دکتر سارا رضایی|RX-TRN|Medicine A|۲٬۵۰۰٬۰۰۰|12345678/);
  await expect(page.locator('textarea,input,select')).toHaveCount(0);
  await expect(page.getByRole('navigation',{name:'ناوبری اصلی'})).toBeVisible();
 }
 expect(calls).toBe(0);
 expect(await page.evaluate(()=>Object.keys(localStorage).length+Object.keys(sessionStorage).length)).toBe(0);
});
test('legacy outcome links use authenticated routes instead of URL-inferred success',async({page})=>{
 await page.goto('/patient-app/join-accepted?invitationRef=forged&accepted=true');
 await expect(page.getByRole('heading',{name:'پیگیری دعوت همراهان'})).toBeVisible();
 await page.getByRole('link',{name:'سابقهٔ پاسخ به دعوت‌ها'}).click();
 await expect(page).toHaveURL(/\/patient-app\/invitation-history$/);
 await expect(page.getByRole('alert')).toContainText('نشست ورود');
 await page.goto('/patient-app/requested?bookingRef=forged');
 await expect(page.getByRole('heading',{name:'پیگیری درخواست نوبت'})).toBeVisible();
 await page.getByRole('navigation',{name:'مسیرهای مرتبط'}).getByRole('link',{name:'نوبت‌های من'}).click();
 await expect(page).toHaveURL(/\/patient-app\/appointments$/);
 await expect(page.getByRole('alert')).toContainText('نشست ورود');
});
test('privacy guidance and membership preparation are reachable without enabling consent or activation',async({page})=>{
 await page.goto('/patient-app/services');
 await page.getByRole('button',{name:'خدمات حساب و پیگیری',exact:true}).click();
 await expect(page.getByRole('link',{name:'مراحل آماده‌سازی عضویت',exact:true})).toHaveAttribute('href','/patient-app/membership-status');
 await page.getByRole('link',{name:'راهنمای حریم خصوصی',exact:true}).click();
 await expect(page.getByRole('heading',{name:'حریم خصوصی و رضایت‌ها'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'پژوهش و آموزش هوش مصنوعی'})).toBeVisible();
 await expect(page.getByRole('main')).toContainText('رضایت آگاهانه و مستقل عضو');
 await expect(page.locator('main button, main input')).toHaveCount(0);
 await page.goto('/patient-app/account');
 await expect(page.getByRole('button',{name:/رضایت‌ها و دسترسی‌ها/})).toBeDisabled();
 await page.getByRole('link',{name:'راهنمای حریم خصوصی و رضایت‌ها'}).click();
 await expect(page).toHaveURL(/\/patient-app\/privacy$/);
});
