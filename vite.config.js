import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

import { ordersApiMiddleware } from "./server/orders.mjs";

function ordersApiPlugin() {
  return {
    name: "orders-api",
    configureServer(server) {
      server.middlewares.use(ordersApiMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(ordersApiMiddleware());
    },
  };
}

export default defineConfig(({ mode }) => {
  // Make the server-only Supabase variables from .env available to the orders API in
  // `vite` / `vite preview`. Real environment variables win. These are NOT exposed to the
  // browser: Vite only exposes variables prefixed with VITE_, and nothing here uses `define`.
  const env = loadEnv(mode, process.cwd(), "");
  for (const key of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) {
    if (env[key] && process.env[key] === undefined) process.env[key] = env[key];
  }

  return {
    plugins: [react(), ordersApiPlugin()],
  };
});
