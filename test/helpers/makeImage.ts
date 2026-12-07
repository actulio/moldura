import sharp from 'sharp';
// @ts-expect-error no types
import piexif from 'piexifjs';

export interface ExifOpts {
  dateTimeOriginal?: string;
  orientation?: number;
  gps?: { lat: number; lon: number };
}

export async function makeJpeg(width: number, height: number, exif?: ExifOpts, color = '#3a7'): Promise<Buffer> {
  const jpeg = await sharp({ create: { width, height, channels: 3, background: color } }).jpeg().toBuffer();
  if (!exif) return jpeg;
  const zeroth: Record<number, unknown> = {};
  const exifIfd: Record<number, unknown> = {};
  const gps: Record<number, unknown> = {};
  if (exif.orientation) zeroth[piexif.ImageIFD.Orientation] = exif.orientation;
  if (exif.dateTimeOriginal !== undefined) exifIfd[piexif.ExifIFD.DateTimeOriginal] = exif.dateTimeOriginal;
  if (exif.gps) {
    gps[piexif.GPSIFD.GPSLatitudeRef] = exif.gps.lat >= 0 ? 'N' : 'S';
    gps[piexif.GPSIFD.GPSLatitude] = piexif.GPSHelper.degToDmsRational(Math.abs(exif.gps.lat));
    gps[piexif.GPSIFD.GPSLongitudeRef] = exif.gps.lon >= 0 ? 'E' : 'W';
    gps[piexif.GPSIFD.GPSLongitude] = piexif.GPSHelper.degToDmsRational(Math.abs(exif.gps.lon));
  }
  const bytes = piexif.dump({ '0th': zeroth, Exif: exifIfd, GPS: gps });
  const out = piexif.insert(bytes, jpeg.toString('binary')) as string;
  return Buffer.from(out, 'binary');
}

export async function makePng(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 4, background: { r: 200, g: 50, b: 50, alpha: 0.5 } } })
    .png()
    .toBuffer();
}

export async function makeGif(): Promise<Buffer> {
  return sharp({ create: { width: 10, height: 10, channels: 3, background: '#fff' } }).gif().toBuffer();
}
