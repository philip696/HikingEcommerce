import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { addToCart, newSignedInPage, signUp, stockOnPage } from "./helpers";

// Two brands from the seed CSV (MSR and Patagonia), 20 in stock each.
const STOVE = "COO011"; // MSR PocketRocket 2 Stove
const CREW = "APP007"; // Patagonia Capilene Midweight Crew
// The product the two shoppers race for in the failure test (Soto).
const POT = "COO024";

test("sign up, buy from two brands, see stock drop and the order in My orders", async ({ page }) => {
  await signUp(page, "buyer");
  const stoveBefore = await stockOnPage(page, STOVE);
  const crewBefore = await stockOnPage(page, CREW);

  await addToCart(page, STOVE, 1);
  await addToCart(page, CREW, 2);
  await expect(page.getByRole("link", { name: "Cart, 3 items" })).toBeVisible();

  await page.goto("/cart");
  await expect(page.getByText("PocketRocket 2 Stove")).toBeVisible();
  await expect(page.getByText("Capilene Midweight Crew")).toBeVisible();

  const clickedAt = Date.now();
  await page.getByRole("button", { name: "Checkout" }).click();

  // The bill shows the lines while the trail draws.
  await expect(page.getByRole("heading", { name: "Your bill" })).toBeVisible();
  await expect(page.getByText("Processing payment")).toBeVisible();
  await expect(page.getByRole("cell", { name: /PocketRocket 2 Stove/ })).toBeVisible();

  await expect(page.getByRole("heading", { name: "Payment successful" })).toBeVisible({ timeout: 30_000 });
  expect(Date.now() - clickedAt).toBeGreaterThanOrEqual(3500);
  await expect(page).toHaveURL(/\/checkout\/result\?id=SB-/);
  const reference = (await page.getByText(/^SB-[A-Z2-7]{8}$/).first().innerText()).trim();
  await expect(page.getByText("Total paid")).toBeVisible();
  // The ops notification is not a customer email, so the page never claims one.
  await expect(page.getByText(/email/i)).toHaveCount(0);

  expect(await stockOnPage(page, STOVE)).toBe(stoveBefore - 1);
  expect(await stockOnPage(page, CREW)).toBe(crewBefore - 2);

  await page.goto("/orders");
  const order = page.getByRole("region", { name: `Order ${reference}` });
  await expect(order).toBeVisible();
  await expect(order.getByText("Confirmed")).toHaveCount(2);

  await page.goto("/cart");
  await expect(page.getByRole("heading", { name: "Your cart is empty" })).toBeVisible();
});

test("ordering more than the stock shows the real reason and keeps the item in the cart", async ({
  browser,
}) => {
  const shopperA = await newSignedInPage(browser, "racer-a");
  const shopperB = await newSignedInPage(browser, "racer-b");

  // A puts every remaining pot in the cart, so checkout is allowed for now.
  const stock = await stockOnPage(shopperA, POT);
  test.skip(stock < 2, "Reseed stock (seed loader --reset-stock) to run this test");
  await addToCart(shopperA, POT, stock);
  await shopperA.goto("/cart");
  const checkout = shopperA.getByRole("button", { name: "Checkout" });
  await expect(checkout).toBeEnabled();

  // B buys one first.
  await addToCart(shopperB, POT, 1);
  await shopperB.goto("/cart");
  await shopperB.getByRole("button", { name: "Checkout" }).click();
  await expect(shopperB.getByRole("heading", { name: "Payment successful" })).toBeVisible({ timeout: 30_000 });

  // A's checkout now asks for more than the stock: the workflow rejects it.
  await checkout.click();
  await expect(shopperA.getByRole("heading", { name: "Your order did not go through" })).toBeVisible({
    timeout: 30_000,
  });
  await expect(shopperA.getByText("Insufficient inventory")).toBeVisible();
  await expect(shopperA.getByText("Payment successful")).toHaveCount(0);

  await shopperA.getByRole("link", { name: "Back to cart" }).click();
  await expect(shopperA.getByText(`Only ${stock - 1} in stock. Lower the quantity to check out.`)).toBeVisible();
  await expect(shopperA.getByRole("button", { name: "Checkout" })).toBeDisabled();
});

test("key pages pass an accessibility scan @phone", async ({ page }) => {
  for (const path of ["/", "/brands", "/search?q=pack", "/brands/msr", `/products/${STOVE}`, "/sign-in"]) {
    await page.goto(path);
    await expect(page.getByRole("main")).toBeVisible();
    await page.waitForLoadState("networkidle");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(results.violations.map((v) => `${path}: ${v.id} ${v.nodes.length}`)).toEqual([]);
  }
});

test("a signed-in shopper can review a product once", async ({ page }) => {
  await signUp(page, "reviewer");
  await page.goto(`/products/${CREW}`);
  await page.getByRole("radio", { name: "4 stars" }).check({ force: true });
  await page.getByLabel("Title").fill("Warm on cold mornings");
  await page.getByLabel("Review", { exact: true }).fill("Wore it for three days straight and it still felt fresh.");
  await page.getByRole("button", { name: "Post review" }).click();

  const reviews = page.getByRole("region", { name: "Reviews" });
  await expect(reviews.getByText("Warm on cold mornings")).toBeVisible();
  await expect(reviews.getByText("Thanks, your review is posted.")).toBeVisible();

  // After a reload the page still knows this shopper already reviewed it.
  await page.reload();
  await expect(page.getByRole("region", { name: "Reviews" }).getByText("Thanks, your review is posted.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Post review" })).toHaveCount(0);
});

test("listings load more products while scrolling and show product photos", async ({ page }) => {
  await page.goto("/search");
  const tiles = page.getByRole("main").getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3 }) });
  const status = page.getByText(/^Showing \d+ of \d+ products$/);
  await expect(status).toBeVisible();
  const total = Number((await status.innerText()).match(/of (\d+)/)![1]);
  await expect(tiles).toHaveCount(24);

  // Scrolling to the end keeps loading batches until every product is on the page.
  for (let loaded = 24; loaded < total; loaded = Math.min(loaded + 24, total)) {
    await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
    await expect(tiles).toHaveCount(Math.min(loaded + 24, total));
  }
  await expect(page.getByText(`Showing all ${total} products`)).toBeVisible();
  await expect(page.getByRole("button", { name: "Load more products" })).toHaveCount(0);

  // A product with a photo shows it, and it actually loaded.
  const photo = page.getByRole("main").locator("img").first();
  await photo.scrollIntoViewIfNeeded();
  await expect(photo).toBeVisible();
  expect(await photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
});

test("changing a filter starts the list again", async ({ page }) => {
  await page.goto("/search");
  // Wait for the first batch, or the scroll can happen before the list streams in.
  await expect(page.getByText(/^Showing 24 of \d+ products$/)).toBeVisible();
  await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
  await expect(page.getByText(/^Showing 48 of \d+ products$/)).toBeVisible();
  await page.getByRole("link", { name: /^Shelter/ }).first().click();
  await expect(page).toHaveURL(/category=Shelter/);
  await expect(page.getByText(/^Showing 24 of 50 products$/)).toBeVisible();
});
