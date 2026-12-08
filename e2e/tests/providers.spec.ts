import { expect, test } from '@playwright/test';
import { register } from './helpers.ts';

test.describe('Providers', () => {
  // In the CI an agent in simulation mode is connected (see ci.yml)
  test('a provider sees the connected machines and their GPUs @simulated', async ({ page }) => {
    await register(page, 'Provider');

    await expect(page).toHaveURL(/\/providers$/);
    const machines = page.getByRole('list', { name: 'Connected machines' });
    await expect(machines.getByText('Simulated GPU (no hardware)').first()).toBeVisible();
  });
});
