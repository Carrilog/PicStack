export interface MediaItem {
  id: string;
  assetId: string;
  filename: string;
  thumbFilename: string;
  url: string;
  thumbUrl: string;
  originalName: string;
  ext: string;
  mimeType: string;
  width: number;
  height: number;
  fileSize: number;
  colors: string[];
  caption: string;
  aiDescription?: string;
  aiMetadata?: Record<string, unknown>;
  aiAnalyzedAt?: number | null;
  aiTagged?: boolean;
  aiTaggedAt?: number | null;
  aiTaggedBy?: string;
  aiTagVersion?: string;
  tags: TagItem[];
  sourceUrl: string;
  sortOrder: number;
  createdAt: number;
}

export interface TagItem {
  id: string;
  name: string;
  color: string;
  groupName: string;
  count?: number;
  createdAt?: number;
}

export interface FolderItem {
  id: string;
  name: string;
  parentId: string | null;
  color: string;
  icon: string;
  description: string;
  sortOrder: number;
  directCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface AssetItem {
  id: string;
  title: string;
  description: string;
  aiDescription?: string;
  aiMetadata?: Record<string, unknown>;
  aiAnalyzedAt?: number | null;
  aiTagged?: boolean;
  aiTaggedAt?: number | null;
  aiTaggedBy?: string;
  aiTagVersion?: string;
  taggedImageCount?: number;
  pendingImageCount?: number;
  taggingStatus?: 'tagged' | 'partial' | 'untagged';
  isGroup: boolean;
  coverImageId: string | null;
  coverImage: MediaItem | null;
  images: MediaItem[];
  imageCount: number;
  totalSize: number;
  folderId: string | null;
  sourceUrl: string;
  sourceType: 'local' | 'web' | 'xiaohongshu' | 'mobile' | string;
  author: string;
  rating: number;
  dominantColors: string[];
  tags: TagItem[];
  isTrashed: boolean;
  trashedAt: number | null;
  lastViewedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface LibraryStats {
  all: number;
  groups: number;
  uncategorized: number;
  untagged: number;
  trash: number;
  totalImages: number;
  totalBytes: number;
  tags: number;
}

export interface CanvasLayoutItem {
  assetId: string;
  x: number;
  y: number;
  width: number;
  zIndex: number;
  isExpanded: boolean;
  spreadLayout: 'grid' | 'row' | 'fan';
  updatedAt?: number;
}

export interface SyncInfo {
  ok: boolean;
  libraryName: string;
  port: number;
  primaryIp: string;
  primaryUrl: string;
  qrDataUrl: string;
  addresses: { iface: string; address: string; url: string }[];
  syncVersion: number;
  stats: LibraryStats;
}

export type SmartView =
  | 'all'
  | 'groups'
  | 'uncategorized'
  | 'untagged'
  | 'recent'
  | 'random'
  | 'tags'
  | 'trash';

export type DisplayMode = 'masonry' | 'grid' | 'canvas';

export type UiTheme = 'glass-dark' | 'glass-light' | 'classic-dark';

export type SortBy = 'created_at' | 'updated_at' | 'title' | 'rating' | 'image_count' | 'random';

export type SearchScope = 'title' | 'tags' | 'title_tags' | 'all';

export interface PicStackDesktopBridge {
  isElectron: boolean;
  platform: string;
  openDataFolder: () => Promise<{ ok: boolean; path: string }>;
  openExtensionFolder: () => Promise<{ ok: boolean; path: string }>;
  getPaths: () => Promise<{
    dataDir: string;
    extensionDir: string;
    port: number;
    version: string;
  }>;
  setTheme?: (theme: UiTheme) => Promise<{ ok: boolean; theme: UiTheme }>;
  onThemeCommand?: (callback: (theme: UiTheme) => void) => () => void;
}

declare global {
  interface Window {
    picstackDesktop?: PicStackDesktopBridge;
  }
}
