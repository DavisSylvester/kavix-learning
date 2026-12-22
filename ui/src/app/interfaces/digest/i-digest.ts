import type { IDigestSection } from './i-digest-section';

export interface IDigest {
  generatedAt: string | null;
  sections: IDigestSection[];
}
