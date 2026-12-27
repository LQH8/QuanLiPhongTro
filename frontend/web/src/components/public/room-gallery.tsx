"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";

/** Photos of one vacant room: a strip that scrolls sideways, a tap opens the large view. */
export function RoomGallery({ code, urls }: { code: string; urls: string[] }) {
  const [at, setAt] = React.useState<number | null>(null);
  const step = (by: number) => setAt((i) => (i === null ? i : (i + by + urls.length) % urls.length));
  return (
    <>
      <ul className="-mx-5 flex scroll-px-5 snap-x gap-2 overflow-x-auto px-5 pb-1" aria-label={`Ảnh phòng ${code}`}>
        {urls.map((u, i) => (
          <li key={u} className="shrink-0 snap-start">
            <button type="button" onClick={() => setAt(i)} aria-label={`Xem lớn ảnh ${i + 1} phòng ${code}`} className="block overflow-hidden rounded-xl border border-border">
              {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL of a private bucket */}
              <img src={u} alt="" loading="lazy" className="h-40 w-52 object-cover sm:h-44 sm:w-60" />
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={at !== null} onOpenChange={(o) => (o ? null : setAt(null))}>
        {at !== null ? (
          <DialogContent title={`Phòng ${code}`} description={`Ảnh ${at + 1} trên ${urls.length}`} size="xl">
            {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL of a private bucket */}
            <img src={urls[at]} alt={`Ảnh ${at + 1} của phòng ${code}`} className="mx-auto max-h-[65dvh] rounded-xl object-contain" />
            {urls.length > 1 ? (
              <div className="mt-4 flex justify-center gap-2">
                <Button type="button" variant="outline" onClick={() => step(-1)}>
                  <ChevronLeft aria-hidden /> Ảnh trước
                </Button>
                <Button type="button" variant="outline" onClick={() => step(1)}>
                  Ảnh sau <ChevronRight aria-hidden />
                </Button>
              </div>
            ) : null}
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  );
}
