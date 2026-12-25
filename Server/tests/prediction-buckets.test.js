import test from "node:test";
import assert from "node:assert/strict";
import {
  PREDICTION_BUCKETS,
  getRunsBucket,
  scoreBucketPrediction,
} from "../src/models/Prediction.js";

test("PREDICTION_BUCKETS matches contract values", () => {
  assert.deepEqual(PREDICTION_BUCKETS, ["0-5", "6-10", "11+"]);
});

test("getRunsBucket maps boundary run counts accurately", () => {
  assert.equal(getRunsBucket(0), "0-5");
  assert.equal(getRunsBucket(5), "0-5");
  assert.equal(getRunsBucket(6), "6-10");
  assert.equal(getRunsBucket(10), "6-10");
  assert.equal(getRunsBucket(11), "11+");
  assert.equal(getRunsBucket(36), "11+");
});

test("scoreBucketPrediction awards 10 for exact, 3 for adjacent, 0 otherwise", () => {
  // 0-5 pick
  assert.deepEqual(scoreBucketPrediction("0-5", 3), {
    actualBucket: "0-5",
    pointsAwarded: 10,
  });
  assert.deepEqual(scoreBucketPrediction("0-5", 7), {
    actualBucket: "6-10",
    pointsAwarded: 3,
  });
  assert.deepEqual(scoreBucketPrediction("0-5", 14), {
    actualBucket: "11+",
    pointsAwarded: 0,
  });

  // 6-10 pick (adjacent to both ends)
  assert.deepEqual(scoreBucketPrediction("6-10", 6), {
    actualBucket: "6-10",
    pointsAwarded: 10,
  });
  assert.deepEqual(scoreBucketPrediction("6-10", 2), {
    actualBucket: "0-5",
    pointsAwarded: 3,
  });
  assert.deepEqual(scoreBucketPrediction("6-10", 12), {
    actualBucket: "11+",
    pointsAwarded: 3,
  });

  // 11+ pick
  assert.deepEqual(scoreBucketPrediction("11+", 11), {
    actualBucket: "11+",
    pointsAwarded: 10,
  });
  assert.deepEqual(scoreBucketPrediction("11+", 8), {
    actualBucket: "6-10",
    pointsAwarded: 3,
  });
  assert.deepEqual(scoreBucketPrediction("11+", 0), {
    actualBucket: "0-5",
    pointsAwarded: 0,
  });

  // Unknown bucket awards 0
  assert.deepEqual(scoreBucketPrediction("99+", 5), {
    actualBucket: "0-5",
    pointsAwarded: 0,
  });
});