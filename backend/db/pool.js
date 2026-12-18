import pg from "pg";

// NUMERIC (paise/amount) ko JS number ke roop mein lo, string nahi
pg.types.setTypeParser(1700, (value) => (value === null ? null : Number(value)));
// BIGINT count ko number banao
pg.types.setTypeParser(20, (value) => (value === null ? null : Number(value)));

function sslConfig(connectionString) {
  const flag = String(process.env.DATABASE_SSL || "auto").toLowerCase();
  if (flag === "true") return { rejectUnauthorized: false };
  if (flag === "false") return false;

  // auto: Render ka External URL (…render.com) SSL maangta hai,
  // Internal URL (dpg-xxxx-a) ko SSL ki zaroorat nahi.
  try {
    const host = new URL(connectionString).hostname;
    return host.endsWith(".render.com") ? { rejectUnauthorized: false } : false;
  } catch {
    return false;
  }
}

const connectionString = process.env.DATABASE_URL;

export const pool = new pg.Pool({
  connectionString,
  ssl: connectionString ? sslConfig(connectionString) : false,
  max: Number(process.env.DATABASE_POOL_MAX || 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

pool.on("error", (error) => {
  console.error("PostgreSQL pool error:", error.message);
});

export function query(text, params) {
  return pool.query(text, params);
}

// Kai queries ek saath: sab chalein ya koi nahi
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function connectDB() {
  if (!connectionString) {
    throw new Error("DATABASE_URL is missing in .env file");
  }
  await pool.query("SELECT 1");
  console.log("PostgreSQL connected");
}
