const phoenix = "https://perp-api.phoenix.trade";
const solana = "https://api.mainnet-beta.solana.com";
const slotProvider = "https://solana-rpc.publicnode.com";

const marketReads = new Set([
  "/v1/view/exchange/market/BTC",
  "/v1/market/BTC/mark-price",
  "/v1/collateral/assets",
  "/v1/view/market/SOL",
]);
const traderRead =
  /^\/v1\/trader\/(?:state\/[1-9A-HJ-NP-Za-km-z]{32,44}|[1-9A-HJ-NP-Za-km-z]{32,44}\/twap)$/;

const slotRequest = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "getSlot",
  params: [{ commitment: "processed" }],
});

export function createPublicRead(transport: typeof fetch): typeof fetch {
  return async (resource, request) => {
    if (typeof resource !== "string")
      throw new Error("Unsupported public read");
    const url = new URL(resource);
    const phoenixRead =
      url.origin === phoenix &&
      request?.method === "GET" &&
      ((url.search === "" && marketReads.has(url.pathname)) ||
        (url.search === "?traderPdaIndex=0" && traderRead.test(url.pathname)));
    const slotRead =
      url.href === solana + "/" &&
      request?.method === "POST" &&
      request.body === slotRequest;
    if (!phoenixRead && !slotRead) throw new Error("Unsupported public read");

    // The browser uses this public RPC only for the SDK's address-free slot reference.
    return transport(slotRead ? slotProvider : resource, {
      ...(slotRead
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: slotRequest,
          }
        : { method: "GET" }),
      signal: request?.signal ?? null,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
  };
}

export const publicRead = createPublicRead((resource, request) =>
  fetch(resource, request),
);
