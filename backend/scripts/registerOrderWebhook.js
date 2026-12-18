
import "dotenv/config";

const SHOPIFY_STORE = process.env.SHOPIFY_STORE;
const SHOPIFY_ADMIN_TOKEN = process.env.SHOPIFY_ADMIN_TOKEN;

const SHOPIFY_API_VERSION =
    process.env.SHOPIFY_API_VERSION ||
    process.env.API_VERSION ||
    "2026-10";

const WEBHOOK_URL =
    process.env.SHOPIFY_ORDER_WEBHOOK_URL ||
    "https://discount-management.onrender.com/api/webhooks/shopify/orders/create";

if (!SHOPIFY_STORE || !SHOPIFY_ADMIN_TOKEN) {
    console.error(
        "Missing SHOPIFY_STORE or SHOPIFY_ADMIN_TOKEN in .env"
    );
    process.exit(1);
}

// Normalize store domain
const storeDomain = SHOPIFY_STORE
    .replace(/^https?:\/\//, "")
    .replace(/\/+$/, "");

const graphqlUrl =
    `https://${storeDomain}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`;

async function shopifyGraphQL(query, variables = {}) {
    const response = await fetch(graphqlUrl, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "X-Shopify-Access-Token": SHOPIFY_ADMIN_TOKEN,
        },
        body: JSON.stringify({
            query,
            variables,
        }),
    });

    const result = await response.json();

    if (!response.ok || result.errors?.length) {
        throw new Error(
            JSON.stringify(result.errors || result, null, 2)
        );
    }

    return result.data;
}

async function registerOrderWebhook() {
    try {
        console.log("Checking existing Shopify webhooks...");

        // Check whether this exact webhook already exists
        const existingQuery = `
            query {
                webhookSubscriptions(first: 100) {
                    nodes {
                        id
                        topic
                        uri
                    }
                }
            }
        `;

        const existingData = await shopifyGraphQL(existingQuery);

        const subscriptions =
            existingData?.webhookSubscriptions?.nodes || [];

        const existingWebhook = subscriptions.find(
            (webhook) =>
                webhook.topic === "ORDERS_CREATE" &&
                webhook.uri === WEBHOOK_URL
        );

        if (existingWebhook) {
            console.log("ORDERS_CREATE webhook already registered.");
            console.log("Webhook ID:", existingWebhook.id);
            console.log("Webhook URL:", existingWebhook.uri);
            return;
        }

        console.log("Registering ORDERS_CREATE webhook...");

        const mutation = `
            mutation webhookSubscriptionCreate(
                $topic: WebhookSubscriptionTopic!,
                $webhookSubscription: WebhookSubscriptionInput!
            ) {
                webhookSubscriptionCreate(
                    topic: $topic,
                    webhookSubscription: $webhookSubscription
                ) {
                    webhookSubscription {
                        id
                        topic
                        uri
                    }
                    userErrors {
                        field
                        message
                    }
                }
            }
        `;

        const variables = {
            topic: "ORDERS_CREATE",
            webhookSubscription: {
                uri: WEBHOOK_URL,
            },
        };

        const data = await shopifyGraphQL(mutation, variables);

        const result = data?.webhookSubscriptionCreate;

        if (result?.userErrors?.length) {
            console.error(
                "Shopify Webhook Registration Errors:",
                result.userErrors
            );
            process.exitCode = 1;
            return;
        }

        if (!result?.webhookSubscription) {
            throw new Error("Shopify did not return a webhook subscription.");
        }

        console.log("Webhook registered successfully!");
        console.log("Webhook ID:", result.webhookSubscription.id);
        console.log("Topic:", result.webhookSubscription.topic);
        console.log("URL:", result.webhookSubscription.uri);

    } catch (error) {
        console.error("Webhook Registration Failed:", error.message);
        process.exitCode = 1;
    }
}

registerOrderWebhook();
