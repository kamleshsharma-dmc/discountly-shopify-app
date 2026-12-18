import "dotenv/config";

const SHOPIFY_STORE = process.env.SHOPIFY_STORE;
const SHOPIFY_ADMIN_TOKEN = process.env.SHOPIFY_ADMIN_TOKEN;

const SHOPIFY_API_VERSION =
    process.env.SHOPIFY_API_VERSION ||
    process.env.API_VERSION ||
    "2026-10";

const DELETE_WEBHOOK_URL =
    process.env.SHOPIFY_DISCOUNT_DELETE_WEBHOOK_URL ||
    "https://discount-management.onrender.com/api/webhooks/shopify/discounts/delete";

const TOPIC =
    process.env.SHOPIFY_DISCOUNT_DELETE_TOPIC || "DISCOUNTS_DELETE";

if (!SHOPIFY_STORE || !SHOPIFY_ADMIN_TOKEN) {
    console.error(
        "Missing SHOPIFY_STORE or SHOPIFY_ADMIN_TOKEN in .env"
    );
    process.exit(1);
}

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

async function registerDeleteWebhook() {
    try {
        console.log("Checking existing Shopify webhooks...");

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
                webhook.topic === TOPIC &&
                webhook.uri === DELETE_WEBHOOK_URL
        );

        if (existingWebhook) {
            console.log(`${TOPIC} webhook already registered.`);
            console.log("Webhook ID:", existingWebhook.id);
            console.log("Webhook URL:", existingWebhook.uri);
            return;
        }

        console.log(`Registering ${TOPIC} webhook...`);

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

        const data = await shopifyGraphQL(mutation, {
            topic: TOPIC,
            webhookSubscription: {
                uri: DELETE_WEBHOOK_URL,
            },
        });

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

        console.log("Delete webhook registered successfully!");
        console.log("Webhook ID:", result.webhookSubscription.id);
        console.log("Topic:", result.webhookSubscription.topic);
        console.log("URL:", result.webhookSubscription.uri);
    } catch (error) {
        console.error("Webhook Registration Failed:", error.message);
        process.exitCode = 1;
    }
}

registerDeleteWebhook();