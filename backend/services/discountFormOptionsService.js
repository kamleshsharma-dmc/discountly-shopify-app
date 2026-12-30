import { getShopifyContext } from "../lib/shopifyClient.js";
const PAGE_SIZE = 50;

const optionQueries = {
  products: `
    query DiscountProducts($first: Int!, $after: String, $query: String!) {
      products(first: $first, after: $after, query: $query) {
        edges {
          cursor
          node {
            id
            title
            vendor
            featuredImage {
              url
              altText
            }
          }
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }
  `,
  customers: `
    query DiscountCustomers($first: Int!, $after: String, $query: String) {
      customers(first: $first, after: $after, query: $query) {
        edges {
          cursor
          node {
            id
            displayName
            defaultEmailAddress {
              emailAddress
            }
          }
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }
  `,
  customerSegments: `
    query DiscountCustomerSegments($first: Int!, $after: String) {
      segments(first: $first, after: $after) {
        edges {
          cursor
          node {
            id
            name
          }
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }
  `,
};

function escapeSearchTerm(search) {
  return String(search || "")
    .trim()
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"');
}

// Har shabd prefix search banta hai ("k" se "Koepp" bhi mile); operators aur field filters hata diye jaate hain
export function customerSearch(search) {
  const words = String(search || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}@._+\-\s]/gu, " ")
    .split(/\s+/)
    .map((word) => word.replace(/^-+/, ""))
    .filter(Boolean);
  return words.length ? words.map((word) => `${word}*`).join(" ") : null;
}

function customerOption(node) {
  const email = node.defaultEmailAddress?.emailAddress || "";
  const title = node.displayName || email || `Customer ${node.id.split("/").pop()}`;
  return { id: node.id, title, subtitle: email === title ? "" : email };
}

/** Pehle se chune hue customers ke naam (campaign mein sirf IDs save hoti hain) */
export async function fetchCustomersByIds(ids) {
  const data = await shopifyGraphql(
    `query DiscountCustomersByIds($ids: [ID!]!) {
      nodes(ids: $ids) {
        ... on Customer {
          id
          displayName
          defaultEmailAddress {
            emailAddress
          }
        }
      }
    }`,
    { ids }
  );
  return { options: data.nodes.filter((node) => node?.id).map(customerOption) };
}

async function shopifyGraphql(query, variables) {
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
      body: JSON.stringify({ query, variables }),
    }
  );
  const result = await response.json();

  if (!response.ok || result.errors?.length) {
    throw new Error(
      result.errors?.map((error) => error.message).join(", ") ||
        "Shopify API request failed"
    );
  }

  return result.data;
}


export async function fetchDiscountFormOptions(
  resource,
  search = "",
  after = null
) {
  const query = optionQueries[resource];

  if (!query) {
    throw new Error("Unsupported discount form option.");
  }

  let shopifySearch = null;

  if (resource === "products") {
    const term = escapeSearchTerm(search);

    // Search active products using Shopify's general search.
    shopifySearch = term
      ? `status:active ${term}`
      : "status:active";
  }

  if (resource === "customers") shopifySearch = customerSearch(search);

  const data = await shopifyGraphql(query, {
    first: resource === "customerSegments" ? 250 : PAGE_SIZE,
    after,
    query: shopifySearch,
  });

  const connectionName =
    resource === "customerSegments" ? "segments" : resource;

  const connection = data?.[connectionName];

  if (!connection) {
    throw new Error("Shopify returned no discount form options.");
  }

  const options = connection.edges.map(({ node }) => {
    if (resource === "customers") return customerOption(node);

    if (resource === "products") {
      return {
        id: node.id,
        title: node.title,
        subtitle: node.vendor || "",
        image: node.featuredImage?.url || null,
      };
    }

    return {
      id: node.id,
      title: node.name,
      subtitle: "",
    };
  });

  return {
    options,
    pageInfo: connection.pageInfo,
  };
}

