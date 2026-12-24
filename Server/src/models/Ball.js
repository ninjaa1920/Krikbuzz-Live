import mongoose from "mongoose";

const ballSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      ref: "Match",
      required: true,
    },
    cycle: {
      type: Number,
      required: true,
      default: 1,
    },
    seq: {
      type: Number,
      required: true,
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
    ballInOver: {
      type: Number,
      required: true,
      min: 0,
      max: 6,
    },
    isLegal: {
      type: Boolean,
      default: true,
    },
    runsOffBat: {
      type: Number,
      default: 0,
      min: 0,
      max: 6,
    },
    extras: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalRuns: {
      type: Number,
      required: true,
      min: 0,
    },
    extraType: {
      type: String,
      enum: ["none", "wide", "no_ball", "bye", "leg_bye"],
      default: "none",
    },
    isWicket: {
      type: Boolean,
      default: false,
    },
    wicketType: {
      type: String,
      enum: ["none", "bowled", "caught", "lbw", "run_out"],
      default: "none",
    },
    outcome: {
      type: String,
      required: true,
      trim: true,
    },
    batter: {
      type: String,
      trim: true,
      default: "",
    },
    bowler: {
      type: String,
      trim: true,
      default: "",
    },
    commentary: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { timestamps: true }
);

// Guard against duplicate sequence numbers for the same match
ballSchema.index({ matchId: 1,cycle: 1, seq: 1 }, { unique: true });

// Fast lookup for scorecards, recent balls, and end-of-over scoring
ballSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1 });

export const Ball = mongoose.model("Ball", ballSchema);