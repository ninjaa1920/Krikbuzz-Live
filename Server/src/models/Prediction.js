import mongoose from "mongoose";

const predictionSchema = new mongoose.Schema(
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
    cycle: {
      type: Number,
      required: true,
      default: 1,
    },
    innings: {
      type: Number,
      enum: [1, 2],
      required: true,
    },
    over: {
      type: Number,
      required: true,
      min: 1,
    },
    predictedRuns: {
      type: Number,
      required: true,
      min: 0,
      max: 60,
    },
    actualRuns: {
      type: Number,
      default: null,
    },
    pointsAwarded: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ["pending", "scored"],
      default: "pending",
    },
  },
  { timestamps: true }
);

// Atomic guard: 1 prediction per user per over per match cycle
predictionSchema.index(
  { matchId: 1, userId: 1, cycle: 1, innings: 1, over: 1 },
  { unique: true }
);

// Fast lookup when an over finishes and we score everyone's pending picks
predictionSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1, status: 1 });

export const Prediction = mongoose.model("Prediction", predictionSchema);