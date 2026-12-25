import 'dart:async';
import 'dart:io' show Platform;

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:kavix_learning/core/api/api_service.dart';
import 'package:kavix_learning/core/push/push_config.dart';
import 'package:kavix_learning/features/videos/providers/videos_provider.dart';
import 'package:kavix_learning/router.dart';

/// Registers this phone for push notifications after sign-in and opens the topic a tapped
/// notification points at. Does nothing when [PushConfig] is empty.
class PushService {
  final Ref _ref;
  bool _started = false;
  String? _token;
  final List<StreamSubscription<Object?>> _subs = [];

  PushService(this._ref);

  Future<void> start() async {
    if (!PushConfig.enabled || _started) return;
    _started = true;
    try {
      if (Firebase.apps.isEmpty) await Firebase.initializeApp(options: PushConfig.options);
      final messaging = FirebaseMessaging.instance;
      final settings = await messaging.requestPermission();
      if (settings.authorizationStatus == AuthorizationStatus.denied) return;
      // onRegistered gives the token now and again whenever it changes.
      _subs.add(messaging.onRegistered.listen(_register));
      await messaging.register();
      _subs.add(FirebaseMessaging.onMessageOpenedApp.listen(_open));
      final initial = await messaging.getInitialMessage();
      if (initial != null) _open(initial);
    } on Object catch (e) {
      debugPrint('Push setup failed: $e');
    }
  }

  /// On sign-out: stop pushes to this phone for that account.
  Future<void> stop() async {
    final token = _token;
    for (final s in _subs) {
      await s.cancel();
    }
    _subs.clear();
    _started = false;
    _token = null;
    if (token == null) return;
    try {
      await _ref.read(apiServiceProvider).unregisterDevice(token);
    } on Object catch (e) {
      debugPrint('Push unregister failed: $e');
    }
  }

  Future<void> _register(String token) async {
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
    final filter = _ref.read(videoFilterProvider);
    _ref.read(videoFilterProvider.notifier).state = filter.copyWith(topicId: topicId);
    _ref.read(routerProvider).go('/videos');
  }
}

final pushServiceProvider = Provider<PushService>((ref) => PushService(ref));
