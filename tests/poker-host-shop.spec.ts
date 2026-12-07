import { expect, test } from '@playwright/test';

test('the Network Shop deep link shows the one-time USD PØker Host pass', async ({ page }) => {
  await page.goto('/#shop/poker');
  const pass = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Permanent host access' }) });
  await expect(pass).toBeVisible();
  await expect(pass).toContainText('$25');
  await expect(pass).toContainText('USD');
  await expect(pass).toContainText('Playing bots and joining hosted games are free.');
  await expect(pass).toContainText('Sign in to purchase.');
  await expect(pass.getByRole('spinbutton')).toHaveCount(0);
  await expect(pass.getByRole('button', { name: 'Buy host access' })).toHaveCount(0);
});
