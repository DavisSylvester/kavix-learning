import 'package:flutter_test/flutter_test.dart';
import 'package:youtube_daily_digest/features/digest/models/digest.dart';
import 'package:youtube_daily_digest/features/manage/models/block_entry.dart';
import 'package:youtube_daily_digest/features/queue/models/queue_item.dart';
import 'package:youtube_daily_digest/features/runs/models/run.dart';
import 'package:youtube_daily_digest/features/subscriptions/models/subscription_status.dart';
import 'package:youtube_daily_digest/features/topics/models/topic.dart';
import 'package:youtube_daily_digest/features/videos/models/video.dart';

void main() {
  test('Topic parses string ids, booleans, nullable maxAgeDays and lastRun', () {
    final t = Topic.fromJson({
      'id': '665f0c1e9b1d',
      'name': 'Rust',
      'slug': 'rust',
      'isActive': true,
      'maxAgeDays': 365,
      'createdAt': '2026-12-01T00:00:00.000Z',
      'videoCount': 12,
      'queries': [
        {'id': 'q1', 'queryText': 'rust async', 'priority': 3, 'isActive': false},
      ],
      'lastRun': {
        'id': 'run-1',
        'source': 'topic',
        'topicId': '665f0c1e9b1d',
        'topicName': 'Rust',
        'startedAt': '2026-12-20T10:00:00.000Z',
        'finishedAt': null,
        'status': 'running',
        'discoveredCount': 4,
        'ranker': 'local',
      },
    });
    expect(t.id, '665f0c1e9b1d');
    expect(t.isActive, isTrue);
    expect(t.maxAgeDays, 365);
    expect(t.maxAgeLabel, 'Last year');
    expect(t.queries.single.isActive, isFalse);
    expect(t.queries.single.priority, 3);
    expect(t.lastRun?.isRunning, isTrue);
    expect(t.lastRun?.finishedAt, isNull);
    expect(t.lastRun?.ranker, 'local');
  });

  test('Topic handles null maxAgeDays, null lastRun and missing queries', () {
    final t = Topic.fromJson({'id': 'x', 'name': 'N', 'isActive': false, 'maxAgeDays': null, 'lastRun': null});
    expect(t.maxAgeDays, isNull);
    expect(t.maxAgeLabel, 'Any age');
    expect(t.lastRun, isNull);
    expect(t.queries, isEmpty);
    expect(t.isActive, isFalse);
  });

  test('Video parses booleans, nullable fields and rating', () {
    final v = Video.fromJson({
      'videoId': 'dQw4w9WgXcQ',
      'title': 'T',
      'description': 'd',
      'channelId': null,
      'channelTitle': null,
      'publishedAt': '2026-12-01T00:00:00.000Z',
      'url': 'https://youtu.be/dQw4w9WgXcQ',
      'thumbnailUrl': null,
      'firstSeenAt': '2026-12-02T00:00:00.000Z',
      'isShort': true,
      'defaultLanguage': 'en',
      'source': 'subscription',
      'parentCategory': 'Tech',
      'subCategory': null,
      'rating': 4,
    });
    expect(v.isShort, isTrue);
    expect(v.channelId, isNull);
    expect(v.rating, 4);
    expect(v.source, 'subscription');
    expect(v.categoryLabel, 'Tech');
    expect(v.youtubeUrl, 'https://www.youtube.com/shorts/dQw4w9WgXcQ');
    expect(v.thumbnail, contains('dQw4w9WgXcQ'));
  });

  test('Video tolerates legacy 0/1 flags and a null rating', () {
    final v = Video.fromJson({'videoId': 'a', 'title': 't', 'isShort': 0, 'rating': null});
    expect(v.isShort, isFalse);
    expect(v.rating, isNull);
  });

  test('VideosResponse paging', () {
    final r = VideosResponse.fromJson({
      'videos': [
        {'videoId': 'a', 'title': 'A'},
      ],
      'total': 120,
      'page': 2,
      'pageSize': 50,
    });
    expect(r.videos.length, 1);
    expect(r.hasNextPage, isTrue);
    expect(VideosResponse.fromJson({'videos': [], 'total': 100, 'page': 2, 'pageSize': 50}).hasNextPage, isFalse);
  });

  test('QueueItem, BlockEntry, SubscriptionStatus, Digest', () {
    final q = QueueItem.fromJson({
      'id': 'm1',
      'userId': 'u',
      'videoId': 'v1',
      'title': 'T',
      'channelTitle': null,
      'thumbnailUrl': null,
      'position': 2,
      'addedAt': '2026-12-01T00:00:00.000Z',
    });
    expect(q.position, 2);
    expect(q.channelTitle, isNull);

    final b = BlockEntry.fromJson({'type': 'channel', 'id': 'UC1', 'title': null, 'createdAt': 'x'});
    expect(b.isChannel, isTrue);
    expect(b.title, isNull);

    final s = SubscriptionStatus.fromJson({'connected': false, 'channelCount': null, 'lastRun': null});
    expect(s.connected, isFalse);
    expect(s.channelCount, isNull);
    expect(s.lastRun, isNull);

    final d = Digest.fromJson({
      'generatedAt': null,
      'sections': [
        {
          'category': 'Tech',
          'videos': [
            {
              'videoId': 'v',
              'title': 'T',
              'runId': 'r',
              'queryText': 'q',
              'ruleScore': 1,
              'llmScore': 2.5,
              'finalScore': 3,
              'reason': null,
              'summary': 'S',
              'tags': ['a', 'b'],
              'includedInEmail': true,
              'rankPosition': 1,
            },
          ],
        },
      ],
    });
    expect(d.generatedAt, isNull);
    final v = d.sections.single.videos.single;
    expect(v.includedInEmail, isTrue);
    expect(v.llmScore, 2.5);
    expect(v.tags, ['a', 'b']);
    expect(v.reason, isNull);
    expect(v.video.videoId, 'v');
  });

  test('PlaylistResult and Stats', () {
    final p = PlaylistResult.fromJson({'playlistId': 'PL1', 'url': 'https://y/PL1', 'added': 5});
    expect(p.added, 5);
    final s = Stats.fromJson({'totalVideos': 10, 'avgRating': 4});
    expect(s.totalVideos, 10);
    expect(s.avgRating, 4.0);
  });
}
