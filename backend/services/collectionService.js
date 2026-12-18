import { getShopifyContext } from "../lib/shopifyClient.js";
const COLLECTIONS_QUERY = `
  query GetCollections($first: Int!, $after: String) {
    collections(
      first: $first
      after: $after
      query: "published_status:published"
    ) {
      edges {
        cursor
        node {
          id
          title
          handle
          description
          image {
            url
            altText
          }
          productsCount {
            count
          }
        }
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`;

export async function fetchCollectionsService() {
  const { endpoint: SHOPIFY_ENDPOINT, accessToken: SHOPIFY_ACCESS_TOKEN } =
    await getShopifyContext();

  const endpoint =
    SHOPIFY_ENDPOINT;

  let collections = [];
  let hasNextPage = true;
  let cursor = null;

  while (hasNextPage) {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": SHOPIFY_ACCESS_TOKEN,
      },
      body: JSON.stringify({
        query: COLLECTIONS_QUERY,
        variables: {
          first: 250,
          after: cursor,
        },
      }),
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.errors?.[0]?.message || "Shopify API request failed"
      );
    }

    if (result.errors?.length) {
      throw new Error(
        result.errors.map((error) => error.message).join(", ")
      );
    }

    const collectionData = result.data?.collections;

    if (!collectionData) {
      throw new Error("Shopify collections data not found");
    }

    const currentCollections = collectionData.edges.map(({ node }) => ({
      id: node.id,
      title: node.title,
      handle: node.handle,
      description: node.description,
      image: node.image?.url || null,
      imageAlt: node.image?.altText || "",
      productsCount: node.productsCount?.count ?? 0,
    }));

    collections.push(...currentCollections);

    hasNextPage = collectionData.pageInfo.hasNextPage;
    cursor = collectionData.pageInfo.endCursor;
  }

  return collections;
}
