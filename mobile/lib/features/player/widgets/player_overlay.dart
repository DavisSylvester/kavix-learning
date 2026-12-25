import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kavix_learning/features/feedback/models/early_exit.dart';
import 'package:kavix_learning/features/feedback/widgets/feedback_sheet.dart';
import 'package:kavix_learning/features/player/models/play_item.dart';
import 'package:kavix_learning/features/player/providers/player_provider.dart';
import 'package:kavix_learning/features/videos/widgets/video_actions.dart';
import 'package:kavix_learning/features/feedback/widgets/thumbs.dart';
import 'package:kavix_learning/shared/widgets/glass.dart';
import 'package:kavix_learning/features/videos/providers/videos_provider.dart';
import 'package:kavix_learning/features/videos/models/video.dart';
import 'package:kavix_learning/shared/theme.dart';
import 'package:youtube_player_iframe/youtube_player_iframe.dart';

/// Mini player geometry (16:9). Wide enough for the IFrame player (>= 200px).
const double kMiniPlayerWidth = 220;
const double kMiniPlayerHeight = kMiniPlayerWidth * 9 / 16;

/// Height of the Material 3 [NavigationBar] (excluding the system inset).
const double kNavBarHeight = 80;

/// Hosts the single YouTube IFrame player. The same widget instance is moved
/// (never re-created) between the docked mini player and the full-screen
/// [PlayerScreen] layout, so playback continues when expanding/collapsing.
///
/// Place it in a [Stack] above the app shell; it leaves empty areas
/// pass-through so the content underneath stays tappable.
class PlayerOverlay extends ConsumerStatefulWidget {
  const PlayerOverlay({super.key});

  @override
  ConsumerState<PlayerOverlay> createState() => _PlayerOverlayState();
}

class _PlayerOverlayState extends ConsumerState<PlayerOverlay> {
  bool _immersive = false;

  void _syncSystemUi({required bool expanded, required bool landscape}) {
    final wantImmersive = expanded && landscape;
    if (wantImmersive == _immersive) return;
    _immersive = wantImmersive;
    SystemChrome.setEnabledSystemUIMode(
      wantImmersive ? SystemUiMode.immersiveSticky : SystemUiMode.edgeToEdge,
    );
  }

