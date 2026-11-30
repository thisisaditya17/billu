import type { BrowserWindow, KeyboardInputEvent } from 'electron';

export type Fault = { failures?: number; delayMs?: number };
export type StabilityContext = {
  root: string;
  profile: string;
  pet: BrowserWindow;
  settings: BrowserWindow;
  evaluate: <T = unknown>(window: BrowserWindow, script: string) => Promise<T>;
  until: (predicate: () => boolean | Promise<boolean>, label: string, timeout?: number) => Promise<void>;
  pause: (ms: number) => Promise<void>;
  passed: (label: string) => void;
  capture: (window: BrowserWindow, name: string) => Promise<void>;
  inject: (channel: string, fault: Fault, sender?: BrowserWindow) => void;
  count: (channel: string, sender?: BrowserWindow) => number;
  failAsset: (path: string, failures: number) => void;
  assetCount: (path: string) => number;
  key: (window: BrowserWindow, keyCode: string, modifiers?: KeyboardInputEvent['modifiers']) => Promise<void>;
};

/** Use native value setters so React receives the same value change as a real input. */
export function inputScript(selector: string, value: string, event = 'input'): string {
  return `(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw new Error('Missing input');
    const proto=el instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});
    el.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}));return true})()`;
}
