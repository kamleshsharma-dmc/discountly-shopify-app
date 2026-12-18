import {
  getAllDiscountCodes,
  deactivateDiscountById,
  activateDiscountById,
} from "../models/discountModel.js";
import {
  readActivityLogs,
  appendActivityLogs,
  clearActivityLogs,
} from "../models/activityLogModel.js";

export async function listDiscounts(req, res) {
  try {
    const discounts = await getAllDiscountCodes(50);
    res.json({ discounts });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

export async function bulkDeactivateDiscounts(req, res) {
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) {
    return res
      .status(400)
      .json({ error: "Please select at least one discount code." });
  }

  let currentDiscounts = [];
  try {
    currentDiscounts = await getAllDiscountCodes(50);
  } catch {
    // Agar lookup fail ho tab bhi ID ke saath log likha ja sakta hai
  }

  const results = [];
  const logEntries = [];
  const timestamp = new Date().toISOString();

  for (const id of ids) {
    const meta = currentDiscounts.find((d) => d.id === id);
    try {
      const outcome = await deactivateDiscountById(id);
      results.push(outcome);
      logEntries.push({
        time: timestamp,
        id,
        name: meta?.name || id,
        code: meta?.code || "—",
        success: outcome.success,
        message: outcome.message,
      });
    } catch (err) {
      const failed = {
        id,
        success: false,
        status: null,
        message: err.message,
      };
      results.push(failed);
      logEntries.push({
        time: timestamp,
        id,
        name: meta?.name || id,
        code: meta?.code || "—",
        success: false,
        message: err.message,
      });
    }
  }

  await appendActivityLogs(logEntries);
  res.json({ results });
}

export async function bulkActivateDiscounts(req, res) {
  const { ids } = req.body;
  if (!Array.isArray(ids) || ids.length === 0) {
    return res
      .status(400)
      .json({ error: "Please select at least one discount code." });
  }

  let currentDiscounts = [];
  try {
    currentDiscounts = await getAllDiscountCodes(50);
  } catch {
    // Keep the activation result available even if metadata lookup fails.
  }

  const results = [];
  const logEntries = [];
  const timestamp = new Date().toISOString();

  for (const id of ids) {
    const meta = currentDiscounts.find((discount) => discount.id === id);
    try {
      const outcome = await activateDiscountById(id);
      results.push(outcome);
      logEntries.push({
        time: timestamp,
        id,
        name: meta?.name || id,
        code: meta?.code || "—",
        success: outcome.success,
        message: outcome.message,
      });
    } catch (err) {
      const failed = {
        id,
        success: false,
        status: null,
        message: err.message,
      };
      results.push(failed);
      logEntries.push({
        time: timestamp,
        id,
        name: meta?.name || id,
        code: meta?.code || "—",
        success: false,
        message: err.message,
      });
    }
  }

  await appendActivityLogs(logEntries);
  res.json({ results });
}

export async function getActivityLog(req, res) {
  try {
    const logs = await readActivityLogs();
    res.json({ logs });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

export async function deleteActivityLog(req, res) {
  try {
    await clearActivityLogs();
    res.json({ logs: [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}