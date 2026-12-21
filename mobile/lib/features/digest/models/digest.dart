import 'package:youtube_daily_digest/core/api/json_helpers.dart';
import 'package:youtube_daily_digest/features/runs/models/run.dart';

class DigestSection {
  final String category;
  final List<RunVideoDetail> videos;

  const DigestSection({required this.category, required this.videos});

  factory DigestSection.fromJson(Map<String, dynamic> json) => DigestSection(
        category: asString(json['category'], fallback: 'Uncategorized'),
        videos: asMapList(json['videos']).map(RunVideoDetail.fromJson).toList(),
      );
}

class Digest {
  final String? generatedAt;
  final List<DigestSection> sections;

  const Digest({this.generatedAt, this.sections = const []});

  factory Digest.fromJson(Map<String, dynamic> json) => Digest(
        generatedAt: asStringOrNull(json['generatedAt']),
        sections: asMapList(json['sections']).map(DigestSection.fromJson).toList(),
      );
}
