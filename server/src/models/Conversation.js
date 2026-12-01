import mongoose from "mongoose";

const conversationSchema = new mongoose.Schema(
  {
    participants: [
      { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    ],
    directKey: { type: String, select: false },
    isGroup: { type: Boolean, default: false },
    groupName: { type: String, trim: true, default: null },
    groupDescription: { type: String, trim: true, maxlength: 500, default: "" },
    groupAvatarUrl: { type: String, default: "" },
    groupAdmins: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    lastMessage: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Message",
      default: null,
    },
  },
  { timestamps: true },
);

conversationSchema.index({ participants: 1 });
conversationSchema.index(
  { directKey: 1 },
  {
    unique: true,
    partialFilterExpression: { directKey: { $type: "string" } },
  },
);

export default mongoose.model("Conversation", conversationSchema);
