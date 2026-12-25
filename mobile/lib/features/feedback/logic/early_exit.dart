/// The player asks "What was off?" when a video is left before this share of it was watched.
const double kEarlyExitFraction = 0.3;

/// Leaving within this many seconds counts as a mis-tap, not a judgement.
const double kMinWatchedSeconds = 3;

/// Whether leaving a video at [watchedSeconds] of [durationSeconds] should prompt for feedback.
bool shouldPromptEarlyExit({
  required double watchedSeconds,
  required double durationSeconds,
  required bool alreadyJudged,
}) {
  if (alreadyJudged || durationSeconds <= 0) return false;
  if (watchedSeconds < kMinWatchedSeconds) return false;
  return watchedSeconds / durationSeconds < kEarlyExitFraction;
}
