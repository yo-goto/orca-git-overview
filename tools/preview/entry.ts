import './fake-orca';
import '../../src/panel/main';

const path = (el: Element): string => {
  const parts: string[] = [];
  for (let e: Element | null = el; e && e !== document.documentElement; e = e.parentElement) {
    const i = e.parentElement ? [...e.parentElement.children].indexOf(e) : 0;
    parts.unshift(
      `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().replace(/\s+/g, '.') : ''}[${i}]`,
    );
  }
  return parts.join('>');
};

const dump = (): string => {
  const out: Record<string, Record<string, string>> = {};
  for (const el of [document.documentElement, ...document.querySelectorAll('body *')]) {
    if (el.tagName === 'SCRIPT') continue;
    const cs = getComputedStyle(el);
    const styles: Record<string, string> = {};
    for (const prop of [...cs].sort()) styles[prop] = cs.getPropertyValue(prop);
    out[path(el)] = styles;
  }
  return JSON.stringify(out, undefined, 1);
};

if (new URLSearchParams(location.search).has('dump')) setTimeout(() => parent.postMessage(dump(), '*'), 1500);
