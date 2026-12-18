import { getShopifyContext } from "../lib/shopifyClient.js";
const GET_DISCOUNT_TYPES_QUERY = `
  query GetDiscountTypes {
    __type(name: "Discount") {
      name
      kind
      possibleTypes {
        name
        description
      }
    }
  }
`;

export async function getShopifyDiscountTypes() {
  const { endpoint: SHOPIFY_ENDPOINT, accessToken: SHOPIFY_ACCESS_TOKEN } =
    await getShopifyContext();

  const response = await fetch(
    SHOPIFY_ENDPOINT,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": SHOPIFY_ACCESS_TOKEN,
      },
      body: JSON.stringify({
        query: GET_DISCOUNT_TYPES_QUERY,
      }),
    }
  );

  const result = await response.json();

  if (!response.ok || result.errors?.length) {
    throw new Error(
      result.errors?.[0]?.message || "Shopify GraphQL API failed"
    );
  }

  const possibleTypes = result.data?.__type?.possibleTypes || [];

  return possibleTypes.map((type) => ({
    id: type.name,
    shopifyType: type.name,
    title: type.name,
    description: type.description || "",
  }));
}
