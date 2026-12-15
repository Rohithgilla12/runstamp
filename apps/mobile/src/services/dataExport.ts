import { File, Paths } from 'expo-file-system';
import RNShare from 'react-native-share';
import { exportFilename } from '../lib/format';
import { apiUrl, authHeader } from './api';

/** Downloads the account's full export zip into the cache directory; resolves to its file:// URI. */
export async function downloadExport(idToken: string | null): Promise<string> {
  const destination = new File(Paths.cache, exportFilename(new Date()));
  const file = await File.downloadFileAsync(apiUrl('/v1/export.zip'), destination, {
    headers: authHeader(idToken),
    idempotent: true,
  });
  return file.uri;
}

// react-native-share rather than RN Share: RN Share cannot hand a file to Android at all, and the
// library's FileProvider already covers the cache directory, so one call works on both platforms.
export async function shareExport(uri: string): Promise<void> {
  await RNShare.open({ url: uri, type: 'application/zip', failOnCancel: false });
}
