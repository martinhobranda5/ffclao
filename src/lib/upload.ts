import { randomUUID } from 'node:crypto';
import { createClient } from '@/lib/supabase/server';

const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

/** Ficheiro realmente enviado num campo <input type="file"> (vazio se o utilizador não escolheu nada). */
export function pickedFile(fd: FormData, key: string): File | null {
  const f = fd.get(key);
  return f instanceof File && f.size > 0 ? f : null;
}

/**
 * Envia uma imagem para o bucket público "media" e devolve o endereço público.
 * `folder` define quem pode escrever (ver supabase/migrations/0006_storage.sql), por exemplo "banners" ou "teams/<id>".
 */
export async function uploadImage(file: File, folder: string): Promise<{ url: string } | { error: 'image_too_big' | 'image_type' | 'upload_failed' }> {
  const ext = TYPES[file.type];
  if (!ext) return { error: 'image_type' };
  if (file.size > MAX_IMAGE_BYTES) return { error: 'image_too_big' };
  const supabase = await createClient();
  const path = `${folder}/${randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('media').upload(path, file, { contentType: file.type, cacheControl: '31536000' });
  if (error) return { error: 'upload_failed' };
  return { url: supabase.storage.from('media').getPublicUrl(path).data.publicUrl };
}
