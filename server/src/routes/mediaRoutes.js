import { Router } from "express";
import * as messageController from "../controllers/messageController.js";
import { protect } from "../middleware/authMiddleware.js";
import asyncHandler from "../utils/asyncHandler.js";

const router = Router();
router.use(protect);
router.get("/:fileId", asyncHandler(messageController.getMedia));
router.get("/:fileId/download", asyncHandler(messageController.getMedia));

export default router;
