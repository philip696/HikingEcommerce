import { expect, type Browser, type Page } from "@playwright/test";

export function uniqueEmail(label: string): string {
  return `e2e-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

export const PASSWORD = "trailmix42";

export async function signUp(page: Page, label: string): Promise<string> {
  const email = uniqueEmail(label);
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill(`Test ${label}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  return email;
}

export async function newSignedInPage(browser: Browser, label: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signUp(page, label);
  return page;
}

/** Read the stock number shown on a product page ("14 in stock"). */
export async function stockOnPage(page: Page, productId: string): Promise<number> {
  await page.goto(`/products/${productId}`);
  const note = page.getByRole("main").getByText(/^\d+ in stock$/);
  await expect(note).toBeVisible();
  return Number((await note.innerText()).split(" ")[0]);
}

export async function addToCart(page: Page, productId: string, quantity: number): Promise<void> {
  await page.goto(`/products/${productId}`);
  await page.getByLabel("Quantity", { exact: true }).fill(String(quantity));
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText(`Added ${quantity} to your cart.`)).toBeVisible();
}

export async function emptyCart(page: Page): Promise<void> {
  await page.goto("/cart");
  const remove = page.getByRole("button", { name: "Remove" });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  while ((await remove.count()) > 0) {
    const before = await remove.count();
    await remove.first().click();
    await expect(remove).toHaveCount(before - 1);
  }
}
