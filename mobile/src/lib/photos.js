import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Crypto from 'expo-crypto';
import { decode } from 'base64-arraybuffer';
import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import { AppError } from './api';

const BUCKET = 'letter-photos';
const MAX_EDGE = 1600;
const SIGNED_URL_SECONDS = 60 * 60;

/**
 * Let the user pick or take a photo. Returns the local asset or null if cancelled.
 * source: 'library' | 'camera'
 */
export async function pickPhoto(source) {
  const perm =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new AppError(
      source === 'camera'
        ? 'Waffles needs camera access to take a photo. You can allow it in Settings.'
        : 'Waffles needs access to your photos to add one. You can allow it in Settings.',
      'permission'
    );
  }
  const options = { mediaTypes: ['images'], quality: 1, exif: false };
  const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;
  return result.assets[0];
}

/** Resize (longest edge 1600 px) and re-encode as JPEG. Re-encoding also drops EXIF, including location. */
async function prepare(asset) {
  const ctx = ImageManipulator.manipulate(asset.uri);
  const longest = Math.max(asset.width || 0, asset.height || 0);
  if (longest > MAX_EDGE) {
    ctx.resize(asset.width >= asset.height ? { width: MAX_EDGE } : { height: MAX_EDGE });
  }
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  return saved; // { uri, width, height, base64 }
}

/**
 * Upload a picked photo into <correspondence>/<user>/<uuid>.jpg.
 * Returns { path, width, height, localUri }.
 */
export async function uploadPhoto({ asset, correspondenceId, userId }) {
  const img = await prepare(asset);
  const path = `${correspondenceId}/${userId}/${Crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, decode(img.base64), {
    contentType: 'image/jpeg',
    upsert: false,
  });
  if (error) {
    throw new AppError(
      /network|fetch/i.test(error.message || '') ? 'The post office is closed. Check your connection.' : 'That photo couldn’t be added. Please try again.',
      'upload_failed'
    );
  }
  return { path, width: img.width, height: img.height, localUri: img.uri };
}

/** Remove a photo that was never sent (the database refuses once it's in a letter). Best effort. */
export async function removePhoto(path) {
  if (!path) return;
  await supabase.storage.from(BUCKET).remove([path]).catch(() => {});
}

/** A short-lived signed URL for a photo; cached for most of its lifetime. */
export function useSignedPhotoUrl(path) {
  return useQuery({
    queryKey: ['photo-url', path],
    enabled: Boolean(path),
    staleTime: (SIGNED_URL_SECONDS - 300) * 1000,
    gcTime: (SIGNED_URL_SECONDS - 300) * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS);
      if (error) throw new AppError('This photo couldn’t be loaded.', 'photo_unavailable');
      return data.signedUrl;
    },
  });
}
