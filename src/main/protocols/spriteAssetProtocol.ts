import { net, protocol } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  isSafeSpriteAssetPath,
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
      const response = await net.fetch(pathToFileURL(filePath).toString());

      if (isSoundAssetRequest(request.url)) {
        return new Response(response.body, {
          status: response.status,
          statusText: response.statusText,
          headers: {
            'Access-Control-Allow-Origin': '*',
            'Accept-Ranges': 'bytes',
            'Content-Type': 'audio/mpeg'
          }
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
  const url = new URL(requestUrl);

  if (url.hostname !== SPRITE_ASSET_HOST && url.hostname !== SOUND_ASSET_HOST) {
    return undefined;
  }

  const relativePath = decodeURIComponent(url.pathname.replace(/^\/+/, ''));

  if (!isSafeSpriteAssetPath(relativePath)) {
    return undefined;
  }

  const assetRoot = url.hostname === SOUND_ASSET_HOST ? getSoundsPath() : getSpritePackPath();
  const resolvedPath = path.normalize(path.join(assetRoot, relativePath));
  const rootWithSeparator = `${path.normalize(assetRoot)}${path.sep}`;

  if (!resolvedPath.startsWith(rootWithSeparator)) {
    return undefined;
  }

  return resolvedPath;
}
