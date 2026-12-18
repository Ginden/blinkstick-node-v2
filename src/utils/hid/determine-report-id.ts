import { FeatureReportDescription, FeatureReportId } from '../../types';

/**
 * Maximum number of pixels a single bulk color report can carry for one channel.
 * Follows from the feature-report format: the largest bulk report (`Set64Pixels`) is
 * a channel byte followed by 64 GRB triplets.
 */
export const MAX_PIXELS_PER_CHANNEL = (FeatureReportDescription.Set64Pixels.bufferLength - 1) / 3;

/**
 * Determines report ID and number of LEDs for the report
 * @param byteCount Number of GRB bytes to transfer (3 per LED)
 * @throws RangeError if the data doesn't fit into the largest bulk report
 */
export function determineReportId(byteCount: number): {
  reportId: FeatureReportId;
  maxLeds: number;
} {
  // WEIRD - Python code uses `<=`, but Node code used `<` here.
  if (byteCount <= 8 * 3) {
    return {
      reportId: FeatureReportId.Set8Pixels,
      maxLeds: 8,
    };
  } else if (byteCount <= 16 * 3) {
    return {
      reportId: FeatureReportId.Set16Pixels,
      maxLeds: 16,
    };
  } else if (byteCount <= 32 * 3) {
    return {
      reportId: FeatureReportId.Set32Pixels,
      maxLeds: 32,
    };
  } else if (byteCount <= MAX_PIXELS_PER_CHANNEL * 3) {
    return {
      reportId: FeatureReportId.Set64Pixels,
      maxLeds: MAX_PIXELS_PER_CHANNEL,
    };
  }

  throw new RangeError(
    `Bulk color reports carry at most ${MAX_PIXELS_PER_CHANNEL} pixels (${MAX_PIXELS_PER_CHANNEL * 3} bytes) per channel, got ${byteCount} bytes. ` +
      'Writing more LEDs at once (e.g. a BlinkStick Pro spanning several channels) is not supported.',
  );
}
