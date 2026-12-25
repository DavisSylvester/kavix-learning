import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:kavix_learning/features/feedback/widgets/thumbs.dart';
import 'package:intl/intl.dart';
import 'package:kavix_learning/features/videos/models/video.dart';
import 'package:kavix_learning/shared/theme.dart';
import 'package:kavix_learning/shared/widgets/app_badge.dart';
import 'package:kavix_learning/shared/widgets/glass.dart';

String formatPublished(String iso) {
  final d = DateTime.tryParse(iso)?.toLocal();
  return d == null ? '' : DateFormat.yMMMd().format(d);
}

class VideoTile extends StatelessWidget {
  final Video video;
  final bool inQueue;
  final bool playing;
  final VoidCallback onTap;
  final VoidCallback onMenu;

  /// Thumbs up/down pressed (`up` or `down`). Null hides the thumbs.
  final void Function(String verdict)? onThumb;

  /// "Doesn't match criteria" pressed. Null hides that button.
  final VoidCallback? onNoMatch;

  const VideoTile({
    super.key,
    required this.video,
    required this.onTap,
    required this.onMenu,
    this.inQueue = false,
    this.playing = false,
    this.onThumb,
    this.onNoMatch,
  });

  @override
  Widget build(BuildContext context) {
    final meta = [
      if (video.channelTitle != null) video.channelTitle!,
      formatPublished(video.publishedAt),
    ].where((p) => p.isNotEmpty).join(' - ');
    final chips = <Widget>[
      if (inQueue) const AppBadge('Queued', color: kSuccessGreen, icon: Icons.queue_music_rounded),
      if (video.categoryLabel != null) AppBadge(video.categoryLabel!, color: badgeColorFor(video.categoryLabel!)),
    ];

    // One labelled node for the card (title, meta, Short) so screen readers and the e2e driver read it
    // as a unit; the feedback buttons inside keep their own labels.
    return Semantics(
      container: true,
      label: [video.title, meta, if (video.isShort) 'Short', if (video.source == 'subscription') 'Sub'].join('\n'),
      child: GlassCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ExcludeSemantics(
              child: InkWell(
                onTap: onTap,
                onLongPress: onMenu,
                borderRadius: BorderRadius.circular(Glass.mediaRadius),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _media(),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(6, 12, 6, 0),
                      child: Text(
                        video.title,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 16,
                          height: 1.3,
                          fontWeight: FontWeight.w700,
                          letterSpacing: -0.2,
                          color: Glass.ink,
                        ),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(6, 4, 6, 0),
                      child: Text(
                        meta.replaceAll(' - ', '  ·  '),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: Glass.inkSoft),
                      ),
                    ),
                    if (chips.isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(6, 10, 6, 0),
                        child: Wrap(spacing: 6, runSpacing: 6, children: chips),
                      ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                if (onThumb != null) FeedbackCapsule(verdict: video.verdict, onPressed: onThumb!, onNoMatch: onNoMatch),
                const Spacer(),
                GlassIconButton(icon: Icons.more_horiz_rounded, tooltip: 'Actions', onPressed: onMenu),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _media() {
    return ClipRRect(
      borderRadius: BorderRadius.circular(Glass.mediaRadius),
      child: AspectRatio(
        aspectRatio: 16 / 9,
        child: Stack(
          fit: StackFit.expand,
          children: [
            CachedNetworkImage(
              imageUrl: video.thumbnail,
              fit: BoxFit.cover,
              errorWidget: (_, _, _) => const ColoredBox(
                color: Color(0x1415131A),
                child: Icon(Icons.ondemand_video_rounded, color: Glass.inkSoft),
              ),
            ),
            // A soft scrim at the top so the overlay chips read on any thumbnail.
            const DecoratedBox(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topCenter,
                  end: Alignment(0, -0.2),
                  colors: [Color(0x59000000), Color(0x00000000)],
                ),
              ),
            ),
            // The inner edge: a hairline of light that seats the image in the glass.
            DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(Glass.mediaRadius),
                border: Border.all(color: Colors.white.withValues(alpha: 0.35)),
              ),
            ),
            Positioned(
              left: 10,
              top: 10,
              child: Wrap(
                spacing: 6,
                children: [
                  if (video.isShort) const AppBadge('Short', color: kDangerRed, icon: Icons.bolt_rounded, onMedia: true),
                  if (video.source == 'subscription')
                    const AppBadge('Sub', color: Color(0xFF4F46E5), icon: Icons.subscriptions_rounded, onMedia: true),
                ],
              ),
            ),
            if (playing)
              const ColoredBox(
                color: Color(0x66000000),
                child: Center(child: Icon(Icons.graphic_eq_rounded, color: Colors.white, size: 36)),
              ),
          ],
        ),
      ),
    );
  }
}
