// Creates (or resets) the demo shopper, two demo shops and their products.
// Safe to run again: accounts and products are matched by email and slug.
import { randomBytes, scrypt } from "node:crypto";
import pg from "pg";

const password = process.env.SEED_DEMO_PASSWORD?.trim();
if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL (see .env.example).");
  process.exit(1);
}
if (!password || password.length < 8) {
  console.error("Set SEED_DEMO_PASSWORD (8+ characters) for the demo accounts.");
  process.exit(1);
}

// Same format as src/lib/password.ts.
const hashPassword = (plain) =>
  new Promise((resolve, reject) => {
    const salt = randomBytes(16);
    scrypt(plain.normalize("NFKC"), salt, 64, { N: 32_768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(`scrypt$${salt.toString("base64")}$${key.toString("base64")}`),
    );
  });

const naira = (amount) => amount * 100;

// Photos are in public/products, from Unsplash (unsplash.com/license).
const SHOPS = [
  {
    email: "seller@example.com",
    name: "Demo Seller",
    shop: "Yaba Style & Tech",
    products: [
      ["Men's lightweight running shoes", "Sports", 24_500, 18, "Breathable mesh trainers with a cushioned sole for road running and the gym. Sizes 40 to 46. Good for beginners and daily joggers.", "mens-running-shoes"],
      ["Women's trail running shoes", "Sports", 28_900, 9, "Grippy outsole for dusty and wet paths, padded collar, reflective details for early-morning runs.", "womens-trail-shoes"],
      ["Adjustable dumbbell set (2 × 10 kg)", "Sports", 39_000, 6, "Chrome handles with spin-lock collars and plates. Build strength at home without a gym membership.", "dumbbells"],
      ["Ankara print shirt", "Fashion", 12_500, 25, "Short-sleeve cotton shirt in a bold Ankara print. Breathable for Lagos heat, smart enough for owambe.", "ankara-shirt"],
      ["Classic white snapback cap", "Fashion", 7_500, 20, "Structured cotton cap with an adjustable strap. Keeps the Lagos sun off and goes with everything.", "white-cap"],
      ["Leather crossbody bag", "Fashion", 21_000, 7, "Genuine leather bag with adjustable strap and zip pocket. Fits a phone, wallet and power bank.", "crossbody-bag"],
      ["Wireless earbuds with charging case", "Electronics", 16_500, 30, "Bluetooth 5.3, 24 hours with the case, touch controls, clear calls. Great for commuting.", "earbuds"],
      ["20,000 mAh power bank", "Electronics", 19_900, 22, "Charges a phone about four times. Two USB ports and USB-C fast charging, for NEPA-proof days.", "power-bank"],
      ["Smart watch with heart-rate monitor", "Electronics", 34_000, 4, "Tracks steps, sleep and heart rate, shows WhatsApp notifications, a week of battery.", "smart-watch"],
      ["Over-ear wireless headphones", "Electronics", 27_500, 11, "Soft cushions, 30 hours of battery, folds flat, with a mic for calls. Shuts out the noise on the commute.", "headphones"],
      ["Laptop backpack, water-resistant", "Fashion", 23_500, 0, "Padded 15.6-inch laptop pocket, USB charging port, water-resistant fabric for rainy season.", "laptop-backpack"],
      ["Yoga mat with carry strap", "Sports", 11_000, 15, "6 mm non-slip mat, easy to clean. For yoga, stretching and home workouts.", "yoga-mat"],
    ],
  },
  {
    email: "mama.home@example.com",
    name: "Mama Home",
    shop: "Mama's Home & Kitchen",
    products: [
      ["Non-stick cooking pot set (3 pieces)", "Home", 32_000, 8, "Three non-stick pots with glass lids, for jollof, stew and soups. Easy to wash.", "pot-set"],
      ["Ceramic dinner plates (set of 6)", "Home", 15_500, 14, "Hand-glazed blue-grey ceramic plates, dishwasher-safe. A practical housewarming gift.", "dinner-plates"],
      ["Scented soy candle, vanilla", "Home", 6_500, 35, "Hand-poured soy candle, about 30 hours of burn time. A small gift for mum or a friend.", "candle"],
      ["Throw pillow covers (set of 2)", "Home", 7_800, 20, "Woven covers with an Aso-oke inspired pattern. Refresh a living room for little money.", "pillows"],
      ["Shea butter body cream", "Beauty", 4_500, 50, "Unrefined Nigerian shea butter whipped with coconut oil. Deep moisture for dry harmattan skin.", "shea-butter"],
      ["Handmade soap bars (set of 2)", "Beauty", 3_800, 45, "Cold-process soap made with shea butter and palm kernel oil. Gentle on dry and oily skin.", "black-soap"],
      ["Gift box: skincare set", "Beauty", 14_000, 10, "Shea cream, black soap and a body oil in a gift box. A ready-made gift for mum, sister or wife.", "skincare-gift"],
      ["Ofada rice, 5 kg", "Groceries", 9_800, 25, "Locally grown, unpolished ofada rice with its earthy aroma. Perfect with ayamase.", "ofada-rice"],
      ["Premium honey, 1 litre", "Groceries", 7_200, 18, "Raw, unprocessed honey from Oyo State beekeepers.", "honey"],
      ["Spice gift hamper", "Groceries", 12_000, 3, "Suya spice, curry, thyme, crayfish and pepper soup spice in a woven basket. A gift for the cook in the family.", "spice-hamper"],
      ["Ground coffee from Jos Plateau, 500 g", "Groceries", 8_900, 12, "Medium roast Arabica grown on the Jos Plateau. Smooth and chocolatey.", "coffee"],
      ["Stainless steel kettle, 2.5 litres", "Home", 9_500, 9, "Classic stovetop kettle for gas and electric cookers. For tea, pap and instant noodles.", "kettle"],
    ],
  },
];

const slugFor = (title) => `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")}-demo`;

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query("BEGIN");
  const hash = await hashPassword(password);
  await client.query(
    `INSERT INTO users (name, email, password_hash) VALUES ('Demo Shopper', 'shopper@example.com', $1)
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    [hash],
  );
  let count = 0;
  for (const shop of SHOPS) {
    const { rows } = await client.query(
      `INSERT INTO users (name, email, password_hash, shop_name) VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, shop_name = EXCLUDED.shop_name
       RETURNING id`,
      [shop.name, shop.email, hash, shop.shop],
    );
    for (const [title, category, price, stock, description, image] of shop.products) {
      await client.query(
        `INSERT INTO products (seller_id, slug, title, description, category, price, stock, image_url)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, description = EXCLUDED.description,
           category = EXCLUDED.category, price = EXCLUDED.price, stock = EXCLUDED.stock,
           image_url = EXCLUDED.image_url, active = true, updated_at = now()`,
        [rows[0].id, slugFor(title), title, description, category, naira(price), stock, `/products/${image}.jpg`],
      );
      count += 1;
    }
  }
  // Demo products dropped from this list since an earlier seed are hidden.
  const slugs = SHOPS.flatMap((shop) => shop.products.map(([title]) => slugFor(title)));
  await client.query("UPDATE products SET active = false WHERE slug LIKE '%-demo' AND slug <> ALL($1::text[])", [slugs]);
  await client.query("COMMIT");
  console.log(`Demo data ready: 1 shopper, ${SHOPS.length} shops, ${count} products.`);
} catch (error) {
  await client.query("ROLLBACK");
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
