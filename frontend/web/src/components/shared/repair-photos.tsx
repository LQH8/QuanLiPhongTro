/** Thumbnails of the photos sent with a repair; a tap opens the full photo in a new tab. */
export function RepairPhotos({ paths, urls, title }: { paths: string[]; urls: Record<string, string>; title: string }) {
  if (!paths?.length) return null;
  const shown = paths.filter((p) => urls[p]);
  if (!shown.length) return <p className="text-[14px] text-muted-foreground-subtle">Có {paths.length} ảnh nhưng chưa mở được. Tải lại trang để thử lại.</p>;
  return (
    <ul className="flex flex-wrap gap-2" aria-label={`Ảnh của yêu cầu ${title}`}>
      {shown.map((p, i) => (
        <li key={p}>
          <a href={urls[p]} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-border">
            {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL of a private bucket */}
            <img src={urls[p]} alt={`Ảnh ${i + 1}: ${title}`} loading="lazy" className="size-20 object-cover" />
          </a>
        </li>
      ))}
    </ul>
  );
}
