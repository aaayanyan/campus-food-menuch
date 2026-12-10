// Vercel Function for POST /api/orders (same URL the frontend has always used).
// All logic lives in server/orders.mjs so local development behaves identically.
import { handleOrderRequest } from "../server/orders.mjs";

export default function handler(request, response) {
  return handleOrderRequest(request, response);
}
