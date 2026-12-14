import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Image as ImageIcon,
  Info,
  Maximize2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { authFetch } from '../lib/firebase';
import {
  appendAuditLog,
  createThumbnailReview,
  deleteThumbnailReview,
  listThumbnailReviews,
} from '../lib/firestoreRepo';
import { formatDateShort } from '../lib/formatters';
import type { ApiEnvelope, ThumbnailReview, VideoFormatType } from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';
import { ImageLightbox } from '../components/ui/ImageLightbox';
import { useToast } from '../components/ui/ToastProvider';

type CritiquePayload = Omit<
  ThumbnailReview,
  'id' | 'userId' | 'createdAt' | 'videoTitle' | 'format' | 'hasUploadedImage'
>;

async function convertDataUrlToJpegOrPng(
  dataUrl: string,
  preferredMime: 'image/png' | 'image/jpeg',
): Promise<{ base64: string; mimeType: 'image/png' | 'image/jpeg' }> {
  return new Promise((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 1280;
      canvas.height = img.naturalHeight || 720;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable for image conversion.'));
        return;
      }
      ctx.drawImage(img, 0, 0);
      const outUrl = canvas.toDataURL(preferredMime, 0.92);
      const comma = outUrl.indexOf(',');
      if (comma === -1) {
        reject(new Error('Image encoding failed.'));
        return;
      }
      resolve({ base64: outUrl.slice(comma + 1), mimeType: preferredMime });
    };
    img.onerror = () => reject(new Error('Unable to decode image for YouTube thumbnail upload.'));
    img.src = dataUrl;
  });
}