  @override
  void dispose() {
    SystemChrome.setPreferredOrientations(const []);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = ref.watch(playerProvider);
    final notifier = ref.read(playerProvider.notifier);
    final controller = notifier.controller;
    final mq = MediaQuery.of(context);
    final size = mq.size;
    final landscape = mq.orientation == Orientation.landscape;

    ref.listen<bool>(playerProvider.select((s) => s.expanded), (prev, next) {
      if (!next) SystemChrome.setPreferredOrientations(const []);
    });
    ref.listen<EarlyExit?>(earlyExitProvider, (prev, next) {
      if (next == null) return;
      ref.read(earlyExitProvider.notifier).state = null;
      giveFeedback(context, ref, next.item,
          verdict: 'down', surface: 'player', watchedSeconds: next.watchedSeconds, heading: 'Left early. What was off?');
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _syncSystemUi(expanded: state.expanded, landscape: landscape);
    });

    if (!state.active || controller == null) return const SizedBox.shrink();
    final item = state.current!;
    final expanded = state.expanded;
    final cs = Theme.of(context).colorScheme;

    final double miniBottom = kNavBarHeight + mq.padding.bottom;
    final double miniTop = size.height - miniBottom - kMiniPlayerHeight;

    // Player rectangle for the current mode.
    final Rect playerRect;
    if (!expanded) {
      playerRect = Rect.fromLTWH(0, miniTop, kMiniPlayerWidth, kMiniPlayerHeight);
    } else if (landscape) {
      playerRect = Rect.fromLTWH(0, 0, size.width, size.height);
    } else {
      playerRect = Rect.fromLTWH(0, mq.padding.top, size.width, size.width * 9 / 16);
    }

    return Stack(
      children: [
        if (expanded)
          Positioned.fill(child: ColoredBox(color: landscape ? Colors.black : cs.surface))
        else
          Positioned(
            left: 0,
            right: 0,
            top: miniTop,
            height: kMiniPlayerHeight,
            child: Material(
              elevation: 8,
              color: Colors.white,
              child: Row(
                children: [
                  const SizedBox(width: kMiniPlayerWidth),
                  Expanded(
                    child: InkWell(
                      onTap: notifier.expand,
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(8, 6, 0, 0),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              item.title,
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
                            ),
                            if (item.channelTitle != null)
                              Text(
                                item.channelTitle!,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(fontSize: 11, color: kMutedGray),
                              ),
                            const Spacer(),
                            Row(
                              children: [
                                _MiniButton(
                                  icon: state.playing ? Icons.pause : Icons.play_arrow,
                                  onTap: notifier.togglePlay,
                                ),
                                _MiniButton(
                                  icon: Icons.skip_next,
                                  onTap: state.list.hasNext ? notifier.next : null,
                                ),
                                _MiniButton(icon: Icons.open_in_full, onTap: notifier.expand),
                                _MiniButton(icon: Icons.close, onTap: notifier.close),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        AnimatedPositioned(
          duration: const Duration(milliseconds: 200),
          curve: Curves.easeOut,
          left: playerRect.left,
          top: playerRect.top,
          width: playerRect.width,
          height: playerRect.height,
          child: ColoredBox(
            color: Colors.black,
            child: YoutubePlayer(
              key: const ValueKey('yt-player'),
              controller: controller,
              aspectRatio: playerRect.width / playerRect.height,
              autoFullScreen: false,
              enableFullScreenOnVerticalDrag: false,
              keepAlive: true,
            ),
          ),
        ),
        if (expanded && !landscape)
          Positioned(
            left: 0,
            right: 0,
            top: playerRect.bottom,
            bottom: 0,
            child: const GlassBackdrop(child: Material(type: MaterialType.transparency, child: PlayerScreen())),
          ),
        if (expanded)
          Positioned(
            top: landscape ? 4 : mq.padding.top + 4,
            left: 4,
            child: Material(
              color: Colors.black54,
              shape: const CircleBorder(),
              child: IconButton(
                icon: const Icon(Icons.keyboard_arrow_down, color: Colors.white),
                tooltip: 'Minimize',
                onPressed: notifier.collapse,
              ),
            ),
          ),
        if (expanded && landscape)
          Positioned(
            top: 4,
            right: 4,
            child: Material(
              color: Colors.black54,
              shape: const CircleBorder(),
              child: IconButton(
                icon: const Icon(Icons.fullscreen_exit, color: Colors.white),
                tooltip: 'Exit landscape',
                onPressed: () => SystemChrome.setPreferredOrientations(const []),
              ),
            ),
          ),
      ],
    );
  }
}

/// A round glass action with a caption under it (the player's secondary actions).
class _PlayerAction extends StatelessWidget {
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  const _PlayerAction({required this.icon, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        GlassIconButton(icon: icon, tooltip: label, onPressed: onTap),
        ExcludeSemantics(
          child: Text(label, style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: Glass.inkSoft)),
        ),
      ],
    );
  }
}

class _MiniButton extends StatelessWidget {
  final IconData icon;
  final VoidCallback? onTap;

  const _MiniButton({required this.icon, this.onTap});

  @override
  Widget build(BuildContext context) => IconButton(
        icon: Icon(icon, size: 22),
        visualDensity: VisualDensity.compact,
        padding: EdgeInsets.zero,
        constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
        onPressed: onTap,
      );
}

/// Details and controls shown below the video in full-screen portrait mode:
/// title, transport controls, quick actions and the "Up next" queue sheet.
class PlayerScreen extends ConsumerWidget {
  const PlayerScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(playerProvider);
    final notifier = ref.read(playerProvider.notifier);
    final item = state.current;
    if (item == null) return const SizedBox.shrink();

    return ListView(
      padding: const EdgeInsets.only(bottom: 24),
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(item.title, style: const TextStyle(fontSize: 18, height: 1.3, fontWeight: FontWeight.w700, letterSpacing: -0.3, color: Glass.ink)),
              if (item.channelTitle != null)
                Text(item.channelTitle!, style: const TextStyle(color: kMutedGray)),
              if (state.error != null)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(state.error!, style: const TextStyle(color: kDangerRed)),
                ),
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  formatPlayTime(state.positionSeconds, state.durationSeconds),
                  key: const ValueKey('player-position'),
                  style: const TextStyle(color: kMutedGray, fontFeatures: [FontFeature.tabularFigures()]),
                ),
              ),
            ],
          ),
        ),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            IconButton(
              iconSize: 32,
              icon: const Icon(Icons.skip_previous),
              onPressed: state.list.hasPrevious ? notifier.previous : null,
            ),
            IconButton.filled(
              key: const ValueKey('player-play-pause'),
              iconSize: 36,
              tooltip: state.playing ? 'Pause' : 'Play',
              icon: Icon(state.playing ? Icons.pause : Icons.play_arrow),
              onPressed: notifier.togglePlay,
            ),
            IconButton(
              iconSize: 32,
              icon: const Icon(Icons.skip_next),
              onPressed: state.list.hasNext ? notifier.next : null,
            ),
          ],
        ),
        // Primary: how did it fit (the same glass capsule as the cards).
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: Center(
            child: FeedbackCapsule(
              key: const ValueKey('player-feedback'),
              // Shows the verdict already given (from the video list), so the state stays visible.
              verdict: ref.watch(videosProvider.select((v) {
                for (final video in v.valueOrNull?.videos ?? const <Video>[]) {
                  if (video.videoId == item.videoId) return video.verdict;
                }
                return null;
              })),
              upLabel: 'Like',
              downLabel: 'Not for me',
              noMatchLabel: "Doesn't match",
              showText: true,
              onPressed: (dir) {
                final current = ref.read(videosProvider).valueOrNull?.videos.where((v) => v.videoId == item.videoId).firstOrNull;
                if (current?.verdict == dir) {
                  clearFeedback(context, ref, item);
                } else {
                  _thumb(context, ref, item, dir);
                }
              },
              onNoMatch: () => _noMatch(context, ref, item),
            ),
          ),
        ),
        // Secondary: round glass actions with captions.
        Padding(
          padding: const EdgeInsets.fromLTRB(8, 18, 8, 8),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            children: [
              _PlayerAction(icon: Icons.playlist_add_rounded, label: 'Queue', onTap: () => addToQueue(context, ref, item)),
              _PlayerAction(icon: Icons.block_rounded, label: 'Block', onTap: () => blockVideo(context, ref, item)),
              _PlayerAction(
                icon: Icons.screen_rotation_rounded,
                label: 'Landscape',
                onTap: () => SystemChrome.setPreferredOrientations(
                  const [DeviceOrientation.landscapeLeft, DeviceOrientation.landscapeRight],
                ),
              ),
              _PlayerAction(icon: Icons.open_in_new_rounded, label: 'YouTube', onTap: () => openInYouTube(context, item)),
              _PlayerAction(
                icon: Icons.more_horiz_rounded,
                label: 'More',
                onTap: () => showVideoActions(context, ref, item, fromPlayer: true),
              ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 6),
          child: Text(
            'Playing ${state.list.index + 1} of ${state.list.items.length}',
            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, letterSpacing: -0.1, color: Glass.ink),
          ),
        ),
        for (var i = 0; i < state.list.items.length; i++)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
            child: ListTile(
            dense: true,
            selected: i == state.list.index,
            // A rounded glass row instead of a full-width band.
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(18),
              side: BorderSide(color: i == state.list.index ? Colors.white : Colors.transparent),
            ),
            contentPadding: const EdgeInsets.symmetric(horizontal: 12),
            visualDensity: const VisualDensity(vertical: 1),
            selectedTileColor: Colors.white.withValues(alpha: 0.7),
            leading: ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: SizedBox(
                width: 64,
                height: 36,
                child: CachedNetworkImage(
                  imageUrl: state.list.items[i].thumbnail,
                  fit: BoxFit.cover,
                  errorWidget: (_, _, _) => const ColoredBox(color: Colors.black12),
                ),
              ),
            ),
            title: Text(state.list.items[i].title, maxLines: 2, overflow: TextOverflow.ellipsis),
            subtitle: Text(state.list.items[i].channelTitle ?? ''),
            onTap: () => notifier.jumpTo(i),
          ),
          ),
      ],
    );
  }
}

/// `1:05 / 12:30` (or just the position while the length is unknown).
String formatPlayTime(int position, int duration) {
  String f(int s) => '${s ~/ 60}:${(s % 60).toString().padLeft(2, '0')}';
  return duration > 0 ? '${f(position)} / ${f(duration)}' : f(position);
}

Future<void> _noMatch(BuildContext context, WidgetRef ref, PlayItem item) async {
  ref.read(playerProvider.notifier).markJudged(item.videoId);
  await markNoMatch(context, ref, item, surface: 'player');
}

Future<void> _thumb(BuildContext context, WidgetRef ref, PlayItem item, String verdict) async {
  ref.read(playerProvider.notifier).markJudged(item.videoId);
  await giveFeedback(context, ref, item, verdict: verdict, surface: 'player');
}
