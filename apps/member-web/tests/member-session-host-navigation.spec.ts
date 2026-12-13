import { expect, test, type Page } from '@playwright/test';

async function openRecovery(page: Page) {
  await page.goto('/member');
  const signIn = page.getByRole('button', { name: 'ورود امن ترنم' });
  await expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('taranom:session-required')));
    await expect(signIn).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 10_000 });
  return signIn;
}

test('a host that starts without redirecting is not followed by a reload', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'taranomSession', {
      value: {
        getAccessToken: () => '',
        beginSignIn: () => sessionStorage.setItem('test-sign-in-started', 'yes'),
      },
    });
  });
  const signIn = await openRecovery(page);
  let navigations = 0;
  page.on('framenavigated', frame => {
    if (frame === page.mainFrame()) navigations++;
  });
  await signIn.click();
  await expect(page.getByText('درخواست ورود به میزبان ارسال شد.', { exact: false })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('test-sign-in-started'))).toBe('yes');
  expect(navigations).toBe(0);
});

test('the recovery button leaves redirect navigation to the host', async ({ page }) => {
  await page.route('**/__test-sign-in', route =>
    route.fulfill({ contentType: 'text/html', body: '<h1>Synthetic sign-in destination</h1>' }),
  );
  await page.addInitScript(() => {
    Object.defineProperty(window, 'taranomSession', {
      value: {
        getAccessToken: () => '',
        beginSignIn: () => window.location.assign('/__test-sign-in'),
      },
    });
  });
  const signIn = await openRecovery(page);
  await signIn.click();
  await expect(page).toHaveURL(/\/__test-sign-in$/);
  await expect(page.getByRole('heading', { name: 'Synthetic sign-in destination' })).toBeVisible();
});
