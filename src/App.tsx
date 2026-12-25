/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef } from "react";
import { attachNshWebHost } from "./nsh-web-host/nsh";

/**
 * Web host mount bridge: executes `nsh-app/App.tsx` directly inside the browser container
 * so the web preview runs the exact NSH v0.11.0 application as a single source of truth.
 */
export default function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let cancelled = false;
    let detach: (() => void) | null = null;

    void import("virtual:nsh-app-entry").then(() => {
      if (!cancelled && container) {
        detach = attachNshWebHost(container);
      }
    });

    return () => {
      cancelled = true;
      detach?.();
    };
  }, []);

  return <div ref={hostRef} className="h-screen w-screen overflow-hidden" />;
}
