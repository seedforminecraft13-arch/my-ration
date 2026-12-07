const fs = require("node:fs");
const { createHash } = require("node:crypto");
const { gunzipSync } = require("node:zlib");

function inspectMagnit(html) {
  const block = [
    ...html.matchAll(
      /<script\b[^>]*\btype="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi,
    ),
  ]
    .map((match) => {
      try {
        return JSON.parse(match[1]);
      } catch {
        return null;
      }
    })
    .find((record) => record?.["@type"] === "Product");
  const fallback = html.match(
    /storeDefaultValue:\{address:"([^"]+)"[^\n]*?externalId:\{owner:"OWNER_MAGNIT",storeCode:"(\d+)"/,
  );
  const links = [...html.matchAll(/href="([^"]+)"/g)].map((match) =>
    match[1].replace(/&amp;/g, "&"),
  );
  const declaredShop = block?.offers?.availableAtOrFrom;
  return {
    format: "magnit-product-html",
    sku: block?.sku,
    name: block?.name,
    price: block?.offers?.price,
    currency: block?.offers?.priceCurrency,
    availability: block?.offers?.availability,
    publishedOfferLocation:
      typeof declaredShop === "object"
        ? declaredShop?.identifier || declaredShop?.name || null
        : declaredShop || null,
    fallbackStoreCode: fallback?.[2],
    fallbackStoreAddress: fallback?.[1],
    linkedProductStoreCodes: [
      ...new Set(
        links
          .filter(
            (url) => /^\/product\//.test(url) && !url.includes("/reviews"),
          )
          .map((url) =>
            new URL(url, "https://magnit.ru").searchParams.get("shopCode"),
          )
          .filter(Boolean),
      ),
    ].sort(),
  };
}

function inspectShopoclick(input) {
  const data = JSON.parse(input);
  const dates = [...new Set(data.prices.map((row) => row.date))].sort();
  const stores = new Set(data.stores.map((row) => row.id));
  const products = new Set(data.products.map((row) => row.id));
  return {
    format: "shopoclick-example",
    city: data.city,
    generatedAt: data.generated_at,
    currency: data.currency,
    products: products.size,
    stores: stores.size,
    observations: data.prices.length,
    dates,
    resolvedReferences: data.prices.filter(
      (row) => stores.has(row.store_id) && products.has(row.product_id),
    ).length,
    storesWithAddress: data.stores.filter((row) => row.address).length,
    fields: [...new Set(data.prices.flatMap(Object.keys))].sort(),
  };
}

for (const path of process.argv.slice(2)) {
  const bytes = fs.readFileSync(path);
  const content = (
    bytes[0] === 31 && bytes[1] === 139 ? gunzipSync(bytes) : bytes
  ).toString("utf8");
  const result = content.trimStart().startsWith("{")
    ? inspectShopoclick(content)
    : inspectMagnit(content);
  console.log(
    JSON.stringify({
      file: path.split("/").at(-1),
      sha256: createHash("sha256").update(bytes).digest("hex"),
      ...result,
    }),
  );
}
