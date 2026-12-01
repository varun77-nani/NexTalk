import { Router } from "express";
import * as authController from "../controllers/authController.js";
import { protect } from "../middleware/authMiddleware.js";
import asyncHandler from "../utils/asyncHandler.js";

const router = Router();
router.post("/signup", asyncHandler(authController.signup));
router.post("/login", asyncHandler(authController.login));
router.post("/google", asyncHandler(authController.googleLogin));
router.post(
  "/2fa/login/verify",
  asyncHandler(authController.verifyLoginTwoFactor),
);
router.post(
  "/2fa/login/cancel",
  asyncHandler(authController.cancelLoginTwoFactor),
);
router.get(
  "/2fa",
  protect,
  asyncHandler(authController.getTwoFactorStatus),
);
router.post(
  "/2fa/setup",
  protect,
  asyncHandler(authController.beginTwoFactorSetup),
);
router.post(
  "/2fa/setup/verify",
  protect,
  asyncHandler(authController.verifyTwoFactorSetup),
);
router.post(
  "/2fa/disable",
  protect,
  asyncHandler(authController.disableTwoFactor),
);
router.post("/logout", asyncHandler(authController.logout));
router.get("/me", protect, asyncHandler(authController.getMe));

export default router;
