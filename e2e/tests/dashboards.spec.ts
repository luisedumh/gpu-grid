import { expect, test } from '@playwright/test';
import { BROKEN_PROGRAM, register, submitJob } from './helpers.ts';

test.describe('Search and dashboard', () => {
  test('a client finds their jobs and sees them in the dashboard', async ({ page }) => {
    await register(page, 'Client');
    const name = await submitJob(page, BROKEN_PROGRAM, 'Searchable');
    await expect(page.getByText('Compilation error')).toBeVisible({ timeout: 90_000 });

    // Search in My jobs: by part of the name, and with words that match nothing
    await page.getByRole('link', { name: 'My jobs' }).click();
    const search = page.getByRole('searchbox', { name: 'Search jobs' });
    await search.fill(name.split(' ')[1]);
    await expect(page.getByRole('cell', { name })).toBeVisible();
    await search.fill('nothing-is-called-like-this');
    await expect(page.getByText('No jobs match the search')).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByRole('cell', { name })).toBeVisible();

    // The dashboard counts it as a job with errors
    await page.getByRole('link', { name: 'Dashboard' }).click();
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    const card = (label: string) => page.getByRole('button', { name: new RegExp(`^${label}`) });
    await expect(card('Jobs sent')).toContainText('1');
    await expect(card('With errors')).toContainText('1');

    // Its card opens My jobs with only the jobs with errors
    await card('With errors').click();
    await expect(page).toHaveURL(/\/jobs$/);
    await expect(page.getByLabel('Filter by status')).toHaveValue('errors');
    await expect(page.getByRole('cell', { name })).toBeVisible();
  });
});
