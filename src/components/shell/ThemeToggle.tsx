"use client";

import { Icon } from "../icons";

const KEY = "tripwire-theme";

/** Light / dark switch. The knob position comes from CSS on :root[data-theme], so no state is needed. */
export function ThemeToggle() {
  const toggle = () => {
    const root = document.documentElement;
    const next = root.dataset.theme === "light" ? "dark" : "light";
    root.dataset.theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* private mode: the choice just isn't remembered */
    }
  };
  return (
    <button className="tw-tgl" type="button" onClick={toggle} aria-label="Switch between light and dark theme">
      <span className="k" aria-hidden="true" />
      <span className="mo">
        <Icon name="moon" size={15} sw={2} />
      </span>
      <span className="su">
        <Icon name="sun" size={15} sw={2} />
      </span>
    </button>
  );
}

/** Runs in <head> before paint: the saved choice, else the OS preference. No flash of the wrong theme. */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${KEY}");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}document.documentElement.dataset.theme=t}catch(e){}})();`;
