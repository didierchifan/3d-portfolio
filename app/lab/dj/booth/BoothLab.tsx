"use client";

import "../bench.css";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type PhysicsConfig, RANGES, normalizePhysics } from "@/app/dj-ing/engine/config";
import type { VinylRecord } from "@/app/dj-ing/engine/types";
import DjBooth, { type BoothApi } from "@/app/dj-ing/ui/DjBooth";
import ConfigPanel from "../ConfigPanel";
import { PHYSICS_SHOW } from "../labels";

type Props = {
  initialPhysics: unknown;
  initialMixer: unknown;
  records: VinylRecord[];
  physicsPath: string;
};

/**
 * /lab/dj/booth: the booth as /dj-ing shows it, with the lab's extras: a link to the bench, the platter
 * physics live under the mixer's panel (saved to physics.json, which /dj-ing imports), and window.__booth
 * for browser tests. Dev only.
 */
export default function BoothLab({ initialPhysics, initialMixer, records, physicsPath }: Props) {
  const initial = useMemo(() => normalizePhysics(initialPhysics), [initialPhysics]);
  const api = useRef<BoothApi | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const onPhysics = useCallback((physics: PhysicsConfig) => api.current?.setPhysics(physics), []);

  const onSavePhysics = useCallback(async (physics: PhysicsConfig) => {
    try {
      const response = await fetch("/lab/dj/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ physics }),
      });
      const result = await response.json();
      setToast(response.ok ? `Saved to ${result.path}` : `Not saved: ${result.error}`);
    } catch (e) {
      setToast(`Not saved: ${(e as Error).message}`);
    }
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  return (
    <>
      <DjBooth
        physics={initialPhysics}
        mixer={initialMixer}
        records={records}
        probe
        apiRef={api}
        heading={
          <div className="booth-card booth-title">
            <strong>Booth</strong>
            <span>lab</span>
            <Link href="/lab/dj">Bench</Link>
          </div>
        }
        panelExtra={
          <details className="booth-physics" data-dj-lab="">
            <summary>Platter physics</summary>
            <ConfigPanel
              title="Physics"
              ranges={RANGES}
              show={PHYSICS_SHOW}
              initial={initial}
              normalize={normalizePhysics}
              onChange={onPhysics}
              onSave={onSavePhysics}
              saveLabel="save to physics.json"
            />
            <p className="booth-muted">
              Saves to <code>{physicsPath}</code>
            </p>
          </details>
        }
      />
      {toast && (
        <p className="booth-card booth-toast" role="status">
          {toast}
        </p>
      )}
    </>
  );
}
