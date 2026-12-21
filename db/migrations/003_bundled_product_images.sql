-- Product photos may also be files shipped with the site, under /products/.
ALTER TABLE products DROP CONSTRAINT products_image_url_check;
ALTER TABLE products ADD CONSTRAINT products_image_url_check
  CHECK (image_url IS NULL OR image_url LIKE 'https://%' OR image_url ~ '^/products/[a-z0-9-]+\.(jpg|png|webp)$');
