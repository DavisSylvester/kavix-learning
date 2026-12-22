/// Filters for `GET /v1/videos`. Immutable; use [copyWith].
class VideoFilter {
  static const int defaultPageSize = 30;

  final String? topicId;
  final String? source; // 'topic' | 'subscription'
  final String? category;
  final bool? isShort; // null = both
  final bool englishOnly;
  final int? publishedWithinDays;
  final String? date; // YYYY-MM-DD first-seen day
  final int pageSize;

  const VideoFilter({
    this.topicId,
    this.source,
    this.category,
    this.isShort,
    this.englishOnly = true,
    this.publishedWithinDays,
    this.date,
    this.pageSize = defaultPageSize,
  });

  VideoFilter copyWith({
    String? topicId,
    bool clearTopic = false,
    String? source,
    bool clearSource = false,
    String? category,
    bool clearCategory = false,
    bool? isShort,
    bool clearShort = false,
    bool? englishOnly,
    int? publishedWithinDays,
    bool clearPublishedWithin = false,
    String? date,
    bool clearDate = false,
  }) =>
      VideoFilter(
        topicId: clearTopic ? null : (topicId ?? this.topicId),
        source: clearSource ? null : (source ?? this.source),
        category: clearCategory ? null : (category ?? this.category),
        isShort: clearShort ? null : (isShort ?? this.isShort),
        englishOnly: englishOnly ?? this.englishOnly,
        publishedWithinDays: clearPublishedWithin
            ? null
            : (publishedWithinDays ?? this.publishedWithinDays),
        date: clearDate ? null : (date ?? this.date),
        pageSize: pageSize,
      );

  /// Number of non-default filters, for the filter badge.
  int get activeCount => [
        topicId != null,
        source != null,
        category != null,
        isShort != null,
        !englishOnly,
        publishedWithinDays != null,
        date != null,
      ].where((b) => b).length;

  /// Query parameters for the API. Only non-default values are sent.
  Map<String, dynamic> toQuery({int page = 1}) {
    final q = <String, dynamic>{
      'page': page,
      'pageSize': pageSize,
      'englishOnly': englishOnly,
    };
    if (topicId != null) q['topicId'] = topicId;
    if (source != null) q['source'] = source;
    if (category != null) q['category'] = category;
    if (isShort != null) q['isShort'] = isShort;
    if (publishedWithinDays != null) {
      q['publishedWithinDays'] = publishedWithinDays;
    }
    if (date != null) q['date'] = date;
    return q;
  }

  @override
  bool operator ==(Object other) =>
      other is VideoFilter &&
      other.topicId == topicId &&
      other.source == source &&
      other.category == category &&
      other.isShort == isShort &&
      other.englishOnly == englishOnly &&
      other.publishedWithinDays == publishedWithinDays &&
      other.date == date &&
      other.pageSize == pageSize;

  @override
  int get hashCode => Object.hash(topicId, source, category, isShort,
      englishOnly, publishedWithinDays, date, pageSize);
}
