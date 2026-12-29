import type { AppItem, Brand, Catalog, Role } from './types';

export class ApiError extends Error {
  constructor(message: string, readonly retryAfter = 0, readonly status = 0) {
    super(message);
  }
}

async function send<T>(method: string, url: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(
      url,
      body instanceof Blob
        ? { method, headers: { 'Content-Type': body.type }, body }
        : { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) },
    );
  } catch {
    throw new ApiError('The demo server is not answering. Check the Wi-Fi and try again.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error || 'Something went wrong. Please try again.', data.retryAfter, response.status);
  return data as T;
}

const post = <T,>(url: string, body: unknown) => send<T>('POST', url, body);

export const signIn = (password: string, role: Role) => post<{ role: Role }>('/api/login', { password, role });
export const tryDisplayUnlock = () => post<{ unlocked: boolean }>('/api/display-unlock', {});
export const sendMicTrigger = (topic: string, text = 'mic-toggle') => post<{ ok: boolean }>('/api/app-mic', { topic, text });
export const pair = (secret: { token?: string; code?: string }) => post<{ role: Role }>('/api/pair', secret);
export const signOut = () => post('/api/logout', {});

export async function getSession(): Promise<{ role: Role | null; full: boolean; brand: Brand }> {
  const response = await fetch('/api/session');
  if (!response.ok) throw new ApiError('The demo server is not answering.');
  return response.json();
}

export interface ItemDetails {
  name: string;
  description: string;
  category: string;
  /** Left out: keep the picture. Empty: remove it. */
  thumbnail?: string;
}
export interface ProjectDetails extends ItemDetails {
  url: string;
  openMode: AppItem['openMode'];
}
export interface LinkCheck {
  reachable: boolean;
  embeddable: boolean;
}

export const admin = {
  load: () => send<Catalog>('GET', '/api/admin/content'),
  saveProject: (id: string | null, project: ProjectDetails) =>
    id ? send<Catalog>('PUT', `/api/admin/apps/${id}`, project) : send<Catalog>('POST', '/api/admin/apps', project),
  saveVideo: (id: string, video: ItemDetails) => send<Catalog>('PUT', `/api/admin/videos/${id}`, video),
  remove: (section: 'videos' | 'apps', id: string) => send<Catalog>('DELETE', `/api/admin/${section}/${id}`),
  checkLink: (url: string) => send<LinkCheck>('POST', '/api/admin/check-link', { url }),
  addPicture: async (picture: Blob) => (await send<{ thumbnail: string }>('POST', '/api/admin/pictures', picture)).thumbnail,

  /** Uses XMLHttpRequest because fetch cannot report how much has been sent. */
  uploadVideo(file: File, onProgress: (ratio: number) => void, signal: AbortSignal) {
    return new Promise<Catalog>((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open('POST', `/api/admin/videos?name=${encodeURIComponent(file.name)}`);
      request.setRequestHeader('Content-Type', 'application/octet-stream');
      request.responseType = 'json';
      request.upload.onprogress = (event) => onProgress(event.loaded / event.total);
      request.onload = () =>
        request.status === 200 ? resolve(request.response) : reject(new ApiError(request.response?.error || 'The upload did not work. Try again.', 0, request.status));
      request.onerror = () => reject(new ApiError('The connection was lost during the upload. Try again.'));
      request.onabort = () => reject(new ApiError('Upload cancelled.'));
      signal.addEventListener('abort', () => request.abort());
      request.send(file);
    });
  },
};
