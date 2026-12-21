import { importPastOrders } from "./orderAttributionService.js";
import { listActiveShops } from "../db/repositories/shops.js";
import { runWithShop } from "../lib/tenantContext.js";

/**
 * Har installed store ke liye: Shopify webhooks is server tak pahunchein ya na pahunchein (localhost, purana webhook URL),
 * coupon wale orders har kuch minute mein Shopify se khud sync ho jaate hain.
 *  - Startup par: pichhle 60 din ke orders (jo chhoot gaye hon)
 *  - Phir har ORDER_SYNC_INTERVAL_MINUTES (default 5) par: pichhle kuch ghanton mein bane / badle orders
 * ORDER_SYNC_INTERVAL_MINUTES=0 se band.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export function startOrderSync() {
  const minutes = Number(process.env.ORDER_SYNC_INTERVAL_MINUTES ?? 5);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    console.log("Order sync disabled (ORDER_SYNC_INTERVAL_MINUTES=0).");
    return;
  }

  let running = false;

  const sync = async (options) => {
    if (running) return;
    running = true;
    try {
      for (const shop of await listActiveShops()) {
        // Ek store ka error baaki stores ka sync na roke
        try {
          const result = await runWithShop(shop, () => importPastOrders(shop, options));
          if (result.matched) {
            console.log(`Order sync ${shop}: ${result.matched} coupon order(s) updated (scanned ${result.scanned}).`);
          }
        } catch (error) {
          console.error(`Order sync failed for ${shop}:`, error.message);
        }
      }
    } catch (error) {
      console.error("Order sync failed:", error.message);
    } finally {
      running = false;
    }
  };

  sync({ since: new Date(Date.now() - 60 * DAY_MS), dateField: "created_at" });

  // Overlap rakha hai taaki server ruk kar chale to bhi koi order na chhoote
  const lookbackMs = Math.max(minutes * 60 * 1000 * 3, 6 * 60 * 60 * 1000);
  const timer = setInterval(
    () => sync({ since: new Date(Date.now() - lookbackMs), dateField: "updated_at" }),
    minutes * 60 * 1000
  );
  timer.unref();
}
