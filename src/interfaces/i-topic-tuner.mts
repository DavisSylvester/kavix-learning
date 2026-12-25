import type { TuningResult } from '../types/index.mjs';
import type { ITunerInput } from './i-tuner-input.mjs';

/** Turns a user's feedback on a topic into a taste profile, a refined query and query suggestions. */
export interface ITopicTuner {
  tune(input: ITunerInput): Promise<TuningResult | null>;
}
