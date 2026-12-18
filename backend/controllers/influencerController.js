
import { influencerSchema } from "../validations/influencerSchema.js";
import {
    createInfluencer as createInfluencerRecord,
    emailExists,
    findInfluencerById,
    listInfluencersWithCouponCount,
    updateInfluencer as updateInfluencerRecord,
} from "../db/repositories/influencers.js";
import { findOrdersByInfluencer } from "../db/repositories/orders.js";
import { isValidId } from "../db/repositories/helpers.js";

// Postgres unique constraint error (23505) -> duplicate email
function isUniqueViolation(error) {
    return error?.code === "23505";
}

// CREATE INFLUENCER


export async function createInfluencer(req, res) {
    try {
        const validation = validateInfluencer(req.body);

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Validation failed.",
                errors: validation.errors,
            });
        }

        const { name, email, contactNumber, status, platform, handle, profileUrl, notes, avatar } =
            validation.data;

        if (await emailExists(email)) {
            return res.status(409).json({
                success: false,
                message: "Email already exists.",
                errors: {
                    email: "This email is already registered.",
                },
            });
        }

        const influencer = await createInfluencerRecord({
            name,
            email,
            contactNumber,
            status: status || "Active",
            platform,
            handle,
            profileUrl,
            notes,
            avatar,
        });

        return res.status(201).json({
            success: true,
            message: "Influencer created successfully.",
            influencer,
        });
    } catch (error) {
        console.error("Create influencer error:", error);

        if (isUniqueViolation(error)) {
            return res.status(409).json({
                success: false,
                message: "Email already exists.",
                errors: {
                    email: "This email is already registered.",
                },
            });
        }

        return res.status(500).json({
            success: false,
            message: "Failed to create influencer.",
        });
    }
}


// GET ALL INFLUENCERS
export async function getAllInfluencers(req, res) {
    try {
        // Har influencer ke saath coupons + assigned discounts ka count
        const influencersWithCount = await listInfluencersWithCouponCount();

        return res.status(200).json({
            success: true,
            total: influencersWithCount.length,
            influencers: influencersWithCount,
        });

    } catch (error) {
        console.error("Get All Influencers Error:", error);

        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch influencers.",
        });
    }
}


// GET SINGLE INFLUENCER
export async function getInfluencerById(req, res) {
  try {
    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid influencer ID",
      });
    }

    const influencer = await findInfluencerById(req.params.id);

    if (!influencer) {
      return res.status(404).json({
        success: false,
        message: "Influencer not found",
      });
    }

    return res.status(200).json({
      success: true,
      influencer,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: "Invalid influencer ID",
    });
  }
}


// UPDATE INFLUENCER
export async function updateInfluencer(req, res) {
    try {
        const validation = validateInfluencer(req.body);

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Validation failed.",
                errors: validation.errors,
            });
        }

        const { name, email, contactNumber, status, platform, handle, profileUrl, notes, avatar } =
            validation.data;

        if (!isValidId(req.params.id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid influencer ID.",
            });
        }

        if (await emailExists(email, { excludeId: req.params.id })) {
            return res.status(409).json({
                success: false,
                message: "Email already exists.",
                errors: {
                    email: "This email is already registered.",
                },
            });
        }

        const updateData = {
            name,
            email,
            contactNumber,
        };

        // Profile fields sirf tab update hon jab request mein bheje gaye hon
        // (purana edit form inhe nahi bhejta — tab purani value bani rahe)
        const profileFields = { platform, handle, profileUrl, notes, avatar };
        for (const [key, value] of Object.entries(profileFields)) {
            if (req.body?.[key] !== undefined) updateData[key] = value;
        }

        if (status !== undefined) {
            updateData.status = status;
        }

        const influencer = await updateInfluencerRecord(
            req.params.id,
            updateData
        );

        if (!influencer) {
            return res.status(404).json({
                success: false,
                message: "Influencer not found.",
            });
        }

        return res.json({
            success: true,
            message: "Influencer updated successfully.",
            influencer,
        });
    } catch (error) {
        console.error("Update influencer error:", error);

        if (isUniqueViolation(error)) {
            return res.status(409).json({
                success: false,
                message: "Email already exists.",
                errors: {
                    email: "This email is already registered.",
                },
            });
        }

        return res.status(500).json({
            success: false,
            message: "Failed to update influencer.",
        });
    }
}

// UPDATE INFLUENCER STATUS
export async function updateInfluencerStatus(req, res) {
  try {
    const { status } = req.body;

    if (!["Active", "Inactive"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Status must be Active or Inactive",
      });
    }

    if (!isValidId(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid influencer ID",
      });
    }

    const influencer = await updateInfluencerRecord(req.params.id, { status });

    if (!influencer) {
      return res.status(404).json({
        success: false,
        message: "Influencer not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: `Influencer ${status.toLowerCase()} successfully`,
      influencer,
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: "Unable to update influencer status",
    });
  }
}

function validateInfluencer(data) {
    const result = influencerSchema.safeParse(data);

    if (!result.success) {
        const errors = {};

        result.error.issues.forEach((issue) => {
            const field = issue.path[0];

            if (field && !errors[field]) {
                errors[field] = issue.message;
            }
        });

        return {
            success: false,
            errors,
        };
    }

    return {
        success: true,
        data: result.data,
    };
}

// GET ORDERS BY INFLUENCER ID
export async function getInfluencerOrders(req, res) {
    try {
        const { id } = req.params;

        // Validate influencer ID
        if (!isValidId(id)) {
            return res.status(400).json({
                success: false,
                message: "Invalid influencer ID.",
            });
        }

        // Check influencer exists
        const influencer = await findInfluencerById(id);

        if (!influencer) {
            return res.status(404).json({
                success: false,
                message: "Influencer not found.",
            });
        }

        // Fetch influencer orders
        const orders = await findOrdersByInfluencer(id);

        return res.status(200).json({
            success: true,
            influencer: {
                id: influencer._id,
                name: influencer.name,
                email: influencer.email,
            },
            total: orders.length,
            orders: orders.map((order) => ({
                _id: order._id,
                shopifyOrderId: order.shopifyOrderId,
                orderNumber: order.orderNumber,
                orderDate: order.orderDate,
                orderValue: order.orderValue,
                currency: order.currency,
                couponCode: order.couponCode,
                orderStatus: order.orderStatus,
                financialStatus: order.financialStatus,
                fulfillmentStatus: order.fulfillmentStatus,
            })),
        });

    } catch (error) {
        console.error("Get Influencer Orders Error:", error);

        return res.status(500).json({
            success: false,
            message: error.message || "Failed to fetch influencer orders.",
        });
    }
}