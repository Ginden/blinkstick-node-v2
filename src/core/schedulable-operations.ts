import type { BlinkStick } from './blinkstick';

/**
 * Utility type that constrains T - useful for development not to accidentally use key that is not in T.
 */
export type Constraint<T, U extends T> = U;

/**
 * Keys of T whose values are assignable to V.
 */
type KeysMatching<T, V> = { [K in keyof T]-?: T[K] extends V ? K : never }[keyof T];

/**
 * @internal
 */
export type Properties = KeysMatching<BlinkStick, string | number | boolean | null>;

export type SchedulableOperations = Constraint<
  keyof BlinkStick,
  | 'loadLedCountFromDevice'
  | 'sendFeatureReport'
  | 'setFeatureReport'
  | 'setMode'
  | 'getFeatureReport'
>;

/**
 * @summary Limited version of BlinkStick that only includes schedulable operations and properties.
 * @remarks All of these operations are related to device configuration and state management.
 * This one is used only for Sync version
 */
export type LimitedBlinkStick<B extends BlinkStick> = Pick<B, SchedulableOperations | Properties>;
