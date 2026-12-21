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

const SHOPS = [
  {
    email: "seller@example.com",
    name: "Demo Seller",
    shop: "Yaba Style & Tech",
    products: [
      ["Men's lightweight running shoes", "Sports", 24_500, 18, "Breathable mesh trainers with a cushioned sole for road running and the gym. Sizes 40 to 46. Good for beginners and daily joggers."],
      ["Women's trail running shoes", "Sports", 28_900, 9, "Grippy outsole for dusty and wet paths, padded collar, reflective details for early-morning runs."],
      ["Adjustable dumbbell set (2 × 10 kg)", "Sports", 39_000, 6, "Chrome handles with spin-lock collars and plates. Build strength at home without a gym membership."],
      ["Ankara print shirt", "Fashion", 12_500, 25, "Short-sleeve cotton shirt in a bold Ankara print. Breathable for Lagos heat, smart enough for owambe."],
      ["Adire tie-dye kaftan", "Fashion", 18_000, 12, "Hand-dyed indigo adire kaftan from Abeokuta, loose fit, unisex. A thoughtful gift."],
      ["Leather crossbody bag", "Fashion", 21_000, 7, "Genuine leather bag with adjustable strap and zip pocket. Fits a phone, wallet and power bank."],
      ["Wireless earbuds with charging case", "Electronics", 16_500, 30, "Bluetooth 5.3, 24 hours with the case, touch controls, clear calls. Great for commuting."],
      ["20,000 mAh power bank", "Electronics", 19_900, 22, "Charges a phone about four times. Two USB ports and USB-C fast charging, for NEPA-proof days."],
      ["Smart watch with heart-rate monitor", "Electronics", 34_000, 4, "Tracks steps, sleep and heart rate, shows WhatsApp notifications, a week of battery."],
      ["Mini rechargeable fan", "Electronics", 8_500, 40, "Quiet desk fan with three speeds and an 8-hour battery. Keeps you cool when the light goes."],
      ["Laptop backpack, water-resistant", "Fashion", 23_500, 0, "Padded 15.6-inch laptop pocket, USB charging port, water-resistant fabric for rainy season."],
      ["Yoga mat with carry strap", "Sports", 11_000, 15, "6 mm non-slip mat, easy to clean. For yoga, stretching and home workouts."],
    ],
  },
  {
    email: "mama.home@example.com",
    name: "Mama Home",
    shop: "Mama's Home & Kitchen",
    products: [
      ["Non-stick cooking pot set (3 pieces)", "Home", 32_000, 8, "Three non-stick pots with glass lids, for jollof, stew and soups. Easy to wash."],
      ["Ceramic dinner plates (set of 6)", "Home", 15_500, 14, "Classic white ceramic plates, dishwasher-safe. A practical housewarming gift."],
      ["Scented soy candle, vanilla", "Home", 6_500, 35, "Hand-poured soy candle, about 30 hours of burn time. A small gift for mum or a friend."],
      ["Throw pillow covers (set of 2)", "Home", 7_800, 20, "Woven covers with an Aso-oke inspired pattern. Refresh a living room for little money."],
      ["Shea butter body cream", "Beauty", 4_500, 50, "Unrefined Nigerian shea butter whipped with coconut oil. Deep moisture for dry harmattan skin."],
      ["Black soap face wash", "Beauty", 3_800, 45, "Traditional African black soap, gentle on oily and acne-prone skin."],
      ["Gift box: skincare set", "Beauty", 14_000, 10, "Shea cream, black soap and a body oil in a gift box. A ready-made gift for mum, sister or wife."],
      ["Ofada rice, 5 kg", "Groceries", 9_800, 25, "Locally grown, unpolished ofada rice with its earthy aroma. Perfect with ayamase."],
      ["Premium honey, 1 litre", "Groceries", 7_200, 18, "Raw, unprocessed honey from Oyo State beekeepers."],
      ["Spice gift hamper", "Groceries", 12_000, 3, "Suya spice, curry, thyme, crayfish and pepper soup spice in a woven basket. A gift for the cook in the family."],
      ["Ground coffee from Jos Plateau, 500 g", "Groceries", 8_900, 12, "Medium roast Arabica grown on the Jos Plateau. Smooth and chocolatey."],
      ["Electric kettle, 1.7 litres", "Home", 13_500, 9, "Boils quickly, switches off automatically, stainless steel. For tea, pap and instant noodles."],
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
    for (const [title, category, price, stock, description] of shop.products) {
      await client.query(
        `INSERT INTO products (seller_id, slug, title, description, category, price, stock)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (slug) DO UPDATE SET title = EXCLUDED.title, description = EXCLUDED.description,
           category = EXCLUDED.category, price = EXCLUDED.price, stock = EXCLUDED.stock, active = true, updated_at = now()`,
        [rows[0].id, slugFor(title), title, description, category, naira(price), stock],
      );
      count += 1;
    }
  }
  await client.query("COMMIT");
  console.log(`Demo data ready: 1 shopper, ${SHOPS.length} shops, ${count} products.`);
} catch (error) {
  await client.query("ROLLBACK");
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
