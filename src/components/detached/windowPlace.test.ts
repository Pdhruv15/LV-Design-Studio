import { describe, expect, it } from 'vitest';
import { featuresFor, loadPlace, placeOf, savePlace, windowRefusedMessage } from './windowPlace';

function fakeStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, raw: () => m.get('lvds.detachedPlaces') };
}

describe('windowPlace', () => {
  it('saves and loads a place per kind, rounded to whole pixels', () => {
    const s = fakeStorage();
    expect(loadPlace('cad', s)).toBeUndefined();
    savePlace('cad', { x: 10.4, y: -1500, w: 1200.6, h: 700 }, s);
    savePlace('sld', { x: 5, y: 6, w: 900, h: 600 }, s);
    expect(loadPlace('cad', s)).toEqual({ x: 10, y: -1500, w: 1201, h: 700 });
    expect(loadPlace('sld', s)).toEqual({ x: 5, y: 6, w: 900, h: 600 });
  });
  it('ignores bad or partial data', () => {
    for (const bad of ['{not json', '[]', 'null', '{"cad":{"x":1}}', '{"cad":{"x":"1","y":2,"w":900,"h":600}}', '{"cad":{"x":1,"y":2,"w":10,"h":600}}']) {
      expect(loadPlace('cad', fakeStorage({ 'lvds.detachedPlaces': bad }))).toBeUndefined();
    }
    const s = fakeStorage({ 'lvds.detachedPlaces': '{"cad":{"x":1,"y":2},"sld":{"x":1,"y":2,"w":900,"h":600}}' });
    expect(loadPlace('cad', s)).toBeUndefined();
    expect(loadPlace('sld', s)).toEqual({ x: 1, y: 2, w: 900, h: 600 });
  });
  it('does not save a nonsense place, and survives a blocked storage', () => {
    const s = fakeStorage();
    savePlace('cad', { x: NaN, y: 0, w: 900, h: 600 }, s);
    savePlace('cad', { x: 0, y: 0, w: 0, h: 0 }, s);
    expect(s.raw()).toBeUndefined();
    expect(() => savePlace('cad', { x: 0, y: 0, w: 900, h: 600 }, { getItem: () => null, setItem: () => { throw new Error('full'); } })).not.toThrow();
  });
  it('featuresFor: the default below and right of the opener, or the saved place', () => {
    const s = fakeStorage();
    const opener = { screenX: 100, screenY: 50 };
    expect(featuresFor('cad', opener, s)).toBe('width=1280,height=820,left=140,top=90');
    savePlace('cad', { x: -1900, y: 20, w: 1000, h: 700 }, s);
    expect(featuresFor('cad', opener, s)).toBe('width=1000,height=700,left=-1900,top=20');
    expect(featuresFor('sld', opener, s)).toBe('width=1280,height=820,left=140,top=90');
    expect(featuresFor('cadplan', opener, s)).toBe('width=1280,height=820,left=140,top=90'); // its own place, not the page window's
    savePlace('cadplan', { x: 10, y: 20, w: 800, h: 600 }, s);
    expect(featuresFor('cadplan', opener, s)).toBe('width=800,height=600,left=10,top=20');
    expect(featuresFor('cad', opener, s)).toBe('width=1000,height=700,left=-1900,top=20');
    expect(featuresFor('cadlayers', opener, s)).toBe('width=640,height=560,left=140,top=90');
    expect(featuresFor('cadprops', opener, s)).toBe('width=320,height=620,left=140,top=90');
    savePlace('cadlayers', { x: 40, y: 60, w: 500, h: 480 }, s);
    savePlace('cadprops', { x: 900, y: 80, w: 340, h: 640 }, s);
    expect(featuresFor('cadlayers', opener, s)).toBe('width=500,height=480,left=40,top=60');
    expect(featuresFor('cadprops', opener, s)).toBe('width=340,height=640,left=900,top=80');
  });
  it('placeOf reads a window, and nothing from a closed or sizeless one', () => {
    expect(placeOf({ closed: false, screenX: 3, screenY: 4, outerWidth: 800, outerHeight: 600 } as Window, true)).toEqual({ x: 3, y: 4, w: 800, h: 600 });
    // A browser opens a window at its inner size, so the inner size is kept there (the outer one would grow each time).
    expect(placeOf({ closed: false, screenX: 3, screenY: 4, outerWidth: 800, outerHeight: 600, innerWidth: 790, innerHeight: 520 } as Window, false)).toEqual({ x: 3, y: 4, w: 790, h: 520 });
    expect(placeOf({ closed: true, screenX: 3, screenY: 4, outerWidth: 800, outerHeight: 600 } as Window, true)).toBeUndefined();
    expect(placeOf({ closed: false, screenX: 0, screenY: 0, outerWidth: 0, outerHeight: 0, innerWidth: 0, innerHeight: 0 } as Window)).toBeUndefined();
  });
  it('the refused message asks for pop-ups on the web only', () => {
    expect(windowRefusedMessage(false)).toBe('The new window did not open. Allow pop-ups for this site in the browser, then try again.');
    expect(windowRefusedMessage(true)).toBe('The new window did not open.');
  });
});
