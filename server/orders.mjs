import { OrderValidationError, validateOrderItems } from "./order-validation.mjs";
import { saveOrder } from "./order-store.mjs";

const maxBodyBytes = 16 * 1024;

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(JSON.stringify(payload));
}

async function readJsonBody(request) {
  if (!request.headers["content-type"]?.toLowerCase().startsWith("application/json")) {
    throw new RequestError(415, "Order data must be sent as JSON.");
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBodyBytes) {
      throw new RequestError(413, "Order data is too large.");
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new RequestError(400, "Order data is not valid JSON.");
  }
}

/**
 * Handles one POST /api/orders request (Node-style request/response objects).
 * Shared by the Vercel function (api/orders.js), `vite` / `vite preview`, and `npm start`,
 * so every environment validates and stores orders the same way.
 */
export async function handleOrderRequest(request, response) {
  if (request.method !== "POST") {
    response.setHeader("allow", "POST");
    sendJson(response, 405, { error: "Use POST to place an order." });
    return;
  }

  try {
    const body = await readJsonBody(request);
    const items = validateOrderItems(body);
    const order = await saveOrder(items);
    sendJson(response, 201, { order });
  } catch (error) {
    if (error instanceof RequestError || error instanceof OrderValidationError) {
      sendJson(response, error.status, { error: error.message });
      return;
    }
    console.error("Could not save order:", error);
    sendJson(response, 500, { error: "The order could not be saved. Please try again." });
  }
}

// Local development / `npm start`: routes /api/* requests; everything else falls through.
export function ordersApiMiddleware() {
  return async (request, response, next) => {
    let pathname;
    try {
      pathname = new URL(request.url, "http://localhost").pathname;
    } catch {
      sendJson(response, 400, { error: "Invalid request URL." });
      return;
    }

    if (!pathname.startsWith("/api/")) {
      next();
      return;
    }
    if (pathname !== "/api/orders") {
      sendJson(response, 404, { error: "API endpoint not found." });
      return;
    }

    await handleOrderRequest(request, response);
  };
}
