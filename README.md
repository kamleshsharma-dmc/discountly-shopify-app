# Discountly — Campaign-led influencer discount management (Shopify public app)

Backend: Node.js (Express + PostgreSQL) · Frontend: React (Vite), Shopify admin ke andar embedded.

## Blueprint update: kya naya hai

Ab poora flow campaign ke through chalta hai:
**Campaign → Influencers → har influencer ka unique code → Activate/Schedule → Performance → Deactivate**

| Module | Kya mila |
|---|---|
| **Campaigns** | 5-step wizard (Details → Discount → Influencers → Codes preview → Review), aur Draft / Schedule / Activate now. Edit, Duplicate, Pause, Resume, Complete aur Templates bhi. Campaign page par Overview, Influencers, Discount codes, Performance aur Activity tabs hain. |
| **Discount types** | Amount off (percentage/fixed, all/products/collections), Buy X Get Y, Free shipping. Saath mein min order value ya quantity, total usage limit, ek customer ek baar, segments / specific customers eligibility, combinations aur one-time/subscription. |
| **Codes** | Unique codes: purana format (`PREFIX+NAME+VALUE`), random, ya social handle. Preview mein codes edit kar sakte hain, aur store ke saare codes se duplicate check hota hai. |
| **Bulk actions** | Publish, Activate, Deactivate, Sync, Delete: selected codes par, ya current filter ke saare codes par. Ye background job mein chalte hain aur progress dikhti hai. **100 mein se 96 success hon to baaki 4 ke reasons aur "Retry eligible failures" button dikhta hai.** |
| **Individual control** | Ek code ko baaki campaign ko chhede bina activate/deactivate kar sakte hain (Shopify redeem code add/remove se). |
| **Influencers** | Profile mein platform, handle, profile URL aur notes. Profile page par saare campaigns, codes, orders, revenue, discount aur commission ek jagah. CSV/Excel import server par validate hota hai, row-wise errors dikhte hain, aur seedha campaign mein assign ho sakta hai. Export bhi hai. |
| **Dashboard** | Campaign-centric cards, filters (date/campaign/status), campaign, influencer aur code performance, trend chart, alerts aur notifications. Purana Shopify discount overview neeche waise hi hai. |
| **Reports** | Campaign-wise, influencer-wise aur code-wise reports, CSV export, aur pichhle 60 din ke orders ka import. |
| **Activity logs** | Kisne, kab, kya kiya, kitne records par, aur result kya raha. Shopify admin mein seedha kiye gaye changes bhi dikhte hain. |
| **Permissions** | Owner / Admin / Manager / Viewer roles (Settings → Users & permissions). Bulk actions, delete, pause/complete aur settings sirf admin kar sakta hai. |
| **Commission + Portal** | Har code par commission (% of revenue ya fixed per order). Influencer ke liye ek private read-only portal link (`/portal/<token>`). |

### Kaise kaam karta hai (cron ke bina)
- **Ek campaign = ek Shopify code discount** (shared rule), aur har influencer ka apna redeem code. Rule badalne par ek hi call mein saare codes update ho jaate hain.
- **Scheduled activation aur deactivation** Shopify khud karta hai, kyunki discount par `startsAt`/`endsAt` set hote hain. Discountly apna status agli request par update kar leta hai.
- **Bulk jobs** PostgreSQL mein save hote hain (`bulk_jobs`, `bulk_job_items`). App ke andar ka worker job bante hi use utha leta hai, Shopify throttling ko handle karta hai, aur restart ke baad adhoore jobs resume karta hai.
- **Shopify admin mein manual change** hone par `discounts/update` aur `discounts/delete` webhooks Discountly ko update karte hain aur activity log likhte hain.
- **Orders** `orders/create`, `orders/updated` aur `orders/cancelled` webhooks se influencer, code aur campaign se jud jaate hain.

### Reporting ki definitions (har screen par same)
- **Orders**: non-cancelled orders jin par Discountly code laga.
- **Revenue**: net sales, yaani discount aur refund ke baad, tax/shipping ke bina, **shop currency** mein. Multi-currency orders bhi shop currency mein convert hote hain.
- **Discount**: Discountly codes se diya gaya discount.
- **Commission**: har code ke rule ke hisaab se.

### Purana data
Migration `002_campaign_platform.sql` server start par apne aap chalti hai. Isse:
- Purane campaign coupons se campaigns ban jaate hain.
- Purane orders unke campaign se jud jaate hain.
- Purana Discounts page, Activity log, Influencer report aur purana campaign form sab chalte rehte hain. Purani grouped list `/campaigns/classic` par hai.

### Shopify ki limits (client ko batayein)
- Shopify code discounts mein **"maximum discount amount" cap nahi hota**. Iske liye Shopify Function banana padega.
- Campaign ka usage limit **poore campaign** par lagta hai (saare codes milakar), kyunki codes ek shared discount par hain. "Ek customer ek baar" wala limit support hota hai.
- Jin codes par orders aa chuke hain unhe delete nahi kiya ja sakta (reports ka data bachane ke liye). Unhe deactivate karein.
- Agar campaign ke saare live codes deactivate kar diye jaayein, to poora campaign "paused" ho jaata hai.

