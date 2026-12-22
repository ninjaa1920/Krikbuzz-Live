import mongoose from "mongoose";

const matchSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    teamA: {
      type: String,
      required: true,
    },
    teamB: {
      type: String,
      required: true,
    },
    battingTeam: {
      type: String,
      required: true,
    },
    bowlingTeam: {
      type: String,
      required: true,
    },
    totalOvers: {
      type: Number,
      default: 5,
    },
    status: {
      type: String,
      enum: ["live", "innings_break", "completed"],
      default: "live",
    },
    cycle: {
      type: Number,
      default: 1,
    },
    lastSeq: {
      type: Number,
      default: 0,
    },
    currentInnings: {
      type: Number,
      enum: [1, 2],
      default: 1,
    },
    currentOver: {
      type: Number,
      default: 0,
    },
    inningsSummaries: [
      {
        cycle: Number,
        innings: Number,
        highlights: [String],
        createdAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

export const Match = mongoose.model("Match", matchSchema);