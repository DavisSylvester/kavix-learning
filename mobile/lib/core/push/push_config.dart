import 'package:firebase_core/firebase_core.dart';

/// Firebase settings for push notifications, from `--dart-define` (public values; the server key
/// stays on the server). All four empty = push is off and Firebase is never started.
class PushConfig {
  PushConfig._();

  static const String apiKey = String.fromEnvironment('FIREBASE_API_KEY');
  static const String appId = String.fromEnvironment('FIREBASE_APP_ID');
  static const String senderId = String.fromEnvironment('FIREBASE_SENDER_ID');
  static const String projectId = String.fromEnvironment('FIREBASE_PROJECT_ID');

  static bool get enabled => apiKey.isNotEmpty && appId.isNotEmpty && senderId.isNotEmpty && projectId.isNotEmpty;

  static FirebaseOptions get options => const FirebaseOptions(
        apiKey: apiKey,
        appId: appId,
        messagingSenderId: senderId,
        projectId: projectId,
      );
}

/// The topic a tapped notification points at (null for anything else).
String? topicIdFromPushData(Map<String, dynamic> data) {
  final id = data['topicId'];
  return id is String && id.isNotEmpty ? id : null;
}
