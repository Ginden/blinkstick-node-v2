import { type BlinkStick } from './blinkstick';
import { FeatureReportDescription } from '../types';
import { Console } from 'node:console';

const marker = Buffer.from(`BLINK_ID`, 'ascii');
const identifierLength = 16;
const reportLength = FeatureReportDescription.InfoBlock2.bufferLength + 1;

/**
 * InfoBlock2 report layout used to store device IDs (33 bytes):
 *
 * | bytes  | content                         |
 * |--------|---------------------------------|
 * | 0      | report ID (`0x03`)              |
 * | 1–8    | marker `BLINK_ID`               |
 * | 9–24   | 16-byte identifier              |
 * | 25–32  | zero padding                    |
 *
 * Versions up to 3.4.2 wrote the identifier at byte 8, overwriting the final `D` of the marker
 * ("legacy" layout: `BLINK_I` at 1–7, identifier at 8–23, zeros at 24–32). See {@link decodeIdReport}.
 */
const idReportLayout = {
  markerOffset: 1,
  idOffset: 1 + marker.length,
  legacyMarker: marker.subarray(0, marker.length - 1),
  legacyIdOffset: marker.length,
} as const;

/**
 * @summary Encodes a device identifier as a full InfoBlock2 feature report.
 * @category Implementation details
 */
export function encodeIdReport(id: Buffer): Buffer {
  if (id.length !== identifierLength) {
    throw new Error(`Identifier length must be ${identifierLength} bytes`);
  }
  const report = Buffer.alloc(reportLength, 0);
  report[0] = FeatureReportDescription.InfoBlock2.reportId;
  marker.copy(report, idReportLayout.markerOffset);
  id.copy(report, idReportLayout.idOffset);
  return report;
}

/**
 * @summary Decodes a device identifier from a full InfoBlock2 feature report (report ID at byte 0).
 * @remarks Returns `null` for blocks holding anything other than an ID.
 *
 * Blocks written by versions up to 3.4.2 ("legacy" layout) are recognised read-only:
 * - Legacy blocks whose identifier does not start with `0x44` begin with `BLINK_I` followed by a byte other than `D`,
 *   which the current layout never produces. Together with the zero padding at bytes 24–32 they are recognised reliably,
 *   and the identifier printed when it was assigned is returned.
 * - Legacy blocks whose identifier starts with `0x44` (`D`) carry the full `BLINK_ID` marker and cannot be told apart
 *   from a current block. They decode as a current block, which is also the value older versions' `getId()` returned for them.
 */
export function decodeIdReport(report: Buffer): string | null {
  const { markerOffset, idOffset, legacyMarker, legacyIdOffset } = idReportLayout;
  if (report.length < reportLength) {
    return null;
  }
  if (report.subarray(markerOffset, markerOffset + marker.length).equals(marker)) {
    return report.subarray(idOffset, idOffset + identifierLength).toString('hex');
  }
  const legacyPadding = report.subarray(legacyIdOffset + identifierLength, reportLength);
  if (
    report.subarray(markerOffset, markerOffset + legacyMarker.length).equals(legacyMarker) &&
    legacyPadding.every((byte) => byte === 0)
  ) {
    return report.subarray(legacyIdOffset, legacyIdOffset + identifierLength).toString('hex');
  }
  return null;
}

/**
 * @summary Class to manage IDs on BlinkStick devices.
 * @remarks OK, let's not complicate it.
 * We just take over infoBlock2
 * @category Core
 */
export class DeviceIdManager {
  public constructor(private readonly blinkstick: BlinkStick) {}

  /**
   * @summary Sets the device identifier.
   * @remarks The identifier must be a Buffer of length 16 bytes.
   * Prints the new identifier to stderr.
   * @param id
   */
  async setId(id: Buffer) {
    await this.blinkstick.setInfoBlock2(encodeIdReport(id));

    const idString = id.toString('hex');

    new Console(process.stderr, process.stderr).info(
      `Your device has been assigned a new identifier: ${idString}`,
      this.blinkstick.deviceDescription,
    );

    return id.toString('hex');
  }

  /**
   * @summary Gets the device identifier, creating a new one if none is set.
   */
  async getOrCreateId() {
    const existingId = await this.getId();
    if (existingId) {
      return existingId;
    }
    return this.generateNewIdInfoBlock();
  }

  /**
   * @summary Gets the device identifier or null.
   * @remarks Returns null if no identifier is set. Never writes to the device.
   * See {@link decodeIdReport} for how blocks written by older versions are handled.
   */
  public async getId(): Promise<string | null> {
    return decodeIdReport(await this.blinkstick.getInfoBlock2());
  }

  private generateNewIdInfoBlock() {
    const id = Buffer.from(crypto.randomUUID().replaceAll('-', ''), 'hex');
    return this.setId(id);
  }
}
