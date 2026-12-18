
import { fetchCollectionsService } from "../services/collectionService.js";

export async function getCollections(req, res) {
  try {
    const collections = await fetchCollectionsService();

    return res.status(200).json({
      success: true,
      message: "Collections fetched successfully",
      total: collections.length,
      collections,
    });
  } catch (error) {
    console.error("Get Collections Error:", error.message);

    return res.status(500).json({
      success: false,
      message: error.message || "Failed to fetch collections",
    });
  }
}