### Deploy ke baad zaroori steps
1. `shopify app deploy`: naya scope `read_customers` aur naye webhooks (`orders/updated`, `orders/cancelled`, `discounts/update`) push karne ke liye.
2. Merchant ek baar app kholkar naya scope approve kare.
3. Frontend redeploy karein. `vercel.json` mein `/portal/*` ka rewrite add ho gaya hai.

---

## Setup (pehle jaisa)

Backend: Node.js (Express + PostgreSQL) · Frontend: React (Vite), Shopify admin ke andar embedded.

## Kya badla (private -> public app)

| Pehle | Ab |
|---|---|
| `.env` mein ek `SHOPIFY_STORE` + `SHOPIFY_ADMIN_TOKEN` | Har store ka apna token PostgreSQL ki `shops` table mein, install par **token exchange** se (expiring offline token + refresh) |
| Username/password login (`ADMIN_USER`) | Shopify **App Bridge session token** — merchant Shopify admin se seedha andar |
| MongoDB, data sab ek saath | **PostgreSQL**; har table mein `shop` column, har query `WHERE shop = $1` se scoped (`db/repositories/`) |
| Webhooks scripts se ek store par | `shopify.app.toml` mein declared, har install par apne aap |
| GDPR webhooks nahi | `customers/data_request`, `customers/redact`, `shop/redact` + `app/uninstalled` |

### Important files
- `backend/lib/sessionToken.js` — App Bridge JWT verify
- `backend/lib/shopifyTokens.js` — token exchange, refresh, uninstall
- `backend/lib/shopifyClient.js` — current shop ka GraphQL endpoint + token
- `backend/lib/tenantContext.js` — request ka current shop (AsyncLocalStorage)
- `backend/db/migrations/001_init.sql` — saari tables
- `backend/db/migrate.js` — server start par migrations apne aap
- `backend/db/repositories/` — saari SQL queries (store-scoped)
- `backend/scripts/importFromMongo.js` — purana MongoDB data PostgreSQL mein (ek baar)
- `backend/middleware/shopifySession.js` — saare `/api` routes ka auth
- `backend/controllers/appWebhookController.js` — uninstall + GDPR webhooks
- `frontend/src/services/shopifyFetch.js` — har API call mein session token
- `shopify.app.toml` — scopes, webhooks, URLs

## Cron jobs
App mein koi cron / scheduled job nahi hai. Token refresh request ke waqt hota hai,
aur baaki sab (orders, discount delete, uninstall, GDPR) Shopify webhooks se.

## Render par PostgreSQL

1. Render Dashboard -> **New -> Postgres**: Name `discount-manager-db`, Region **Singapore**
   (backend bhi isi region mein), Instance type: testing ke liye Free (30 din), live ke liye Basic.
2. Database page -> **Connect**: *Internal Database URL* aur *External Database URL* copy karo.

## Render par Backend (Web Service)

1. **New -> Web Service** -> GitHub repo chuno.
2. Settings:
   - Root Directory: `backend`
   - Region: database wala hi (Singapore)
   - Build Command: `npm install`
   - Start Command: `npm start`  (start par tables apne aap banti hain)
   - Health Check Path: `/health`
3. **Environment** mein: `DATABASE_URL` (= Internal Database URL), `SHOPIFY_API_KEY`,
   `SHOPIFY_API_SECRET`, `SHOPIFY_API_VERSION`, `FRONTEND_URL`, `NODE_ENV=production`.
4. Deploy ke baad backend ka URL (`https://xxx.onrender.com`) `shopify.app.toml` ke webhook URLs
   aur frontend ke `VITE_API_BASE_URL` mein daalo.

## Local development
```bash
cd backend
cp .env.example .env        # DATABASE_URL = Render ka External URL (ya local Postgres)
npm install
npm run migrate             # tables banao
npm run dev
```

## Purana MongoDB data laana (sirf ek baar)
```bash
cd backend
npm install --no-save mongodb
MONGO_URI="mongodb+srv://..." DATABASE_URL="<External Database URL>" \
  node scripts/importFromMongo.js your-store.myshopify.com
```
Influencers, coupons, assignments, orders aur activity logs naye UUID ke saath copy hote hain.
Script ek hi baar chalao (dobara chalane par activity logs double ho jayenge).

## Shopify app setup
1. Partner Dashboard / Dev Dashboard mein app banao, distribution **Shopify App Store**.
2. `shopify.app.toml` mein `client_id`, `application_url` (frontend URL) aur `YOUR-BACKEND-DOMAIN` replace karo:
   ```bash
   npm i -g @shopify/cli
   shopify app config link
   shopify app deploy      # scopes + webhooks push
   ```
3. Frontend (`frontend/.env.example`): `VITE_API_BASE_URL` aur `VITE_SHOPIFY_API_KEY`, Vercel par deploy.
4. Development store par install karke test karo.

## App Store submit karne se pehle
- Paid app hai to **Shopify Billing API / Shopify App Pricing** lagao (off-platform billing allowed nahi).
- Orders 60 din se purane chahiye to `read_all_orders` scope ki approval maango.
- Listing: icon, screenshots, privacy policy URL, support email, demo video, test instructions.
- Partner account mein identity verification.
- `vercel.json` mein `frame-ancestors` wildcard (`*.myshopify.com`) hai; strict per-shop header chahiye to frontend ko backend se serve karo.

