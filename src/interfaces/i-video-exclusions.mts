/** Supplies the videos and channels the user has blocked, so lists and digests can leave them out. */
export interface IVideoExclusions {
  current(): Promise<{ videoIds: string[]; channelIds: string[] }>;
}
