import { net, protocol } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  isSafeSpriteAssetPath,
  BILLY_ASSET_HOST,
  SOUND_ASSET_HOST,
  SPRITE_ASSET_HOST,
  SPRITE_ASSET_SCHEME
} from '../../shared/spriteAssets.js';
import { getSoundsPath, getSpritePackPath } from '../paths.js';

export function registerSpriteAssetScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: SPRITE_ASSET_SCHEME,
      privileges: {
        corsEnabled: true,
        secure: true,
        standard: true,
        stream: true,
        supportFetchAPI: true
      }
    }
  ]);
}

export function registerSpriteAssetProtocol(): void {
  protocol.handle(SPRITE_ASSET_SCHEME, async (request) => {
    const filePath = resolveSpriteAssetRequest(request.url);

    if (!filePath) {
      return new Response('Invalid sprite asset path', { status: 400 });
    }

    try {
      await fs.access(filePath);
      const requestHeaders = new Headers();
      const range = request.headers.get('Range');
      if (range) requestHeaders.set('Range', range);
      const response = await net.fetch(pathToFileURL(filePath).toString(), { headers: requestHeaders });

      if (isSoundAssetRequest(request.url)) {
        // Chromium uses the file length and byte ranges to determine duration
        // and seek. Keep the local response metadata alongside its body/status.
        const headers = new Headers(response.headers);
        headers.set('Access-Control-Allow-Origin', '*');
        headers.set('Content-Type', 'audio/mpeg');
        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers
        });
      }

      return response;
    } catch {
      return new Response('Sprite asset not found', { status: 404 });
    }
  });
}

function isSoundAssetRequest(requestUrl: string): boolean {
  return new URL(requestUrl).hostname === SOUND_ASSET_HOST;
}

function resolveSpriteAssetRequest(requestUrl: string): string | undefined {
  let url: URL;
  let relativePath: string;
  try {
    url = new URL(requestUrl);
    relativePath = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
  } catch {
    return undefined;
  }

  if (url.protocol !== `${SPRITE_ASSET_SCHEME}:` || url.username || url.password || url.port ||
      ![SPRITE_ASSET_HOST, BILLY_ASSET_HOST, SOUND_ASSET_HOST].includes(url.hostname)) {
    return undefined;
  }

  if (!isSafeSpriteAssetPath(relativePath)) {
    return undefined;
  }

  const assetRoot = url.hostname === SOUND_ASSET_HOST ? getSoundsPath() :
    getSpritePackPath(url.hostname === BILLY_ASSET_HOST ? 'billy' : 'billu');
  const resolvedPath = path.normalize(path.join(assetRoot, relativePath));
  const rootWithSeparator = `${path.normalize(assetRoot)}${path.sep}`;

  if (!resolvedPath.startsWith(rootWithSeparator)) {
    return undefined;
  }

  return resolvedPath;
}
