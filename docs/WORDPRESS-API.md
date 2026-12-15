# WordPress REST integration (read-only, V2)

The app exposes read-only JSON endpoints that a WordPress site can call server to server.
They return ledger and module figures; they never write.

## Status

The key is intentionally not set yet. With `WORDPRESS_API_KEY` empty, every endpoint returns 500 and serves nothing. The owner will add the key later, when the WordPress site is ready.

## Setup

1. In the app's server environment (Hostinger env vars, or the Supabase/Node env the app runs with),
   set `WORDPRESS_API_KEY` to a long random string. Never put it in the repo or in browser code.
2. In WordPress, store the same value in `wp-config.php` as a constant and call the API from PHP:

```php
define('EDGY_API_KEY', 'paste-the-same-random-string');
function edgy_get($resource) {
  $res = wp_remote_get('https://YOUR-APP-DOMAIN/api/wp/v1/' . $resource, [
    'headers' => ['Authorization' => 'Bearer ' . EDGY_API_KEY],
    'timeout' => 15,
  ]);
  if (is_wp_error($res) || wp_remote_retrieve_response_code($res) !== 200) return null;
  return json_decode(wp_remote_retrieve_body($res), true);
}
// Example: $balances = edgy_get('balances');
```

## Endpoints (all GET, all need the bearer token)

| Path | Returns |
| --- | --- |
| `/api/wp/v1/status` | service name and version |
| `/api/wp/v1/balances` | every ledger account with its net debit balance |
| `/api/wp/v1/trial-balance` | total debit, total credit and `is_balanced` (must be true) |
| `/api/wp/v1/dtf-stock` | pieces and value per DTF size/type |
| `/api/wp/v1/assets` | fixed assets with cost, accumulated depreciation and net book value |

Errors return JSON `{ "ok": false, "error": "..." }` with status 401 (bad or missing token),
404 (unknown resource), 500 (server or database problem). A missing key fails closed with 500.

## Not yet

- Writes from WordPress (creating orders or customers) are not exposed. Orders still post through
  the existing app until they are wired to the ledger. Add write endpoints only after that, each one
  going through the database posting functions so the rules still hold.
- Keep the key out of WordPress themes and plugins that other people can edit.