export function ThumbnailsPage() {
  const { user, profile } = useAuth();
  const { status, videos, refreshWorkspaceData, pushWorkspaceNotification, connectYouTube } =
    useWorkspace();
  const { pushToast } = useToast();

  const [videoTitle, setVideoTitle] = useState('');
  const [format, setFormat] = useState<VideoFormatType>(
    profile?.preferredFormat === 'shorts' ? 'shorts' : 'long_form',
  );
  const [targetAudience, setTargetAudience] = useState('Viewers scanning YouTube home & search');
  const [notes, setNotes] = useState('');

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [mimeType, setMimeType] = useState<'image/png' | 'image/jpeg' | 'image/webp' | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [activeCritique, setActiveCritique] = useState<CritiquePayload | null>(null);
  const [reviews, setReviews] = useState<ThumbnailReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(true);

  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [applyModalOpen, setApplyModalOpen] = useState(false);
  const [applyingThumb, setApplyingThumb] = useState(false);

  useEffect(() => {
    if (!selectedVideoId && videos.length > 0) {
      setSelectedVideoId(videos[0].youtubeVideoId);
      if (!videoTitle.trim()) {
        setVideoTitle(videos[0].title);
      }
    }
  }, [videos, selectedVideoId, videoTitle]);

  const loadReviews = useCallback(async () => {
    if (!user) return;
    setLoadingReviews(true);
    try {
      const list = await listThumbnailReviews(user.uid, 30);
      setReviews(list);
    } finally {
      setLoadingReviews(false);
    }
  }, [user]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      pushToast({ title: 'Upload PNG, JPEG, or WEBP only', tone: 'error' });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      pushToast({
        title: 'File exceeds 2MB limit',
        description: 'YouTube Data API requires thumbnails to be 2MB or smaller.',
        tone: 'error',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx === -1) return;
      setPreviewUrl(dataUrl);
      setImageBase64(dataUrl.slice(commaIdx + 1));
      setMimeType(file.type as 'image/png' | 'image/jpeg' | 'image/webp');
    };
    reader.readAsDataURL(file);
  };

  const clearImage = () => {
    setPreviewUrl(null);
    setImageBase64(null);
    setMimeType(null);
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || videoTitle.trim().length < 2) return;
    setAnalyzing(true);
    try {
      const res = await authFetch('/api/thumbnails/analyze', {
        method: 'POST',
        body: JSON.stringify({
          videoTitle: videoTitle.trim(),
          format,
          targetAudience: targetAudience.trim(),
          notes: notes.trim(),
          ...(imageBase64 && mimeType ? { imageBase64, mimeType } : {}),
        }),
      });
      const json = (await res.json()) as ApiEnvelope<CritiquePayload>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to critique thumbnail.');
      }

      setActiveCritique(json.data);
      await createThumbnailReview(user.uid, {
        videoTitle: videoTitle.trim(),
        format,
        hasUploadedImage: Boolean(imageBase64),
        ...json.data,
      });
      await loadReviews();
      pushToast({ title: 'Thumbnail critique saved', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Thumbnail analysis failed',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const handleUploadThumbnailToYouTube = async () => {
    if (!user || !selectedVideoId || !previewUrl || !imageBase64 || !mimeType) return;
    setApplyingThumb(true);
    try {
      let uploadBase64 = imageBase64;
      let uploadMime: 'image/jpeg' | 'image/png' =
        mimeType === 'image/png' ? 'image/png' : 'image/jpeg';

      if (mimeType === 'image/webp') {
        const converted = await convertDataUrlToJpegOrPng(previewUrl, 'image/jpeg');
        uploadBase64 = converted.base64;
        uploadMime = converted.mimeType;
      }

      const res = await authFetch('/api/youtube/thumbnail', {
        method: 'POST',
        body: JSON.stringify({
          youtubeVideoId: selectedVideoId,
          imageBase64: uploadBase64,
          mimeType: uploadMime,
          confirmExplicitApproval: true,
        }),
      });
      const json = (await res.json()) as ApiEnvelope<{ youtubeVideoId: string }>;
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Unable to upload custom thumbnail.');
      }

      const matchedVideo = videos.find((v) => v.youtubeVideoId === selectedVideoId);
      await appendAuditLog(user.uid, {
        actionType: 'thumbnail_set',
        channelDocId: matchedVideo?.channelDocId || '',
        videoDocId: matchedVideo?.id || '',
        youtubeVideoId: selectedVideoId,
        draftId: '',
        summary: `Uploaded custom thumbnail (${uploadMime}) to "${matchedVideo?.title || selectedVideoId}".`,
        changedFields: ['thumbnail'],
        previousValues: { thumbnailUrl: matchedVideo?.thumbnailUrl || '' },
        newValues: { mimeType: uploadMime, uploadedAt: new Date().toISOString() },
        operationStatus: 'success',
      });
      await pushWorkspaceNotification({
        title: 'Custom thumbnail updated',
        message: `Uploaded new thumbnail for "${matchedVideo?.title || selectedVideoId}".`,
        category: 'seo',
        severity: 'success',
        actionUrl: matchedVideo ? `/videos/${matchedVideo.id}` : '/videos',
      });
      setApplyModalOpen(false);
      await refreshWorkspaceData();
      pushToast({ title: 'Thumbnail applied to YouTube video', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'YouTube thumbnail upload failed',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setApplyingThumb(false);
    }
  };

  const handleDeleteReview = async (id: string) => {
    await deleteThumbnailReview(id);
    setReviews((prev) => prev.filter((r) => r.id !== id));
    pushToast({ title: 'Review deleted', tone: 'info' });
  };

  const selectedVideo = videos.find((v) => v.youtubeVideoId === selectedVideoId) || null;
  const canApplyToYouTube = Boolean(status?.connected && status?.hasWriteScope && previewUrl && selectedVideoId);

  return (
    <AppShell
      title="Thumbnail Studio & Critique"
      subtitle="Evaluate mobile legibility, focal hierarchy, and title-to-thumbnail contrast — and upload approved thumbnails directly to synced videos."
    >
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Input + Preview + Direct Upload */}
        <section className="lg:col-span-5 space-y-5">
          <form
            onSubmit={handleAnalyze}
            className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-4"
          >
            <div>
              <label
                htmlFor="th-title"
                className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Paired Video Title *
              </label>
              <input
                id="th-title"
                type="text"
                required
                value={videoTitle}
                onChange={(e) => setVideoTitle(e.target.value)}
                placeholder="e.g. Why Most Desk Setups Look Flat on Camera"
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="th-format"
                  className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]"
                >
                  Format
                </label>
                <select
                  id="th-format"
                  value={format}
                  onChange={(e) => setFormat(e.target.value as VideoFormatType)}
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
                >
                  <option value="long_form">16:9 Thumbnail</option>
                  <option value="shorts">Shorts Cover</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="th-aud"
                  className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]"
                >
                  Target Audience
                </label>
                <input
                  id="th-aud"
                  type="text"
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="th-notes"
                className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]"
              >
                Concept / visual notes
              </label>
              <textarea
                id="th-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Describe foreground subject, overlay words, or lighting contrast..."
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2 text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--ink-secondary)]">
                Thumbnail frame (PNG/JPEG/WEBP, max 2MB for YouTube upload)
              </label>
              <div className="rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--surface-elevated)] p-4 text-center">
                {previewUrl ? (
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => setLightboxOpen(true)}
                      aria-label="Inspect uploaded thumbnail full size"
                      className="group relative mx-auto block overflow-hidden rounded border border-[var(--border-hairline)]"
                    >
                      <img
                        src={previewUrl}
                        alt="Uploaded thumbnail preview"
                        className="aspect-video max-h-44 object-cover"
                      />
                      <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded bg-black/75 px-2 py-1 text-[10px] font-medium text-white opacity-90 group-hover:opacity-100">
                        <Maximize2 className="h-3 w-3" />
                        <span>Expand</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={clearImage}
                      className="text-xs text-[var(--status-bad)] underline underline-offset-4"
                    >
                      Remove image
                    </button>
                  </div>
                ) : (
                  <label className="flex cursor-pointer flex-col items-center gap-2 py-2 text-xs text-[var(--ink-muted)] hover:text-[var(--ink)]">
                    <Upload className="h-5 w-5" />
                    <span>Click to upload thumbnail frame</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={analyzing || videoTitle.trim().length < 2}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent-red)] px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4" />
              <span>{analyzing ? 'Critiquing Packaging...' : 'Evaluate Thumbnail Packaging'}</span>
            </button>
          </form>

          {previewUrl && (
            <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-4 space-y-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                Mobile Feed Simulation (168×94px)
              </p>
              <div className="flex items-start gap-3">
                <img
                  src={previewUrl}
                  alt="Mobile size simulation"
                  className="h-[68px] w-[120px] shrink-0 rounded border border-[var(--border-hairline)] object-cover"
                />
                <p className="line-clamp-2 text-xs font-medium text-[var(--ink)]">
                  {videoTitle || 'Your paired title appears here'}
                </p>
              </div>
            </div>
          )}

          {/* Apply Uploaded Thumbnail Directly to YouTube Video */}
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-medium text-[var(--ink)]">
                Apply Thumbnail to YouTube Video
              </h2>
              <ShieldCheck className="h-4 w-4 text-[var(--accent-red)]" />
            </div>

            {!status?.connected ? (
              <p className="text-xs text-[var(--ink-muted)]">
                Connect your YouTube channel to push custom thumbnails live.
              </p>
            ) : !status.hasWriteScope ? (
              <div className="space-y-2">
                <p className="text-xs text-[var(--status-warn)]">
                  Current connection is read-only. Reconnect with write access to set thumbnails.
                </p>
                <button
                  type="button"
                  onClick={() => void connectYouTube(true)}
                  className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]"
                >
                  Grant Write Access
                </button>
              </div>
            ) : videos.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">
                Sync your channel videos first to select a target upload.
              </p>
            ) : (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="th-target-video"
                    className="mb-1 block text-[11px] text-[var(--ink-muted)]"
                  >
                    Target synced video
                  </label>
                  <select
                    id="th-target-video"
                    value={selectedVideoId}
                    onChange={(e) => {
                      const vid = videos.find((v) => v.youtubeVideoId === e.target.value);
                      setSelectedVideoId(e.target.value);
                      if (vid) setVideoTitle(vid.title);
                    }}
                    className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
                  >
                    {videos.map((v) => (
                      <option key={v.id} value={v.youtubeVideoId}>
                        {v.title}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  disabled={!canApplyToYouTube}
                  onClick={() => setApplyModalOpen(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2.5 text-xs font-medium text-[var(--ink)] transition-colors hover:border-[var(--accent-red)] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--accent-red)]" />
                  <span>Review &amp; Apply Thumbnail Live</span>
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Right: Active Critique + Saved Reviews */}
        <section className="lg:col-span-7 space-y-5">
          {analyzing ? (
            <DeveluvLoader context="thumbnail" />
          ) : activeCritique ? (
            <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
                <h2 className="font-display text-base font-medium text-[var(--ink)]">
                  Packaging Critique (Develuv Estimate)
                </h2>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { label: 'Mobile Readability', text: activeCritique.mobileReadability },
                  { label: 'Contrast & Hierarchy', text: activeCritique.contrastHierarchy },
                  { label: 'Focal Clarity', text: activeCritique.focalClarity },
                  { label: 'Title Complement', text: activeCritique.titleComplement },
                ].map((block) => (
                  <div
                    key={block.label}
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3.5"
                  >
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                      {block.label}
                    </p>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {block.text}
                    </p>
                  </div>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3.5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--status-good)]">
                    Strengths
                  </p>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-[var(--ink-secondary)]">
                    {activeCritique.strengths.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3.5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--status-warn)]">
                    Suggested Refinements
                  </p>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-[var(--ink-secondary)]">
                    {activeCritique.improvements.map((imp) => (
                      <li key={imp}>{imp}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {activeCritique.alternativeConcepts.length > 0 && (
                <div className="space-y-2">
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                    Alternative Visual Directions
                  </p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {activeCritique.alternativeConcepts.map((alt, idx) => (
                      <div
                        key={idx}
                        className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3 text-xs space-y-1"
                      >
                        <p className="font-medium text-[var(--ink)]">
                          {alt.overlayText || 'Minimal / Textless'}
                        </p>
                        <p className="text-[var(--ink-secondary)]">{alt.concept}</p>
                        <p className="text-[11px] text-[var(--ink-muted)]">{alt.layout}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <p className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                <Info className="h-3.5 w-3.5 shrink-0" />
                <span>{activeCritique.disclaimer}</span>
              </p>
            </div>
          ) : (
            <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-8 text-center">
              <ImageIcon className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
              <h2 className="mt-3 font-display text-base font-medium text-[var(--ink)]">
                Upload a thumbnail or describe a concept
              </h2>
              <p className="mx-auto mt-1.5 max-w-md text-xs text-[var(--ink-muted)]">
                Develuv reviews contrast separation, mobile readability, and whether the image adds
                tension without repeating the video title word-for-word.
              </p>
            </div>
          )}

          {/* Saved Reviews History */}
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-3">
            <h2 className="font-display text-base font-medium text-[var(--ink)]">
              Saved Thumbnail Critiques ({reviews.length})
            </h2>
            {loadingReviews ? (
              <DeveluvLoader context="thumbnail" compact />
            ) : reviews.length === 0 ? (
              <p className="text-xs text-[var(--ink-muted)]">No thumbnail critiques saved yet.</p>
            ) : (
              <ul className="space-y-2.5">
                {reviews.map((rev) => (
                  <li
                    key={rev.id}
                    className="flex items-start justify-between gap-3 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3.5 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-medium text-[var(--ink)]">{rev.videoTitle}</p>
                      <p className="text-[var(--ink-muted)]">
                        {rev.format} · {rev.hasUploadedImage ? 'Image evaluated' : 'Concept notes'} ·{' '}
                        {formatDateShort(rev.createdAt)}
                      </p>
                      <p className="text-[var(--ink-secondary)]">{rev.mobileReadability}</p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete critique for ${rev.videoTitle}`}
                      onClick={() => void handleDeleteReview(rev.id)}
                      className="rounded p-1.5 text-[var(--ink-muted)] hover:text-[var(--status-bad)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      {/* Explicit Approval Modal for Live Thumbnail Upload */}
      {applyModalOpen && previewUrl && selectedVideo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm live thumbnail update"
          onClick={() => !applyingThumb && setApplyModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-lg border border-[var(--border-strong)] bg-[var(--surface-card)] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--accent-red)]">
                  Explicit Approval Required
                </p>
                <h2 className="mt-1 font-display text-lg font-medium text-[var(--ink)]">
                  Replace Live YouTube Thumbnail
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => !applyingThumb && setApplyModalOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-[var(--ink-secondary)]">
              You are about to replace the live thumbnail for{' '}
              <strong className="text-[var(--ink)]">{selectedVideo.title}</strong> (
              <span className="font-mono">{selectedVideo.youtubeVideoId}</span>). No other video
              metadata or privacy settings will be altered.
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <p className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">Current</p>
                {selectedVideo.thumbnailUrl ? (
                  <img
                    src={selectedVideo.thumbnailUrl}
                    alt={selectedVideo.title}
                    referrerPolicy="no-referrer"
                    className="aspect-video w-full rounded border border-[var(--border-hairline)] object-cover"
                  />
                ) : (
                  <div className="aspect-video w-full rounded border border-[var(--border-hairline)] bg-[var(--surface-elevated)]" />
                )}
              </div>
              <div className="space-y-1">
                <p className="font-mono text-[10px] uppercase text-[var(--accent-red)]">New</p>
                <img
                  src={previewUrl}
                  alt="New custom thumbnail"
                  className="aspect-video w-full rounded border border-[var(--accent-red)]/50 object-cover"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={applyingThumb}
                onClick={() => setApplyModalOpen(false)}
                className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={applyingThumb}
                onClick={() => void handleUploadThumbnailToYouTube()}
                className="rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:opacity-50"
              >
                {applyingThumb ? 'Uploading...' : 'Confirm & Upload to YouTube'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ImageLightbox
        open={lightboxOpen}
        src={previewUrl || ''}
        alt={videoTitle || 'Uploaded thumbnail preview'}
        caption={videoTitle ? `Paired title: ${videoTitle}` : undefined}
        onClose={() => setLightboxOpen(false)}
      />
    </AppShell>
  );
}
