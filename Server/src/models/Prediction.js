import mongoose from "mongoose";

export const PREDICTION_BUCKETS = ["0-5", "6-10", "11+"];

export function getRunsBucket(runs) {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

export function scoreBucketPrediction(predictedBucket, actualRuns) {
  const actualBucket = getRunsBucket(actualRuns);
  const predIdx = PREDICTION_BUCKETS.indexOf(predictedBucket);
  const actualIdx = PREDICTION_BUCKETS.indexOf(actualBucket);

  if (predIdx === -1 || actualIdx === -1) {
    return { actualBucket, pointsAwarded: 0 };
  }

  const diff = Math.abs(predIdx - actualIdx);
  const pointsAwarded = diff === 0 ? 10 : diff === 1 ? 3 : 0;
  return { actualBucket, pointsAwarded };
}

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
    bucket: {
      type: String,
      enum: PREDICTION_BUCKETS,
      required: true,
    },
    // Optional legacy field kept for older documents in MongoDB
    predictedRuns: {
      type: Number,
      min: 0,
      max: 60,
      default: null,
    },
    actualBucket: {
      type: String,
      enum: [...PREDICTION_BUCKETS, null],
      default: null,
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
predictionSchema.index({
  matchId: 1,
  cycle: 1,
  innings: 1,
  over: 1,
  status: 1,
});

export const Prediction = mongoose.model("Prediction", predictionSchema);