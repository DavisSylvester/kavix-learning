/** One push notification. `data` values are strings (FCM data payload). */
export interface IPushMessage {
  title: string;
  body: string;
  data: Record<string, string>;
}
