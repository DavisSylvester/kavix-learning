import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kavix_learning/core/api/api_service.dart';
import 'package:kavix_learning/features/manage/models/block_entry.dart';

final blocksProvider = FutureProvider.autoDispose<List<BlockEntry>>(
  (ref) => ref.watch(apiServiceProvider).getBlocks(),
);
