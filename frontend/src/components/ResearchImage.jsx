import { useEffect, useRef, useState } from "react";
import ArtifactImage from "./ArtifactImage";
import { applicationImageUrl, chicagoPhotoUrl, getPrivateImageBlob, imagePreviewUrl, safeHttpUrl } from "../../lib/ingestApi";

function PrimaryImage({ source, name, className, fallback, waitForViewport = false }) {
  const privateUrl = applicationImageUrl(source);
  const [objectUrl, setObjectUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  const [decoded, setDecoded] = useState(false);
  const active = useRef(true);
  const placeholder = useRef(null);

  useEffect(() => {
    active.current = true;
    const controller = new AbortController();
    let allocatedUrl;
    let observer;
    function load() {
      getPrivateImageBlob(privateUrl, controller.signal).then(blob => {
        if (controller.signal.aborted || !active.current) return;
        allocatedUrl = URL.createObjectURL(blob);
        setObjectUrl(allocatedUrl);
      }).catch(() => {
        if (!controller.signal.aborted && active.current) setFailed(true);
      });
    }
    if (privateUrl && waitForViewport && placeholder.current && 'IntersectionObserver' in window) {
      // Queue museum downloads for nearby cards before reaching the provider's rate limit.
      observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting || controller.signal.aborted) return;
        observer.disconnect();
        load();
      }, { rootMargin: '320px' });
      observer.observe(placeholder.current);
    } else if (privateUrl) load();
    return () => {
      active.current = false;
      observer?.disconnect();
      controller.abort();
      if (allocatedUrl) URL.revokeObjectURL(allocatedUrl);
    };
  }, [privateUrl, waitForViewport]);

  const src = privateUrl ? objectUrl : safeHttpUrl(source);
  const loading = !failed && (privateUrl ? !objectUrl : !!src);
  if (failed || !src) {
    if (!loading && fallback) return fallback;
    const message = loading ? "Loading photograph…" : "Image unavailable";
    return <div ref={placeholder} className={`flex items-center justify-center bg-base-200 p-4 text-center text-base-content/70 ${className}`}
      role={loading ? "status" : "img"} aria-label={`${name}: ${message}`}><span>{message}</span></div>;
  }
  return <>
    <img src={src} alt={name} className={className} loading="lazy" referrerPolicy="no-referrer"
      aria-busy={!decoded}
      onLoad={() => { if (active.current) setDecoded(true); }}
      onError={() => { if (active.current) setFailed(true); }} />
    {!decoded ? <span role="status" className="sr-only">Loading photograph for {name}…</span> : null}
  </>;
}

export default function ResearchImage({ record, image = record.primaryImage, className = "", fallback }) {
  const managedSource = image && imagePreviewUrl(image);
  const source = managedSource || record.imageSourceUrl;
  const name = image?.caption || record.itemName || "Artifact photograph";
  const direct = managedSource
    ? <PrimaryImage key={`${image.id}:${source}`} source={source} name={name} className={className} fallback={fallback} />
    : <ArtifactImage source={source} name={name} className={className} fallback={fallback} />;
  const museum = chicagoPhotoUrl(record, source);
  return museum
    ? <PrimaryImage key={museum} source={museum} name={name} className={className} fallback={direct} waitForViewport />
    : direct;
}
