import { getShopifyContext } from "../lib/shopifyClient.js";
function mapDiscountType(typename) {
  if (typename === "DiscountCodeBasic") return "Amount / Percentage Off";
  if (typename === "DiscountCodeBxgy") return "Buy X Get Y";
  if (typename === "DiscountCodeFreeShipping") return "Free Shipping";
  return typename || "Code Discount";
}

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
    const errText = await response.text();
    throw new Error(`Shopify HTTP ${response.status}: ${errText}`);
  }

  const json = await response.json();
  if (json.errors?.length) {
    throw new Error(json.errors.map((e) => e.message).join("; "));
  }
  return json.data;
}

export async function getAllDiscountCodes(first = 50) {
  const query = `
    query GetDiscountCodes($first: Int!, $after: String) {
      codeDiscountNodes(first: $first, after: $after) {
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          id
          codeDiscount {
            __typename
            ... on DiscountCodeBasic {
              title
              status
              codes(first: 10) { nodes { code } }
            }
            ... on DiscountCodeBxgy {
              title
              status
              codes(first: 10) { nodes { code } }
            }
            ... on DiscountCodeFreeShipping {
              title
              status
              codes(first: 10) { nodes { code } }
            }
          }
        }
      }
    }
  `;

  const nodes = [];
  let after = null;
  let hasNextPage = true;

  while (hasNextPage) {
    const data = await shopifyGraphQL(query, { first, after });
    const connection = data?.codeDiscountNodes;
    if (!connection) {
      throw new Error("Shopify did not return discount codes.");
    }

    nodes.push(...(connection.nodes || []));
    hasNextPage = connection.pageInfo?.hasNextPage === true;
    after = connection.pageInfo?.endCursor || null;
    if (hasNextPage && !after) {
      throw new Error("Shopify did not return a cursor for the next discount page.");
    }
  }

  return nodes.map((node) => {
    const cd = node.codeDiscount || {};
    const codes = (cd.codes?.nodes || []).map((c) => c.code);
    return {
      id: node.id,
      name: cd.title || "Untitled Discount",
      code: codes.length ? codes.join(", ") : "—",
      type: mapDiscountType(cd.__typename),
      status: cd.status || "UNKNOWN",
    };
  });
}

export async function deactivateDiscountById(id) {
  const mutation = `
    mutation DeactivateDiscountCode($id: ID!) {
      discountCodeDeactivate(id: $id) {
        codeDiscountNode {
          id
          codeDiscount {
            ... on DiscountCodeBasic { title status }
            ... on DiscountCodeBxgy { title status }
            ... on DiscountCodeFreeShipping { title status }
          }
        }
        userErrors {
          field
          code
          message
        }
      }
    }
  `;

  const data = await shopifyGraphQL(mutation, { id });
  const payload = data.discountCodeDeactivate;
  const userErrors = payload?.userErrors || [];

  if (userErrors.length > 0) {
    return {
      id,
      success: false,
      status: null,
      message: userErrors.map((u) => u.message).join("; "),
    };
  }

  return {
    id,
    success: true,
    status: payload?.codeDiscountNode?.codeDiscount?.status || "EXPIRED",
    message: "Deactivated successfully",
  };
}

export async function activateDiscountById(id) {
  const mutation = `
    mutation ActivateDiscountCode($id: ID!) {
      discountCodeActivate(id: $id) {
        codeDiscountNode {
          id
          codeDiscount {
            ... on DiscountCodeBasic { title status }
            ... on DiscountCodeBxgy { title status }
            ... on DiscountCodeFreeShipping { title status }
          }
        }
        userErrors {
          field
          code
          message
        }
      }
    }
  `;

  const data = await shopifyGraphQL(mutation, { id });
  const payload = data?.discountCodeActivate;
  const userErrors = payload?.userErrors || [];

  if (userErrors.length > 0) {
    return {
      id,
      success: false,
      status: null,
      message: userErrors.map((userError) => userError.message).join("; "),
    };
  }

  const status = payload?.codeDiscountNode?.codeDiscount?.status;
  if (!status) {
    throw new Error("Shopify did not return the activated discount status.");
  }

  return {
    id,
    success: true,
    status,
    message: "Activated successfully",
  };
}