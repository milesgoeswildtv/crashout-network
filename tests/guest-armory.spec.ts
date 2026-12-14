import { expect, test } from "@playwright/test";
test("Guest Łist shares the central shop and filters its signature families", async ({
  page,
}) => {
  const rows = [
    {
      fighter_id: "samoxic",
      weapon_id: "samoxic_lighter",
      display_name: "FLASHPØINT",
    },
    {
      fighter_id: "wescoastin",
      weapon_id: "wescoastin_dog_tags",
      display_name: "UNLEASHED",
    },
  ];
  await page.route("**/rest/v1/**", (route) => {
    const path = new URL(route.request().url()).pathname.split("/").pop();
    const data =
      path === "network_destination_catalog_v1"
        ? [{ slug: "guest-list", game_key: "guest-list", name: "Guest Łist" }]
        : path === "guest_weapon_families"
          ? rows
          : [];
    return route.fulfill({ json: data, headers: { "Access-Control-Allow-Origin": "*" } });
  });
  await page.goto("/#shop/guest-list");
  await expect(
    page.getByRole("heading", { name: "SIGNATURE ARMØRY" }),
  ).toBeVisible();
  await page.getByLabel("Fighter", { exact: true }).selectOption("wescoastin");
  await expect(page.getByRole("heading", { name: "UNLEASHED" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "FLASHPØINT" })).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "BUNDLES", exact: true }).click();
  await expect(page.getByText("No published bundles.")).toBeVisible();
});
