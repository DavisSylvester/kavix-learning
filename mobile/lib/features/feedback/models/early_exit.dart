import 'package:kavix_learning/features/player/models/play_item.dart';

/// A video the user left early; the player overlay asks "What was off?".
class EarlyExit {
  final PlayItem item;
  final double watchedSeconds;

  const EarlyExit(this.item, this.watchedSeconds);
}
