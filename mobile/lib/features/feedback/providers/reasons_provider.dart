import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kavix_learning/core/api/api_service.dart';
import 'package:kavix_learning/features/feedback/models/reason_info.dart';

/// Reason chips from the API (falls back to the built-in list when offline).
final reasonsProvider = FutureProvider<List<ReasonInfo>>((ref) async {
  try {
    final list = await ref.read(apiServiceProvider).getFeedbackReasons();
    return list.isEmpty ? kDefaultReasons : list;
  } on Object {
    return kDefaultReasons;
  }
});
