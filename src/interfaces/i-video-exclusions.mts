/** Supplies the videos and channels a user has blocked, so lists and digests can leave them out. */
export interface IVideoExclusions {
  current(userId: string): Promise<{ videoIds: string[]; channelIds: string[] }>;
}
