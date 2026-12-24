/**
 * Theme resolution shared by the pre-paint inline script and ThemeProvider.
 *
 * Resolution order: explicit override (localStorage) > system preference
 * (`prefers-color-scheme`) > dark, the app's dark-first default.
 */

export type Theme = 'dark' | 'light'

/** localStorage key. Only ever written when the user explicitly picks a theme. */
export const THEME_STORAGE_KEY = 'txwatch_theme'

/** Media query that is true when the system asks for the light scheme. */
export const LIGHT_SCHEME_QUERY = '(prefers-color-scheme: light)'

export function isTheme(value: unknown): value is Theme {
  return value === 'dark' || value === 'light'
}

/**
 * Runs in <head> before first paint (rendered by app/layout.tsx), so the
 * correct `dark` class and `<meta name="color-scheme">` are already in place
 * when the body is painted and there is no flash of the wrong theme.
 *
 * It is a plain ES5 string because it executes before any bundle loads; keep
 * it in sync with ThemeProvider (covered by __tests__/ThemePreference.test.tsx).
 */
export const themeInitScript = `(function(){try{
var stored=null;
try{stored=window.localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})}catch(e){}
var theme;
if(stored==='dark'||stored==='light'){theme=stored}
else if(typeof window.matchMedia==='function'&&window.matchMedia(${JSON.stringify(LIGHT_SCHEME_QUERY)}).matches){theme='light'}
else{theme='dark'}
var root=document.documentElement;
if(theme==='dark'){root.classList.add('dark')}else{root.classList.remove('dark')}
root.style.colorScheme=theme;
var meta=document.querySelector('meta[name="color-scheme"]');
if(!meta){meta=document.createElement('meta');meta.setAttribute('name','color-scheme');document.head.appendChild(meta)}
meta.setAttribute('content',theme);
}catch(e){}})();`
