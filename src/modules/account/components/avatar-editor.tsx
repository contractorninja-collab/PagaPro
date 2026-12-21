"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Cropper, { type Area, type Point } from "react-easy-crop";
import { Camera, Minus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { UserAvatar } from "@/components/patterns/user-avatar";
import { removeAvatarAction, uploadAvatarAction } from "@/modules/account/actions/account-actions";

/** What a phone camera produces is well under this; anything bigger is not a portrait. */
const MAX_SOURCE_BYTES = 15 * 1024 * 1024;
const ACCEPT = "image/jpeg,image/png,image/webp";
/** Edge of the square the browser uploads; the server re-encodes it to 256. */
const OUTPUT_EDGE = 512;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

const ACTION = "max-sm:h-10 max-sm:px-3.5 max-sm:text-[14px]";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("decode"));
    img.src = src;
  });
}

/** Cut the chosen square out of the photo. The round shape is drawn by CSS, not baked in. */
async function cropToBlob(src: string, area: Area): Promise<Blob> {
  const img = await loadImage(src);
  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_EDGE;
  canvas.height = OUTPUT_EDGE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.fillStyle = "white"; // transparent PNGs get a white backdrop, not black
  ctx.fillRect(0, 0, OUTPUT_EDGE, OUTPUT_EDGE);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, OUTPUT_EDGE, OUTPUT_EDGE);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/jpeg", 0.9),
  );
}

export function AvatarEditor({ url, label }: { url: string | null; label: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const zoomRef = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<string | null>(null);
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [saving, startSaving] = useTransition();
  const [removing, startRemoving] = useTransition();

  // The picked file lives as an object URL only while the dialog is open.
  useEffect(() => {
    if (!source) return;
    return () => URL.revokeObjectURL(source);
  }, [source]);

  const onCropComplete = useCallback((_: Area, pixels: Area) => setArea(pixels), []);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // picking the same file again must still fire
    if (!file) return;
    if (!ACCEPT.split(",").includes(file.type)) {
      toast.error("Zgjidhni një fotografi JPG, PNG ose WebP.");
      return;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      toast.error("Fotografia është mbi 15 MB. Zgjidhni një më të vogël.");
      return;
    }
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setArea(null);
    setSource(URL.createObjectURL(file));
  }

  function save() {
    if (!source || !area) return;
    startSaving(async () => {
      let blob: Blob;
      try {
        blob = await cropToBlob(source, area);
      } catch {
        toast.error("Fotografia nuk mund të lexohet. Provoni një tjetër.");
        return;
      }
      const form = new FormData();
      form.append("photo", blob, "avatar.jpg");
      const res = await uploadAvatarAction(form);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setSource(null);
      toast.success("Fotografia u ruajt.");
      router.refresh();
    });
  }

  function remove() {
    startRemoving(async () => {
      const res = await removeAvatarAction();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Fotografia u hoq.");
      router.refresh();
    });
  }

  const step = (delta: number) => setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, +(z + delta).toFixed(2))));

  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="group relative rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue/40 focus-visible:ring-offset-2"
        aria-label={url ? "Ndrysho fotografinë" : "Ngarko fotografi"}
      >
        <UserAvatar url={url} label={label} className="h-[72px] w-[72px] text-[22px] sm:h-[88px] sm:w-[88px] sm:text-[26px]" />
        <span className="absolute bottom-0 right-0 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-ink-900 text-white transition-colors group-hover:bg-brand-blue">
          <Camera className="h-3.5 w-3.5" aria-hidden />
        </span>
      </button>

      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" className={ACTION} onClick={() => inputRef.current?.click()}>
            <Camera className="h-3.5 w-3.5" aria-hidden />
            {url ? "Ndrysho foton" : "Ngarko foto"}
          </Button>
          {url ? (
            <Button
              type="button"
              variant="ghost"
              className={`text-tone-danger-fg ${ACTION}`}
              disabled={removing}
              onClick={remove}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
              {removing ? "Duke hequr…" : "Hiq"}
            </Button>
          ) : null}
        </div>
        <p className="text-[12px] text-ink-500">
          JPG, PNG ose WebP. Shihet nga kolegët në kompani dhe, më vonë, në portalin e punonjësit.
        </p>
      </div>

      <input ref={inputRef} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden onChange={pick} />

      <Dialog open={source != null} onOpenChange={(open) => (!open && !saving ? setSource(null) : undefined)}>
        <DialogContent
          className="max-w-md gap-3 max-sm:h-[100dvh] max-sm:max-w-none max-sm:content-start max-sm:rounded-none"
          // Start on the zoom control: the one thing besides dragging that adjusts the crop.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            zoomRef.current?.focus({ preventScroll: true });
          }}
        >
          <DialogHeader>
            <DialogTitle>Rregulloni fotografinë</DialogTitle>
            <DialogDescription>Tërhiqeni për ta vendosur, zmadhoni me rrëshqitësin.</DialogDescription>
          </DialogHeader>

          <div className="relative -mx-5 aspect-square bg-ink-900 max-sm:mx-[-1.25rem]">
            {source ? (
              <Cropper
                image={source}
                crop={crop}
                zoom={zoom}
                minZoom={MIN_ZOOM}
                maxZoom={MAX_ZOOM}
                aspect={1}
                cropShape="round"
                showGrid={false}
                objectFit="cover"
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={onCropComplete}
              />
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <Button type="button" variant="ghost" className="h-10 w-10 p-0" onClick={() => step(-0.1)} aria-label="Zvogëlo">
              <Minus className="h-4 w-4" aria-hidden />
            </Button>
            <input
              ref={zoomRef}
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.01}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
              aria-label="Zmadhimi"
              className="h-10 flex-1 cursor-pointer accent-brand-blue"
            />
            <Button type="button" variant="ghost" className="h-10 w-10 p-0" onClick={() => step(0.1)} aria-label="Zmadho">
              <Plus className="h-4 w-4" aria-hidden />
            </Button>
          </div>

          <DialogFooter className="max-sm:mt-auto">
            <Button type="button" variant="secondary" className={ACTION} disabled={saving} onClick={() => setSource(null)}>
              Anulo
            </Button>
            <Button type="button" className={ACTION} disabled={saving || !area} onClick={save}>
              {saving ? "Duke ruajtur…" : "Ruaj fotografinë"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
