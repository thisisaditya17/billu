import { nativeImage, type MenuItemConstructorOptions, type NativeImage } from 'electron';

/** Native macOS menu niceties (SF Symbols, section headers, icon rows), with plain fallbacks elsewhere. */
const isMac = process.platform === 'darwin';
/** Every icon sits centred in the same 22×18 pt slot (2x pixels), so labels line up. */
const SLOT = { width: 44, height: 36 };
const icons = new Map<string, NativeImage | undefined>();

/**
 * An SF Symbol sized like the system's own menu icons. Symbols render at twice their point size,
 * so the bitmap is re-read as a 2x image, and marked as a template so macOS tints it for dark mode
 * and the highlighted row.
 */
export function menuIcon(symbol: string): NativeImage | undefined {
  if (!isMac || typeof nativeImage?.createFromNamedImage !== 'function') return undefined;
  if (icons.has(symbol)) return icons.get(symbol);
  let icon: NativeImage | undefined;
  try {
    const image = nativeImage.createFromNamedImage(symbol, { pointSize: 14 });
    if (!image.isEmpty()) {
      icon = nativeImage.createFromBitmap(centreInSlot(image), { ...SLOT, scaleFactor: 2 });
      icon.setTemplateImage(true);
    }
  } catch {
    icon = undefined;
  }
  icons.set(symbol, icon);
  return icon;
}

/** Shrinks a symbol that is too big for the slot, then copies its pixels into the middle of a clear slot. */
function centreInSlot(source: NativeImage): Buffer {
  let image = source;
  const { width, height } = image.getSize();
  const fit = Math.min(1, SLOT.width / width, SLOT.height / height);
  if (fit < 1) image = image.resize({ width: Math.floor(width * fit), height: Math.floor(height * fit), quality: 'best' });
  const size = image.getSize();
  const pixels = image.toBitmap();
  const slot = Buffer.alloc(SLOT.width * SLOT.height * 4);
  const left = Math.floor((SLOT.width - size.width) / 2), top = Math.floor((SLOT.height - size.height) / 2);
  for (let row = 0; row < size.height; row++) {
    pixels.copy(slot, ((top + row) * SLOT.width + left) * 4, row * size.width * 4, (row + 1) * size.width * 4);
  }
  return slot;
}

/** A menu item that carries an SF Symbol when one is available. */
export function item(symbol: string, options: MenuItemConstructorOptions): MenuItemConstructorOptions {
  const icon = menuIcon(symbol);
  return icon ? { ...options, icon } : options;
}

/** A small grey section title (macOS 14+); other platforms get a disabled label. */
export function header(label: string): MenuItemConstructorOptions {
  return isMac ? { type: 'header', label } : { label, enabled: false };
}

/**
 * A row of icon-only buttons (macOS 14+). Each button keeps its name as a tooltip and for VoiceOver.
 * Without icons the same actions appear as a normal submenu.
 */
export function palette(label: string, items: Array<{ symbol: string; label: string; click: () => void }>): MenuItemConstructorOptions {
  const withIcons = items.map(({ symbol, ...entry }) => ({ ...entry, icon: menuIcon(symbol) }));
  if (!isMac || withIcons.some((entry) => !entry.icon)) {
    return { label, submenu: items.map(({ label: name, click }) => ({ label: name, click })) };
  }
  return {
    type: 'palette', label,
    submenu: withIcons.map(({ label: name, click, icon }) => ({ label: name, toolTip: name, accessibilityLabel: name, icon, click }))
  };
}

export const separator: MenuItemConstructorOptions = { type: 'separator' };

/** Drops leading, trailing and doubled separators left behind by sections that had nothing to show. */
export function tidy(template: MenuItemConstructorOptions[]): MenuItemConstructorOptions[] {
  const result: MenuItemConstructorOptions[] = [];
  for (const entry of template) {
    if (entry.type === 'separator' && (!result.length || result.at(-1)?.type === 'separator')) continue;
    result.push(entry);
  }
  while (result.at(-1)?.type === 'separator') result.pop();
  return result;
}
