import { deleteOrdersByShopifyIds } from "../db/repositories/orders.js";
import { markShopUninstalled, deleteShopToken } from "../lib/shopifyTokens.js";

// verifyShopifyWebhook pehle HMAC check karta hai aur req.shop set karta hai.

// app/uninstalled — token turant hata do (data shop/redact par delete hoga)
export async function handleAppUninstalled(req, res) {
  try {
    await markShopUninstalled(req.shop);
    console.log(`App uninstalled from ${req.shop}`);
    return res.status(200).end();
  } catch (error) {
    console.error("app/uninstalled error:", error);
    return res.status(500).end();
  }
}

// customers/data_request — store ke customer ka data maanga gaya hai.
// Yeh app Shopify customers ki personal info (naam, email, address) save nahi karta;
// sirf order id / amount / coupon code rakhta hai. Isliye kuch bhejna nahi hai.
export async function handleCustomersDataRequest(req, res) {
  console.log(`customers/data_request received for ${req.shop}`);
  return res.status(200).end();
}

// customers/redact — customer ka data delete karna hai.
// Customer se linked orders ko hata dete hain.
export async function handleCustomersRedact(req, res) {
  try {
    const payload = JSON.parse(req.body.toString("utf8") || "{}");
    // Order webhook mein shopifyOrderId = String(order.id) save hota hai
    const orderIds = (payload.orders_to_redact || []).map((id) => String(id));

    if (orderIds.length) {
      await deleteOrdersByShopifyIds(orderIds);
    }

    console.log(`customers/redact processed for ${req.shop}: ${orderIds.length} orders`);
    return res.status(200).end();
  } catch (error) {
    console.error("customers/redact error:", error);
    return res.status(500).end();
  }
}

// shop/redact — uninstall ke 48 ghante baad: is store ka saara data delete karo
export async function handleShopRedact(req, res) {
  try {
    // shops row delete -> ON DELETE CASCADE se influencers, coupons,
    // assignments, orders aur activity logs sab delete
    await deleteShopToken(req.shop);

    console.log(`shop/redact: all data deleted for ${req.shop}`);
    return res.status(200).end();
  } catch (error) {
    console.error("shop/redact error:", error);
    return res.status(500).end();
  }
}
