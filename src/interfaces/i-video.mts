export interface Video {
  videoId: string;
  title: string;
  description: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  thumbnailUrl: string;
  url: string;
  duration: string;
  isShort: boolean;
}

export interface CategorizedVideo extends Video {
  parentCategory: string;
  subCategory: string;
  category: string;
  categoryEmoji: string;
  summary: string;
}

export interface SubCategoryGroup {
  name: string;
  videos: CategorizedVideo[];
}

export interface CategoryGroup {
  name: string;
  emoji: string;
  subCategories: SubCategoryGroup[];
  videos: CategorizedVideo[];
}

export interface DigestResult {
  date: string;
  totalVideos: number;
  totalShorts: number;
  totalChannels: number;
  categories: CategoryGroup[];
  shortCategories: CategoryGroup[];
}
