import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:kavix_learning/features/feedback/widgets/thumbs.dart';
import 'package:intl/intl.dart';
import 'package:kavix_learning/features/videos/models/video.dart';
import 'package:kavix_learning/shared/theme.dart';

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

  const VideoTile({
    super.key,
    required this.video,
    required this.onTap,
    required this.onMenu,
    this.inQueue = false,
    this.playing = false,
    this.onThumb,
  });

  @override
  Widget build(BuildContext context) {
    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        onLongPress: onMenu,
        child: Padding(
          padding: const EdgeInsets.all(8),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(6),
                child: SizedBox(
                  width: 128,
                  height: 72,
                  child: Stack(
                    fit: StackFit.expand,
                    children: [
                      CachedNetworkImage(
                        imageUrl: video.thumbnail,
                        fit: BoxFit.cover,
                        errorWidget: (_, _, _) => const ColoredBox(
                          color: Colors.black12,
                          child: Icon(Icons.ondemand_video),
                        ),
                      ),
                      if (playing)
                        const ColoredBox(
                          color: Colors.black45,
                          child: Icon(Icons.equalizer, color: Colors.white),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      video.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      [
                        if (video.channelTitle != null) video.channelTitle!,
                        formatPublished(video.publishedAt),
                      ].where((s) => s.isNotEmpty).join(' - '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(color: kMutedGray, fontSize: 12),
                    ),
                    const SizedBox(height: 4),
                    Wrap(
                      spacing: 6,
                      runSpacing: 2,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        if (video.isShort) _badge('Short', kDangerRed),
                        if (video.source == 'subscription') _badge('Sub', Colors.indigo),
                        if (inQueue) _badge('Queued', kSuccessGreen),
                        if (video.categoryLabel != null) _badge(video.categoryLabel!, kMutedGray),
                      ],
                    ),
                  ],
                ),
              ),
              if (onThumb != null) Thumbs(verdict: video.verdict, onPressed: onThumb!, size: 18),
              IconButton(
                icon: const Icon(Icons.more_vert),
                visualDensity: VisualDensity.compact,
                onPressed: onMenu,
                tooltip: 'Actions',
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _badge(String text, Color color) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(8),
        ),
        child: Text(text, style: TextStyle(fontSize: 10, color: color)),
      );
}
