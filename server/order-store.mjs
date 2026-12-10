import { createClient } from "@supabase/supabase-js";

let supabase;

// The client is created on first use (not at import time) so the app still starts, and
// shows a clear server-side error, if the environment variables have not been set yet.
// The service-role key stays on the server: it is only ever read from process.env here.
function getSupabase() {
  if (supabase) return supabase;

  const url = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) {
    throw new Error(
      "Missing SUPABASE_URL and/or SUPABASE_SERVICE_ROLE_KEY. " +
        "Set them in .env for local development, or in the Vercel project's environment variables.",
    );
  }

  supabase = createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return supabase;
}

/**
 * Saves an order and all of its items atomically.
 *
 * `items` must already be validated: [{ name, price, quantity }] with prices taken from the
 * approved menu (see order-validation.mjs). The order row and every item row are written by
 * the `create_order` Postgres function in a single transaction, so a failure part-way through
 * leaves nothing behind. The function also computes `total` and `item_count` itself.
 *
 * Resolves to the same shape the API has always returned: { id, createdAt, total, itemCount, items }.
 */
export async function saveOrder(items) {
  const { data, error } = await getSupabase().rpc("create_order", {
    p_items: items.map(({ name, price, quantity }) => ({ name, unit_price: price, quantity })),
  });

  if (error) {
    throw new Error(`Supabase create_order failed: ${error.message} (code: ${error.code ?? "n/a"})`);
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.id !== "string") {
    throw new Error("Supabase create_order did not return the saved order.");
  }

  return {
    id: row.id,
    createdAt: new Date(row.created_at).toISOString(),
    total: row.total,
    itemCount: row.item_count,
    items,
  };
}
