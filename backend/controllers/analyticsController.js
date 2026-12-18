
import {
  getDiscountOrderProductsPage,
  getDiscountOrdersPage,
  getOrdersWithDiscounts,
} from "../models/analyticsModel.js";

export async function getDiscountOrders(req, res) {
  const { after = null, discountCode = "" } = req.query;
  if (
    (after !== null &&
      (typeof after !== "string" || after.length > 2048)) ||
    typeof discountCode !== "string" ||
    discountCode.length > 255
  ) {
    return res.status(400).json({ message: "Invalid orders page cursor or discount code." });
  }

  try {
    const page = await getDiscountOrdersPage({
      first: 10,
      after,
      discountCode: discountCode.trim(),
    });

    return res.status(200).json({
      success: true,
      orders: page.orders,
      pageInfo: page.pageInfo,
    });
  } catch (error) {
    console.error("Analytics Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
}

export async function getDiscountOrderProducts(req, res) {
  const { orderId } = req.params;
  const { after = null } = req.query;

  if (
    !/^gid:\/\/shopify\/Order\/\d+$/.test(orderId) ||
    (after !== null &&
      (typeof after !== "string" || after.length > 2048))
  ) {
    return res.status(400).json({ message: "Invalid order ID or product cursor." });
  }

  try {
    const page = await getDiscountOrderProductsPage(orderId, after);
    return res.status(200).json(page);
  } catch (error) {
    console.error("Order Products Error:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
}


export async function getDiscountAnalytics(req, res) {
  try {
    const orders = await getOrdersWithDiscounts();

    const analytics = {};

    for (const order of orders) {
      for (const code of [...new Set(order.discountCodes)]) {
        if (!analytics[code]) {
          analytics[code] = {
            discountCode: code,
            totalOrders: 0,
            currencies: {},
          };
        }

        const currency = order.currency;

        if (!analytics[code].currencies[currency]) {
          analytics[code].currencies[currency] = {
            revenue: 0,
            discountAmount: 0,
          };
        }

        const currencyData = analytics[code].currencies[currency];

        currencyData.revenue += order.totalPrice;

        // Exact discount allocation for this code
        currencyData.discountAmount +=
          order.codeAllocations[code] || 0;

        analytics[code].totalOrders++;
      }
    }

    const result = Object.values(analytics).map((item) => ({
      ...item,
      currencies: Object.fromEntries(
        Object.entries(item.currencies).map(([currency, values]) => [
          currency,
          {
            revenue: Number(values.revenue.toFixed(2)),
            discountAmount: Number(
              values.discountAmount.toFixed(2)
            ),
          },
        ])
      ),
    }));

    return res.json({
      success: true,
      totalOrders: orders.length,
      totalDiscountCodes: result.length,
      analytics: result,
    });

  } catch (error) {
    console.error("Discount Analytics Error:", error);

    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
}

