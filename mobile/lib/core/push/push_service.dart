import 'dart:async';
import 'dart:io' show Platform;

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kavix_learning/core/api/api_service.dart';
import 'package:kavix_learning/core/push/push_config.dart';
import 'package:kavix_learning/features/videos/models/video_filter.dart';
import 'package:kavix_learning/features/videos/providers/videos_provider.dart';
import 'package:kavix_learning/router.dart';

/// Registers this phone for push notifications after sign-in and opens the topic a tapped
/// notification points at. Does nothing when [PushConfig] is empty.
///
/// Start and stop can overlap (sign-out while Firebase is still starting): each start gets a
/// generation, and work from a stale generation stops at its next step.
class PushService {
  final Ref _ref;
  int _generation = 0;
  bool _running = false;
  String? _token;
  final List<StreamSubscription<Object?>> _subs = [];

  PushService(this._ref);

  Future<void> start() async {
    if (!PushConfig.enabled || _running) return;
    _running = true;
    final gen = ++_generation;
    bool stale() => gen != _generation;
    try {
      if (Firebase.apps.isEmpty) await Firebase.initializeApp(options: PushConfig.options);
      if (stale()) return;
      final messaging = FirebaseMessaging.instance;
      final settings = await messaging.requestPermission();
      if (stale() || settings.authorizationStatus == AuthorizationStatus.denied) return;
      // The server sends to the FCM registration token (`message.token` in FCM HTTP v1). The newer
      // register()/onRegistered API returns an installation ID instead and needs an opt-in.
      // ignore: deprecated_member_use
      final token = await messaging.getToken();
      if (stale()) return;
      if (token != null) await _register(token, gen);
      // ignore: deprecated_member_use
      _subs.add(messaging.onTokenRefresh.listen((t) => _register(t, gen)));
      _subs.add(FirebaseMessaging.onMessageOpenedApp.listen(_open));
      final initial = await messaging.getInitialMessage();
      if (!stale() && initial != null) _open(initial);
    } on Object catch (e) {
      debugPrint('Push setup failed: $e');
    }
  }

  /// Before sign-out (while the session can still call the API): stop pushes to this phone.
  Future<void> stop() async {
    _generation++;
    _running = false;
    for (final s in _subs) {
      await s.cancel();
    }
    _subs.clear();
    final token = _token;
    _token = null;
    if (token == null) return;
    try {
      await _ref.read(apiServiceProvider).unregisterDevice(token);
    } on Object catch (e) {
      debugPrint('Push unregister failed: $e');
    }
  }

  Future<void> _register(String token, int gen) async {
    if (gen != _generation) return;
    _token = token;
    try {
      await _ref.read(apiServiceProvider).registerDevice(token, Platform.isIOS ? 'ios' : 'android');
    } on Object catch (e) {
      debugPrint('Push register failed: $e');
    }
  }

  void _open(RemoteMessage message) {
    final topicId = topicIdFromPushData(message.data);
    if (topicId == null) return;
    // A fresh filter: old source/category/date/Shorts filters could hide every video of the topic.
    _ref.read(videoFilterProvider.notifier).state = filterForTopic(topicId);
    _ref.read(routerProvider).go('/videos');
  }
}

/// The video filter a notification opens: only the topic, everything else at its default.
VideoFilter filterForTopic(String topicId) => const VideoFilter().copyWith(topicId: topicId);

final pushServiceProvider = Provider<PushService>((ref) => PushService(ref));
