import mongoose from "mongoose";

const twoFactorSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    secretEncrypted: { type: String, default: null },
    pendingSecretEncrypted: { type: String, default: null },
    setupExpiresAt: { type: Date, default: null },
    pendingAttempts: { type: Number, default: 0 },
    lastUsedCounter: { type: Number, default: -1 },
    failedAttempts: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 30,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: { type: String, select: false },
    firebaseUid: { type: String, unique: true, sparse: true, select: false },
    avatarUrl: { type: String, default: "" },
    lastSeen: { type: Date, default: Date.now },
    twoFactor: {
      type: twoFactorSchema,
      default: () => ({}),
      select: false,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export default mongoose.model("User", userSchema);
