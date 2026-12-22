import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:youtube_daily_digest/core/api/api_service.dart';
import 'package:youtube_daily_digest/features/manage/models/block_entry.dart';

final blocksProvider = FutureProvider.autoDispose<List<BlockEntry>>(
  (ref) => ref.watch(apiServiceProvider).getBlocks(),
);
