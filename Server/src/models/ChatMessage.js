import mongoose from "mongoose";

const chatMessageSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      ref: "Match",
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    senderName: {
      type: String,
      required: true,
      trim: true,
    },
    senderRole: {
      type: String,
      enum: ["fan", "admin"],
      default: "fan",
    },
    text: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 280,
    },
  },
  { timestamps: true }
);

// Fast lookup for loading the newest messages when a fan opens the match room
chatMessageSchema.index({ matchId: 1, createdAt: -1 });

export const ChatMessage = mongoose.model("ChatMessage", chatMessageSchema);