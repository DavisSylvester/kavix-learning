import 'package:youtube_daily_digest/core/api/json_helpers.dart';

class BlockEntry {
  final String type; // 'video' | 'channel'
  final String id;
  final String? title;
  final String createdAt;

  const BlockEntry({
    required this.type,
    required this.id,
    this.title,
    this.createdAt = '',
  });

  factory BlockEntry.fromJson(Map<String, dynamic> json) => BlockEntry(
        type: asString(json['type'], fallback: 'video'),
        id: asString(json['id']),
        title: asStringOrNull(json['title']),
        createdAt: asString(json['createdAt']),
      );

  bool get isChannel => type == 'channel';
}
