import { getShopifyContext } from "../lib/shopifyClient.js";
async function shopifyGraphQL(query, variables = {}) {
  const { endpoint: SHOPIFY_ENDPOINT, accessToken: SHOPIFY_ACCESS_TOKEN } =
    await getShopifyContext();

  const endpoint = SHOPIFY_ENDPOINT;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": SHOPIFY_ACCESS_TOKEN,
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!response.ok) {
    throw new Error(
      `Shopify HTTP Error: ${response.status} - ${await response.text()}`
    );
  }

  const result = await response.json();

  if (result.errors?.length) {
    throw new Error(
      result.errors.map((error) => error.message).join("; ")
    );
  }

  return result.data;
}

// Get amount in the order's presentment currency.
// Fallback to shop currency when presentment amount is unavailable.
function getMoneyAmount(moneySet) {
  const amount =
    moneySet?.presentmentMoney?.amount ??
    moneySet?.shopMoney?.amount ??
    0;

  return Number(amount);
}

// Calculate discount allocation code-wise.

function calculateCodeAllocations(order) {
  const codeAllocations = {};

  const allocations = [
    ...(order.lineItems?.nodes || []).flatMap(
      (item) => item.discountAllocations || []
    ),
    ...(order.shippingLines?.nodes || []).flatMap(
      (item) => item.discountAllocations || []
    ),
  ];

  for (const allocation of allocations) {
    const application = allocation.discountApplication;

    if (application?.__typename !== "DiscountCodeApplication") {
      continue;
    }

    const code = application.code;
    if (!code) continue;

    const amount = getMoneyAmount(
      allocation.allocatedAmountSet
    );

    codeAllocations[code] =
      (codeAllocations[code] || 0) + amount;
  }

  // Fallback: agar order mein sirf ek discount code hai
  // aur allocation nahi mila, to total order discount use karo.
  if (
    Object.keys(codeAllocations).length === 0 &&
    order.discountCodes?.length === 1
  ) {
    codeAllocations[order.discountCodes[0]] =
      getMoneyAmount(order.currentTotalDiscountsSet);
  }

  return Object.fromEntries(
    Object.entries(codeAllocations).map(([code, amount]) => [
      code,
      Number(amount.toFixed(2)),
    ])
  );
}


// Format product details.
function formatOrderProducts(lineItems) {
  return (lineItems?.nodes || []).map((item) => {
    const quantity = Number(item.quantity || 0);

    const price = getMoneyAmount(
      item.originalUnitPriceSet
    );

    const lineTotal = price * quantity;

    const discountAmount = (
      item.discountAllocations || []
    ).reduce((total, allocation) => {
      return (
        total +
        getMoneyAmount(allocation.allocatedAmountSet)
      );
    }, 0);

    // Calculate product amount after discount.
    const discountedLineTotal = Math.max(
      0,
      lineTotal - discountAmount
    );

    return {
      productName:
        item.product?.title ||
        item.title ||
        "Deleted Product",

      variantName: item.variant?.title || null,
      sku: item.sku || null,

      quantity,

      // Original unit price.
      price: Number(price.toFixed(2)),

      // Original total before discount.
      lineTotal: Number(lineTotal.toFixed(2)),

      // Product-level discount allocation.
      discountAmount: Number(discountAmount.toFixed(2)),

      // Total after product discount.
      discountedLineTotal: Number(
        discountedLineTotal.toFixed(2)
      ),
    };
  });
}

