import 'package:flutter_test/flutter_test.dart';
import 'package:youtube_daily_digest/features/player/models/play_item.dart';
import 'package:youtube_daily_digest/features/queue/logic/playback_list.dart';

PlayItem item(String id) => PlayItem(videoId: id, title: 'Video $id');

List<String> ids(PlaybackList l) => l.items.map((e) => e.videoId).toList();

void main() {
  final queue = [item('a'), item('b'), item('c'), item('d')];

  group('auto-advance (next on ended)', () {
    test('moves through the queue in order and stops at the end', () {
      var list = PlaybackList.startWith(item('a'), queue);
      expect(list.current?.videoId, 'a');
      list = list.next();
      expect(list.current?.videoId, 'b');
      list = list.next().next();
      expect(list.current?.videoId, 'd');
      expect(list.hasNext, isFalse);
      expect(list.next().current?.videoId, 'd', reason: 'stays on the last item');
    });

    test('previous stops at the first item', () {
      final list = PlaybackList.startWith(item('b'), queue);
      expect(list.previous().current?.videoId, 'a');
      expect(list.previous().previous().current?.videoId, 'a');
    });

    test('a video outside the queue plays first, then the queue follows', () {
      final list = PlaybackList.startWith(item('x'), queue);
      expect(ids(list), ['x', 'a', 'b', 'c', 'd']);
      expect(list.next().current?.videoId, 'a');
    });

    test('jumpTo ignores out-of-range indexes', () {
      final list = PlaybackList.startWith(item('a'), queue);
      expect(list.jumpTo(2).current?.videoId, 'c');
      expect(list.jumpTo(9).current?.videoId, 'a');
    });
  });

  group('reorder', () {
    test('moves an item down using final-index semantics', () {
      expect(reorderList(['a', 'b', 'c', 'd'], 0, 2), ['b', 'c', 'a', 'd']);
    });

    test('moves an item up', () {
      expect(reorderList(['a', 'b', 'c', 'd'], 3, 1), ['a', 'd', 'b', 'c']);
    });

    test('keeps the cursor on the playing video', () {
      final list = PlaybackList.startWith(item('b'), queue); // index 1
      final moved = list.reorder(0, 3); // a goes to the end
      expect(ids(moved), ['b', 'c', 'd', 'a']);
      expect(moved.current?.videoId, 'b');
      expect(moved.index, 0);
    });

    test('moving the playing item follows it', () {
      final list = PlaybackList.startWith(item('b'), queue);
      final moved = list.reorder(1, 3);
      expect(ids(moved), ['a', 'c', 'd', 'b']);
      expect(moved.current?.videoId, 'b');
      expect(moved.index, 3);
    });
  });

  group('remove and server sync', () {
    test('removing an item before the cursor shifts the index', () {
      final list = PlaybackList.startWith(item('c'), queue).remove('a');
      expect(ids(list), ['b', 'c', 'd']);
      expect(list.current?.videoId, 'c');
    });

    test('removing the playing item selects the following one', () {
      final list = PlaybackList.startWith(item('b'), queue).remove('b');
      expect(list.current?.videoId, 'c');
    });

    test('removing the last playing item falls back to the new last', () {
      final list = PlaybackList.startWith(item('d'), queue).remove('d');
      expect(list.current?.videoId, 'c');
    });

    test('syncWithQueue keeps the current video after a server reorder', () {
      final list = PlaybackList.startWith(item('b'), queue);
      final synced = list.syncWithQueue([item('d'), item('b'), item('a')]);
      expect(ids(synced), ['d', 'b', 'a']);
      expect(synced.current?.videoId, 'b');
    });

    test('syncWithQueue keeps a no-longer-queued current video at the head', () {
      final list = PlaybackList.startWith(item('b'), queue);
      final synced = list.syncWithQueue([item('a'), item('c')]);
      expect(ids(synced), ['b', 'a', 'c']);
      expect(synced.current?.videoId, 'b');
    });
  });
}
