import { Router } from "express";
import express from "express";
import * as conversationController from "../controllers/conversationController.js";
import { protect } from "../middleware/authMiddleware.js";
import asyncHandler from "../utils/asyncHandler.js";

const router = Router();
router.use(protect);
router.get("/", asyncHandler(conversationController.getConversations));
router.post("/", asyncHandler(conversationController.createConversation));
router.post("/groups", asyncHandler(conversationController.createGroup));
router.patch("/:conversationId/group", asyncHandler(conversationController.updateGroup));
router.put(
  "/:conversationId/avatar",
  express.raw({ type: () => true, limit: "10mb" }),
  asyncHandler(conversationController.updateGroupAvatar),
);
router.delete("/:conversationId/avatar", asyncHandler(conversationController.removeGroupAvatar));
router.post("/:conversationId/members", asyncHandler(conversationController.addGroupMembers));
router.delete("/:conversationId/members/:memberId", asyncHandler(conversationController.removeGroupMember));

export default router;