function escapeShopifySearchValue(value) {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

async function fetchOrdersPage(first, after, discountCode) {
  const query = `
    query GetDiscountOrders($first: Int!, $after: String, $query: String) {
      orders(
        first: $first,
        after: $after,
        query: $query,
        sortKey: CREATED_AT,
        reverse: true
      ) {
        pageInfo {
          hasNextPage
          endCursor
        }

        edges {
          node {
            id
            name
            createdAt
            discountCodes

            currentSubtotalPriceSet {
              shopMoney {
                amount
                currencyCode
              }
              presentmentMoney {
                amount
                currencyCode
              }
            }

            currentTotalPriceSet {
              shopMoney {
                amount
                currencyCode
              }
              presentmentMoney {
                amount
                currencyCode
              }
            }

            currentTotalDiscountsSet {
              shopMoney {
                amount
                currencyCode
              }
              presentmentMoney {
                amount
                currencyCode
              }
            }

            currentShippingPriceSet {
              shopMoney {
                amount
                currencyCode
              }
              presentmentMoney {
                amount
                currencyCode
              }
            }

            currentTotalTaxSet {
              shopMoney {
                amount
                currencyCode
              }
              presentmentMoney {
                amount
                currencyCode
              }
            }

            currentTotalAdditionalFeesSet {
              shopMoney {
                amount
                currencyCode
              }
              presentmentMoney {
                amount
                currencyCode
              }
            }

            currentTotalDutiesSet {
              shopMoney {
                amount
                currencyCode
              }
              presentmentMoney {
                amount
                currencyCode
              }
            }

            lineItems(first: 100) {
              pageInfo {
                hasNextPage
                endCursor
              }
              nodes {
                title
                quantity
                sku

                product {
                  title
                }

                variant {
                  title
                }

                originalUnitPriceSet {
                  shopMoney {
                    amount
                    currencyCode
                  }
                  presentmentMoney {
                    amount
                    currencyCode
                  }
                }

                discountAllocations {
                  allocatedAmountSet {
                    shopMoney {
                      amount
                      currencyCode
                    }
                    presentmentMoney {
                      amount
                      currencyCode
                    }
                  }

                  discountApplication {
                    __typename

                    ... on DiscountCodeApplication {
                      code
                    }
                  }
                }
              }
            }

            shippingLines(first: 10) {
              nodes {
                discountAllocations {
                  allocatedAmountSet {
                    shopMoney {
                      amount
                      currencyCode
                    }
                    presentmentMoney {
                      amount
                      currencyCode
                    }
                  }

                  discountApplication {
                    __typename

                    ... on DiscountCodeApplication {
                      code
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  `;

  const search = discountCode
    ? `discount_code:"${escapeShopifySearchValue(discountCode)}"`
    : null;
  const data = await shopifyGraphQL(query, { first, after, query: search });
  const connection = data?.orders;

  if (!connection) {
    throw new Error("Shopify did not return orders.");
  }

  const orders = [];

  for (const { node } of connection.edges || []) {
    if (!node.discountCodes?.length) continue;

    const codeAllocations = calculateCodeAllocations(node);
    const products = formatOrderProducts(node.lineItems);

    const currency =
      node.currentTotalPriceSet?.presentmentMoney?.currencyCode ||
      node.currentTotalPriceSet?.shopMoney?.currencyCode ||
      "INR";

    const money = {
      currency,
      subtotal: getMoneyAmount(node.currentSubtotalPriceSet),
      totalPrice: getMoneyAmount(node.currentTotalPriceSet),
      totalDiscount: getMoneyAmount(node.currentTotalDiscountsSet),
      shipping: getMoneyAmount(node.currentShippingPriceSet),
      tax: getMoneyAmount(node.currentTotalTaxSet),
      additionalFees: getMoneyAmount(node.currentTotalAdditionalFeesSet),
      duties: getMoneyAmount(node.currentTotalDutiesSet),
    };

    orders.push({
      id: node.id,
      orderName: node.name,
      createdAt: node.createdAt,
      discountCodes: node.discountCodes,
      ...Object.fromEntries(
        Object.entries(money).map(([key, value]) => [
          key,
          typeof value === "number" ? Number(value.toFixed(2)) : value,
        ])
      ),
      codeAllocations,
      products,
      productsPageInfo: node.lineItems?.pageInfo || {
        hasNextPage: false,
        endCursor: null,
      },
    });
  }

  return { orders, pageInfo: connection.pageInfo };
}

export async function getDiscountOrderProductsPage(orderId, after = null) {
  const query = `
    query GetDiscountOrderProducts($orderId: ID!, $first: Int!, $after: String) {
      node(id: $orderId) {
        ... on Order {
          lineItems(first: $first, after: $after) {
            pageInfo {
              hasNextPage
              endCursor
            }
            nodes {
              title
              quantity
              sku

              product {
                title
              }

              variant {
                title
              }

              originalUnitPriceSet {
                shopMoney {
                  amount
                  currencyCode
                }
                presentmentMoney {
                  amount
                  currencyCode
                }
              }

              discountAllocations {
                allocatedAmountSet {
                  shopMoney {
                    amount
                    currencyCode
                  }
                  presentmentMoney {
                    amount
                    currencyCode
                  }
                }
              }
            }
          }
        }
      }
    }
  `;

  const data = await shopifyGraphQL(query, {
    orderId,
    first: 25,
    after,
  });
  const lineItems = data?.node?.lineItems;

  if (!lineItems) {
    throw new Error("Shopify did not return order products.");
  }

  return {
    products: formatOrderProducts(lineItems),
    pageInfo: lineItems.pageInfo,
  };
}

export async function getDiscountOrdersPage({
  first = 10,
  after = null,
  discountCode = "",
} = {}) {
  return fetchOrdersPage(first, after, discountCode);
}

export async function getOrdersWithDiscounts(first = 50) {
  const orders = [];
  let after = null;
  let hasNextPage = true;

  while (hasNextPage) {
    const page = await fetchOrdersPage(first, after, "");
    orders.push(...page.orders);
    hasNextPage = page.pageInfo.hasNextPage;
    after = page.pageInfo.endCursor;

    if (hasNextPage && !after) {
      throw new Error("Missing Shopify pagination cursor.");
    }
  }

  return orders;
}
