import 'package:flutter_test/flutter_test.dart';
import 'package:youtube_daily_digest/features/videos/models/video_filter.dart';

void main() {
  group('VideoFilter.toQuery', () {
    test('defaults send only paging and englishOnly=true', () {
      expect(const VideoFilter().toQuery(), {
        'page': 1,
        'pageSize': VideoFilter.defaultPageSize,
        'englishOnly': true,
      });
    });

    test('maps every filter to its API parameter', () {
      const f = VideoFilter(
        topicId: '665f0c',
        source: 'subscription',
        category: 'Science',
        isShort: false,
        englishOnly: false,
        publishedWithinDays: 30,
        date: '2026-12-20',
        pageSize: 20,
      );
      expect(f.toQuery(page: 3), {
        'page': 3,
        'pageSize': 20,
        'englishOnly': false,
        'topicId': '665f0c',
        'source': 'subscription',
        'category': 'Science',
        'isShort': false,
        'publishedWithinDays': 30,
        'date': '2026-12-20',
      });
    });

    test('isShort=true is sent, null is omitted', () {
      expect(const VideoFilter(isShort: true).toQuery()['isShort'], true);
      expect(const VideoFilter().toQuery().containsKey('isShort'), isFalse);
    });

    test('copyWith clear flags remove values', () {
      final f = const VideoFilter(topicId: 't', isShort: true, publishedWithinDays: 7)
          .copyWith(clearTopic: true, clearShort: true, clearPublishedWithin: true);
      expect(f, const VideoFilter());
    });

    test('activeCount counts non-default filters', () {
      expect(const VideoFilter().activeCount, 0);
      expect(
        const VideoFilter(topicId: 't', englishOnly: false, date: '2026-01-01').activeCount,
        3,
      );
    });
  });
}
