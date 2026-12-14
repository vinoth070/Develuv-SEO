import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clipboard,
  FilePlus2,
  ListChecks,
  MessageSquarePlus,
  RefreshCw,
  Save,
  Send,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useWorkspace } from '../contexts/WorkspaceContext';
import { authFetch } from '../lib/firebase';
import {
  appendAuditLog,
  createSeoDraft,
  createSeoReport,
  getUserVideoById,
  listSeoDrafts,
  updateSeoDraft,
} from '../lib/firestoreRepo';
import type {
  ApiEnvelope,
  ChecklistItem,
  SeoDraft,
  ThumbnailDirection,
  TitleOption,
  VideoFormatType,
  VideoRecord,
} from '../types/develuv';
import { AppShell } from '../components/app/AppShell';
import { ChecklistPanel } from '../components/app/ChecklistPanel';
import { useToast } from '../components/ui/ToastProvider';
import { DeveluvLoader } from '../components/ui/DeveluvLoader';

interface GeneratedSeoResponse {
  output: {
    titleOptions: TitleOption[];
    recommendedTitle: string;
    description: string;
    tags: string[];
    hashtags: string[];
    primaryKeyword: string;
    supportingKeywords: string[];
    chaptersSuggestion?: string[];
    pinnedCommentIdea?: string;
    thumbnailDirection: ThumbnailDirection;
    caveats: string[];
  };
  checklist: {
    score: number;
    label: string;
    items: ChecklistItem[];
  };
}

export function SeoStudioPage() {
  const { user, profile } = useAuth();
  const {
    status,
    channel,
    videos,
    drafts,
    connectYouTube,
    syncChannelAndVideos,
    refreshWorkspaceData,
    seoFormState,
    setSeoFormState,
  } = useWorkspace();
  const { pushToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [sourceType, setSourceType] = useState<'existing_video' | 'new_idea'>(
    seoFormState?.sourceType ?? 'new_idea',
  );
  const [selectedVideoId, setSelectedVideoId] = useState<string>(
    seoFormState?.selectedVideoId ?? '',
  );
  const [selectedVideo, setSelectedVideo] = useState<VideoRecord | null>(null);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [activeDraftVersion, setActiveDraftVersion] = useState<number>(1);

  // Input context form (restored from WorkspaceContext if returning across routes)
  const [topic, setTopic] = useState(seoFormState?.topic ?? '');
  const [summary, setSummary] = useState(seoFormState?.summary ?? '');
  const [language, setLanguage] = useState(
    seoFormState?.language || profile?.preferredLanguage || 'English',
  );
  const [audience, setAudience] = useState(
    seoFormState?.audience || 'Creators and viewers searching this topic',
  );
  const [format, setFormat] = useState<VideoFormatType>(
    seoFormState?.format ?? (profile?.preferredFormat === 'shorts' ? 'shorts' : 'long_form'),
  );
  const [tone, setTone] = useState(
    seoFormState?.tone || profile?.preferredTone || 'Clear & analytical',
  );
  const [targetKeyword, setTargetKeyword] = useState(seoFormState?.targetKeyword ?? '');
  const [importantPhrases, setImportantPhrases] = useState(seoFormState?.importantPhrases ?? '');
  const [includeHashtags, setIncludeHashtags] = useState(
    seoFormState?.includeHashtags ?? (profile?.aiIncludeHashtags ?? true),
  );

  // Editable draft outputs
  const [titleOptions, setTitleOptions] = useState<TitleOption[]>([]);
  const [title, setTitle] = useState(seoFormState?.title ?? '');
  const [description, setDescription] = useState(seoFormState?.description ?? '');
  const [tagsText, setTagsText] = useState(seoFormState?.tagsText ?? '');
  const [hashtagsText, setHashtagsText] = useState(seoFormState?.hashtagsText ?? '');
  const [primaryKeyword, setPrimaryKeyword] = useState(seoFormState?.primaryKeyword ?? '');
  const [supportingKeywordsText, setSupportingKeywordsText] = useState(
    seoFormState?.supportingKeywordsText ?? '',
  );
  const [chaptersSuggestion, setChaptersSuggestion] = useState<string[]>([]);
  const [pinnedCommentIdea, setPinnedCommentIdea] = useState('');
  const [thumbConcept, setThumbConcept] = useState('');
  const [thumbComposition, setThumbComposition] = useState('');
  const [thumbOverlay, setThumbOverlay] = useState('');
  const [caveats, setCaveats] = useState<string[]>([]);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [checklistScore, setChecklistScore] = useState<number>(0);

  // UI states
  const [generating, setGenerating] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Side-by-side diff apply modal state
  const [applyModalOpen, setApplyModalOpen] = useState(false);
  const [applyTitle, setApplyTitle] = useState(true);
  const [applyDesc, setApplyDesc] = useState(true);
  const [applyTags, setApplyTags] = useState(true);
  const [explicitConfirm, setExplicitConfirm] = useState(false);
  const [applying, setApplying] = useState(false);

  // Persist form draft in WorkspaceContext so navigation never loses unsaved edits
  useEffect(() => {
    setSeoFormState({
      sourceType,
      selectedVideoId,
      topic,
      summary,
      language,
      audience,
      format,
      tone,
      targetKeyword,
      importantPhrases,
      includeHashtags,
      title,
      description,
      tagsText,
      hashtagsText,
      primaryKeyword,
      supportingKeywordsText,
    });
  }, [
    sourceType,
    selectedVideoId,
    topic,
    summary,
    language,
    audience,
    format,
    tone,
    targetKeyword,
    importantPhrases,
    includeHashtags,
    title,
    description,
    tagsText,
    hashtagsText,
    primaryKeyword,
    supportingKeywordsText,
    setSeoFormState,
  ]);

  const parsedTags = useMemo(
    () =>
      tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 35),
    [tagsText],
  );

  const parsedHashtags = useMemo(
    () =>
      hashtagsText
        .split(/[,\s]+/)
        .map((h) => h.trim())
        .filter(Boolean)
        .map((h) => (h.startsWith('#') ? h : `#${h}`))
        .slice(0, 8),
    [hashtagsText],
  );

  const parsedSupporting = useMemo(
    () =>
      supportingKeywordsText
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 12),
    [supportingKeywordsText],
  );

  const applyVideoSelection = (vid: VideoRecord) => {
    setSourceType('existing_video');
    setSelectedVideoId(vid.id);
    setSelectedVideo(vid);
    setTopic(vid.title);
    setSummary(
      vid.description
        ? vid.description.slice(0, 1500)
        : `Existing YouTube video: ${vid.title}`,
    );
    setFormat(vid.formatClassification === 'short_candidate' ? 'shorts' : 'long_form');
    setTitle(vid.title);
    setDescription(vid.description);
    setTagsText(vid.tags.join(', '));
  };

  const loadDraftIntoEditor = (draft: SeoDraft) => {
    setActiveDraftId(draft.id);
    setActiveDraftVersion(draft.version);
    setSourceType(draft.sourceType);
    setSelectedVideoId(draft.videoDocId);

    setTopic(draft.inputContext.topic);
    setSummary(draft.inputContext.summary);
    setLanguage(draft.inputContext.language);
    setAudience(draft.inputContext.audience);
    setFormat(draft.inputContext.format);
    setTone(draft.inputContext.tone);
    setImportantPhrases(draft.inputContext.importantPhrases);
    setTargetKeyword(draft.inputContext.targetKeyword);

    setTitleOptions(draft.titleOptions);
    setTitle(draft.title);
    setDescription(draft.description);
    setTagsText(draft.tags.join(', '));
    setHashtagsText(draft.hashtags.join(' '));
    setPrimaryKeyword(draft.primaryKeyword);
    setSupportingKeywordsText(draft.supportingKeywords.join(', '));
    setThumbConcept(draft.thumbnailDirection.concept);
    setThumbComposition(draft.thumbnailDirection.composition);
    setThumbOverlay(draft.thumbnailDirection.textOverlay);
    setCaveats(draft.caveats);
    setChecklist(draft.checklist);
    setChecklistScore(draft.checklistScore);
  };

  // Handle query params (?videoId=, ?draftId=, ?topic=, ?keyword=, ?format=)
  useEffect(() => {
    if (!user) return;
    let active = true;
    const init = async () => {
      const qDraftId = searchParams.get('draftId');
      const qVideoId = searchParams.get('videoId');
      const qTopic = searchParams.get('topic');
      const qKeyword = searchParams.get('keyword');
      const qFormat = searchParams.get('format');
      const qNotes = searchParams.get('notes');

      if (qDraftId) {
        const allDrafts = drafts.length > 0 ? drafts : await listSeoDrafts(user.uid, 60);
        const found = allDrafts.find((d) => d.id === qDraftId);
        if (active && found) {
          loadDraftIntoEditor(found);
          if (found.videoDocId) {
            const linked =
              videos.find((v) => v.id === found.videoDocId) ||
              (await getUserVideoById(found.videoDocId));
            if (active && linked) {
              setSelectedVideo(linked);
              setSelectedVideoId(linked.id);
            }
          }
          return;
        }
      }

      if (qVideoId) {
        const foundVid =
          videos.find((v) => v.id === qVideoId) || (await getUserVideoById(qVideoId));
        if (active && foundVid) {
          applyVideoSelection(foundVid);
          return;
        }
      }

      if (qTopic || qKeyword || qFormat || qNotes) {
        setSourceType('new_idea');
        if (qTopic) setTopic(qTopic);
        if (qKeyword) {
          setTargetKeyword(qKeyword);
          setPrimaryKeyword(qKeyword);
        }
        if (qFormat === 'shorts' || qFormat === 'long_form') {
          setFormat(qFormat);
        }
        if (qNotes) {
          setSummary(qNotes);
        }
      } else if (selectedVideoId && !selectedVideo) {
        const foundVid = videos.find((v) => v.id === selectedVideoId);
        if (foundVid) setSelectedVideo(foundVid);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [user, searchParams]);

  const handleVideoDropdownChange = (nextId: string) => {
    if (!nextId) {
      setSelectedVideoId('');
      setSelectedVideo(null);
      return;
    }
    const found = videos.find((v) => v.id === nextId);
    if (found) {
      applyVideoSelection(found);
      setSearchParams({ videoId: found.id });
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (topic.trim().length < 3) {
      setFormError('Please enter a topic or working title (at least 3 characters).');
      return;
    }
    if (summary.trim().length < 10) {
      setFormError(
        'Please provide a brief video summary (at least 10 characters) so AI stays grounded in your real content.',
      );
      return;
    }

    setGenerating(true);
    try {
      const res = await authFetch('/api/seo/generate', {
        method: 'POST',
        body: JSON.stringify({
          sourceType,
          youtubeVideoId: selectedVideo?.youtubeVideoId || '',
          topic: topic.trim(),
          summary: summary.trim(),
          language: language.trim() || 'English',
          audience: audience.trim(),
          format,
          tone: tone.trim(),
          importantPhrases: importantPhrases.trim(),
          targetKeyword: targetKeyword.trim(),
          includeHashtags,
          existingTitle: selectedVideo?.title || '',
          existingDescription: selectedVideo?.description || '',
          existingTags: selectedVideo?.tags || [],
        }),
      });
      const json = (await res.json()) as ApiEnvelope<GeneratedSeoResponse>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Failed to generate SEO draft.');
      }

      const { output, checklist: cl } = json.data;
      setTitleOptions(output.titleOptions);
      setTitle(output.recommendedTitle);
      setDescription(output.description);
      setTagsText(output.tags.join(', '));
      setHashtagsText(output.hashtags.join(' '));
      setPrimaryKeyword(output.primaryKeyword);
      setSupportingKeywordsText(output.supportingKeywords.join(', '));
      setChaptersSuggestion(output.chaptersSuggestion || []);
      setPinnedCommentIdea(output.pinnedCommentIdea || '');
      setThumbConcept(output.thumbnailDirection.concept);
      setThumbComposition(output.thumbnailDirection.composition);
      setThumbOverlay(output.thumbnailDirection.textOverlay);
      setCaveats(output.caveats);
      setChecklist(cl.items);
      setChecklistScore(cl.score);

      if (user) {
        await appendAuditLog(user.uid, {
          actionType: 'ai_generate',
          channelDocId: channel?.id || '',
          videoDocId: selectedVideo?.id || '',
          youtubeVideoId: selectedVideo?.youtubeVideoId || '',
          draftId: activeDraftId || '',
          summary: `Generated SEO draft "${output.recommendedTitle}" (${cl.score}/100 Develuv estimate).`,
          changedFields: ['title', 'description', 'tags', 'hashtags'],
          previousValues: {},
          newValues: { title: output.recommendedTitle, checklistScore: cl.score },
          operationStatus: 'success',
        });
      }

      pushToast({ title: 'SEO draft generated', tone: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate SEO metadata.';
      setFormError(msg);
      pushToast({ title: 'Generation failed', description: msg, tone: 'error' });
    } finally {
      setGenerating(false);
    }
  };

  const handleAnalyzeChecklist = async () => {
    setAnalyzing(true);
    try {
      const res = await authFetch('/api/seo/analyze', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          tags: parsedTags,
          hashtags: parsedHashtags,
          primaryKeyword: primaryKeyword || targetKeyword,
          format,
          thumbnailNotes: `${thumbConcept} ${thumbComposition}`.trim(),
        }),
      });
      const json = (await res.json()) as ApiEnvelope<{
        score: number;
        label: string;
        items: ChecklistItem[];
      }>;
      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Checklist analysis failed.');
      }
      setChecklist(json.data.items);
      setChecklistScore(json.data.score);
      pushToast({ title: `Checklist updated (${json.data.score}/100 est.)`, tone: 'info' });
    } catch (err) {
      pushToast({
        title: 'Checklist check failed',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setAnalyzing(false);
    }
  };

  const copyValue = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      pushToast({ title: 'Clipboard access blocked by browser', tone: 'error' });
    }
  };

  const insertChaptersIntoDescription = () => {
    if (chaptersSuggestion.length === 0) return;
    const block = `\n\nChapters:\n${chaptersSuggestion.join('\n')}`;
    if (description.includes('Chapters:')) return;
    setDescription((prev) => `${prev.trim()}${block}`);
    pushToast({ title: 'Inserted chapter markers into description', tone: 'info' });
  };

  const handleSaveDraft = async (asNewVersion: boolean) => {
    if (!user) return;
    if (!title.trim()) {
      pushToast({ title: 'Add a title before saving a draft', tone: 'error' });
      return;
    }
    setSaving(true);
    try {
      if (!asNewVersion && activeDraftId) {
        await updateSeoDraft(activeDraftId, {
          title: title.trim(),
          description,
          tags: parsedTags,
          hashtags: parsedHashtags,
          primaryKeyword,
          supportingKeywords: parsedSupporting,
          thumbnailDirection: {
            concept: thumbConcept,
            composition: thumbComposition,
            textOverlay: thumbOverlay,
          },
          titleOptions,
          checklist,
          checklistScore,
          caveats,
          status: 'reviewed',
        });
        await refreshWorkspaceData();
        pushToast({ title: `Updated draft v${activeDraftVersion}`, tone: 'success' });
      } else {
        const existingDrafts = await listSeoDrafts(user.uid, 80);
        const related = existingDrafts.filter(
          (d) =>
            (selectedVideo && d.videoDocId === selectedVideo.id) ||
            (!selectedVideo && d.inputContext.topic === topic.trim()),
        );
        const nextVersion =
          related.length > 0 ? Math.max(...related.map((d) => d.version)) + 1 : 1;

        const newId = await createSeoDraft(user.uid, {
          videoDocId: selectedVideo?.id || '',
          youtubeVideoId: selectedVideo?.youtubeVideoId || '',
          sourceType,
          title: title.trim(),
          description,
          tags: parsedTags,
          hashtags: parsedHashtags,
          primaryKeyword,
          supportingKeywords: parsedSupporting,
          thumbnailDirection: {
            concept: thumbConcept,
            composition: thumbComposition,
            textOverlay: thumbOverlay,
          },
          titleOptions,
          checklist,
          checklistScore,
          inputContext: {
            topic,
            summary,
            language,
            audience,
            format,
            tone,
            importantPhrases,
            targetKeyword,
          },
          caveats,
          version: nextVersion,
          status: 'draft',
        });
        setActiveDraftId(newId);
        setActiveDraftVersion(nextVersion);
        await appendAuditLog(user.uid, {
          actionType: 'draft_saved',
          channelDocId: channel?.id || '',
          videoDocId: selectedVideo?.id || '',
          youtubeVideoId: selectedVideo?.youtubeVideoId || '',
          draftId: newId,
          summary: `Saved SEO draft v${nextVersion}: "${title.trim()}"`,
          changedFields: ['title', 'description', 'tags'],
          previousValues: {},
          newValues: { version: nextVersion, checklistScore },
          operationStatus: 'success',
        });
        await refreshWorkspaceData();
        pushToast({ title: `Saved new draft v${nextVersion}`, tone: 'success' });
      }
    } catch (err) {
      pushToast({
        title: 'Failed to save draft',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveReport = async () => {
    if (!user || !title.trim()) return;
    setSaving(true);
    try {
      const today = new Date().toISOString().slice(0, 10);
      const reportId = await createSeoReport(user.uid, {
        channelDocId: channel?.id || '',
        videoDocId: selectedVideo?.id || '',
        draftId: activeDraftId || '',
        reportTitle: `SEO Brief: ${title.trim()}`,
        summaryText: `Format: ${format}. Readiness checklist (Develuv estimate): ${checklistScore}/100. Primary keyword: ${primaryKeyword || 'Not specified'}.`,
        checklistScore,
        reportPayload: {
          title,
          description,
          tags: parsedTags,
          hashtags: parsedHashtags,
          primaryKeyword,
          supportingKeywords: parsedSupporting,
          chaptersSuggestion,
          pinnedCommentIdea,
          thumbnailDirection: {
            concept: thumbConcept,
            composition: thumbComposition,
            textOverlay: thumbOverlay,
          },
          checklist,
          caveats,
        },
        sourcePeriodStart: today,
        sourcePeriodEnd: today,
      });

      await appendAuditLog(user.uid, {
        actionType: 'report_created',
        channelDocId: channel?.id || '',
        videoDocId: selectedVideo?.id || '',
        youtubeVideoId: selectedVideo?.youtubeVideoId || '',
        draftId: activeDraftId || '',
        summary: `Saved SEO report "${title.trim()}" (${reportId}).`,
        changedFields: [],
        previousValues: {},
        newValues: { reportId },
        operationStatus: 'success',
      });

      pushToast({ title: 'Report saved to Reports library', tone: 'success' });
    } catch (err) {
      pushToast({
        title: 'Failed to save report',
        description: err instanceof Error ? err.message : undefined,
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleApplyToYouTube = async () => {
    if (!user || !selectedVideo) return;
    const fields: Array<'title' | 'description' | 'tags'> = [];
    if (applyTitle) fields.push('title');
    if (applyDesc) fields.push('description');
    if (applyTags) fields.push('tags');

    if (fields.length === 0 || !explicitConfirm) return;

    setApplying(true);
    try {
      const res = await authFetch('/api/seo/apply', {
        method: 'POST',
        body: JSON.stringify({
          youtubeVideoId: selectedVideo.youtubeVideoId,
          draftId: activeDraftId || '',
          confirmExplicitApproval: true,
          fields,
          proposed: {
            title: applyTitle ? title.trim() : undefined,
            description: applyDesc ? description : undefined,
            tags: applyTags ? parsedTags : undefined,
          },
        }),
      });
      const json = (await res.json()) as ApiEnvelope<{
        youtubeVideoId: string;
        changedFields: string[];
        previousValues: Record<string, unknown>;
        newValues: Record<string, unknown>;
      }>;

      if (!res.ok || !json.success || !json.data) {
        throw new Error(json.error?.message || 'Unable to apply metadata to YouTube.');
      }

      if (activeDraftId) {
        await updateSeoDraft(activeDraftId, { status: 'applied' });
      }

      await appendAuditLog(user.uid, {
        actionType: 'youtube_apply',
        channelDocId: channel?.id || '',
        videoDocId: selectedVideo.id,
        youtubeVideoId: selectedVideo.youtubeVideoId,
        draftId: activeDraftId || '',
        summary: `Applied approved ${fields.join(', ')} update(s) to YouTube video "${selectedVideo.title}".`,
        changedFields: json.data.changedFields,
        previousValues: json.data.previousValues,
        newValues: json.data.newValues,
        operationStatus: 'success',
      });

      await syncChannelAndVideos();
      setApplyModalOpen(false);
      setExplicitConfirm(false);
      pushToast({
        title: 'Metadata updated on YouTube',
        description: `Applied ${fields.join(', ')} safely without changing privacy status.`,
        tone: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to apply updates.';
      pushToast({ title: 'YouTube apply failed', description: msg, tone: 'error' });
    } finally {
      setApplying(false);
    }
  };

  return (
    <AppShell
      title="AI SEO Studio"
      subtitle="Generate grounded YouTube packaging, refine drafts, and review side-by-side diffs before applying."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving || !title.trim()}
            onClick={() => void handleSaveDraft(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]/60 disabled:opacity-50"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span>Save New Version</span>
          </button>
          {activeDraftId && (
            <button
              type="button"
              disabled={saving || !title.trim()}
              onClick={() => void handleSaveDraft(false)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]/60 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Overwrite v{activeDraftVersion}</span>
            </button>
          )}
          <button
            type="button"
            disabled={saving || !title.trim()}
            onClick={() => void handleSaveReport()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]/60 disabled:opacity-50"
          >
            <span>Save Report</span>
          </button>
          {selectedVideo && status?.connected && (
            <button
              type="button"
              onClick={() => {
                setExplicitConfirm(false);
                setApplyModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--ink)] px-4 py-2 text-xs font-medium text-[var(--bg-primary)] hover:opacity-90"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Review &amp; Apply to YouTube</span>
            </button>
          )}
        </div>
      }
    >
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN: Input Form */}
        <section className="lg:col-span-5 space-y-5">
          <form
            onSubmit={handleGenerate}
            className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-4"
          >
            <div className="grid grid-cols-2 gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-1">
              <button
                type="button"
                onClick={() => {
                  setSourceType('new_idea');
                  setSelectedVideo(null);
                  setSelectedVideoId('');
                }}
                className={`rounded py-2 text-xs font-medium transition-colors ${
                  sourceType === 'new_idea'
                    ? 'bg-[var(--accent-red)] text-white'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                New Video Idea
              </button>
              <button
                type="button"
                onClick={() => setSourceType('existing_video')}
                className={`rounded py-2 text-xs font-medium transition-colors ${
                  sourceType === 'existing_video'
                    ? 'bg-[var(--accent-red)] text-white'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                Existing Video
              </button>
            </div>

            {sourceType === 'existing_video' && (
              <div>
                <label
                  htmlFor="studio-video-select"
                  className="mb-1.5 block text-xs font-medium text-[var(--ink-muted)]"
                >
                  Select synced video
                </label>
                {videos.length > 0 ? (
                  <select
                    id="studio-video-select"
                    value={selectedVideoId}
                    onChange={(e) => handleVideoDropdownChange(e.target.value)}
                    className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2.5 text-xs text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
                  >
                    <option value="">Choose a synced upload...</option>
                    {videos.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.title}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3 text-xs text-[var(--ink-muted)]">
                    No synced videos found yet. Connect your YouTube channel or switch to New Video
                    Idea mode.
                  </p>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="studio-topic"
                className="mb-1 block text-xs font-medium text-[var(--ink-muted)]"
              >
                Video topic or working title *
              </label>
              <input
                id="studio-topic"
                type="text"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. How I color-grade studio lighting on a budget"
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="studio-summary"
                className="mb-1 block text-xs font-medium text-[var(--ink-muted)]"
              >
                Video summary / script notes *
              </label>
              <textarea
                id="studio-summary"
                required
                rows={4}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Describe what viewers actually see or learn so AI stays grounded..."
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="studio-format"
                  className="mb-1 block text-xs font-medium text-[var(--ink-muted)]"
                >
                  Format
                </label>
                <select
                  id="studio-format"
                  value={format}
                  onChange={(e) => setFormat(e.target.value as VideoFormatType)}
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
                >
                  <option value="long_form">Long-form (&gt; 60s)</option>
                  <option value="shorts">Shorts (&lt;= 60s)</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="studio-lang"
                  className="mb-1 block text-xs font-medium text-[var(--ink-muted)]"
                >
                  Language (e.g. English, Tamil, Tanglish)
                </label>
                <input
                  id="studio-lang"
                  type="text"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="studio-tone"
                  className="mb-1 block text-xs font-medium text-[var(--ink-muted)]"
                >
                  Tone
                </label>
                <input
                  id="studio-tone"
                  type="text"
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="studio-kw"
                  className="mb-1 block text-xs font-medium text-[var(--ink-muted)]"
                >
                  Target keyword (optional)
                </label>
                <input
                  id="studio-kw"
                  type="text"
                  value={targetKeyword}
                  onChange={(e) => setTargetKeyword(e.target.value)}
                  placeholder="e.g. studio lighting"
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="studio-audience"
                className="mb-1 block text-xs font-medium text-[var(--ink-muted)]"
              >
                Target audience
              </label>
              <input
                id="studio-audience"
                type="text"
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="studio-phrases"
                className="mb-1 block text-xs font-medium text-[var(--ink-muted)]"
              >
                Phrases to preserve (optional)
              </label>
              <input
                id="studio-phrases"
                type="text"
                value={importantPhrases}
                onChange={(e) => setImportantPhrases(e.target.value)}
                placeholder="Product names, series title, guest names"
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--ink-muted)]">
              <input
                type="checkbox"
                checked={includeHashtags}
                onChange={(e) => setIncludeHashtags(e.target.checked)}
                className="accent-[var(--accent-red)]"
              />
              <span>Suggest 2–4 restrained hashtags</span>
            </label>

            {formError && (
              <div
                role="alert"
                className="rounded-md border border-[var(--accent-red)]/40 bg-[var(--accent-red-subtle)] p-3 text-xs text-[var(--status-bad)]"
              >
                {formError}
              </div>
            )}

            <button
              type="submit"
              disabled={generating}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent-red)] px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-red-deep)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              <span>{generating ? 'Generating Draft...' : 'Generate Grounded SEO Draft'}</span>
            </button>
          </form>

          {generating && <DeveluvLoader context="seo" />}

          {checklist.length > 0 && (
            <ChecklistPanel score={checklistScore} items={checklist} />
          )}
        </section>

        {/* RIGHT COLUMN: Editable Metadata Packaging */}
        <section className="lg:col-span-7 space-y-5">
          {titleOptions.length > 0 && (
            <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                Generated Title Angles (click to use)
              </p>
              <div className="mt-3 space-y-2">
                {titleOptions.map((opt) => (
                  <button
                    key={`${opt.style}_${opt.text}`}
                    type="button"
                    onClick={() => setTitle(opt.text)}
                    className={`w-full rounded-md border p-3 text-left transition-colors ${
                      title === opt.text
                        ? 'border-[var(--accent-red)] bg-[var(--accent-red-subtle)]'
                        : 'border-[var(--border-hairline)] bg-[var(--surface-elevated)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-secondary)]">
                        {opt.style}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--ink-muted)] tabular-nums">
                        {opt.text.length} chars
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-[var(--ink)]">{opt.text}</p>
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">{opt.rationale}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Editable Draft Fields */}
          <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-card)] p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3.5">
              <div>
                <h2 className="font-display text-base font-medium text-[var(--ink)]">
                  Editable Packaging Draft
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  Edit any field freely, re-run the checklist, or copy into YouTube Studio.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={() => void handleAnalyzeChecklist()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]/60"
                >
                  <RefreshCw className={`h-3 w-3 ${analyzing ? 'animate-spin' : ''}`} />
                  <span>Analyze Checklist</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void copyValue(
                      'all',
                      `TITLE:\n${title}\n\nDESCRIPTION:\n${description}\n\nTAGS:\n${parsedTags.join(', ')}\n\nHASHTAGS:\n${parsedHashtags.join(' ')}`,
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--ink)] hover:border-[var(--accent-red)]/60"
                >
                  {copiedKey === 'all' ? (
                    <Check className="h-3 w-3 text-[var(--status-good)]" />
                  ) : (
                    <Clipboard className="h-3 w-3" />
                  )}
                  <span>{copiedKey === 'all' ? 'Copied all' : 'Copy all'}</span>
                </button>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="edit-title" className="text-xs font-medium text-[var(--ink-muted)]">
                  Title ({title.length}/{format === 'shorts' ? '60 ideal · 100 max' : '70 ideal · 100 max'})
                </label>
                <button
                  type="button"
                  onClick={() => void copyValue('title', title)}
                  className="text-[11px] text-[var(--ink-secondary)] hover:underline"
                >
                  {copiedKey === 'title' ? 'Copied' : 'Copy title'}
                </button>
              </div>
              <input
                id="edit-title"
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Working title appears here..."
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-sm font-medium text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="edit-desc" className="text-xs font-medium text-[var(--ink-muted)]">
                  Description ({description.length}/5000 chars)
                </label>
                <button
                  type="button"
                  onClick={() => void copyValue('desc', description)}
                  className="text-[11px] text-[var(--ink-secondary)] hover:underline"
                >
                  {copiedKey === 'desc' ? 'Copied' : 'Copy description'}
                </button>
              </div>
              <textarea
                id="edit-desc"
                rows={8}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Structured video description with strong opening two lines..."
                className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
              />
            </div>

            {(chaptersSuggestion.length > 0 || pinnedCommentIdea) && (
              <div className="grid gap-4 sm:grid-cols-2">
                {chaptersSuggestion.length > 0 && (
                  <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                        <ListChecks className="h-3.5 w-3.5" />
                        Suggested Chapters
                      </span>
                      <button
                        type="button"
                        onClick={insertChaptersIntoDescription}
                        className="text-[11px] font-medium text-[var(--accent-red)] underline underline-offset-4"
                      >
                        Insert into description
                      </button>
                    </div>
                    <ul className="space-y-1 font-mono text-[11px] text-[var(--ink-secondary)]">
                      {chaptersSuggestion.map((ch) => (
                        <li key={ch}>{ch}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {pinnedCommentIdea && (
                  <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                        <MessageSquarePlus className="h-3.5 w-3.5" />
                        Pinned Comment Idea
                      </span>
                      <button
                        type="button"
                        onClick={() => void copyValue('pinned', pinnedCommentIdea)}
                        className="text-[11px] font-medium text-[var(--accent-red)] underline underline-offset-4"
                      >
                        {copiedKey === 'pinned' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {pinnedCommentIdea}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="edit-tags" className="text-xs font-medium text-[var(--ink-muted)]">
                    Tags ({parsedTags.length})
                  </label>
                  <button
                    type="button"
                    onClick={() => void copyValue('tags', parsedTags.join(', '))}
                    className="text-[11px] text-[var(--ink-secondary)] hover:underline"
                  >
                    {copiedKey === 'tags' ? 'Copied' : 'Copy tags'}
                  </button>
                </div>
                <textarea
                  id="edit-tags"
                  rows={3}
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="comma-separated tags"
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="edit-hashtags" className="text-xs font-medium text-[var(--ink-muted)]">
                    Hashtags ({parsedHashtags.length})
                  </label>
                  <button
                    type="button"
                    onClick={() => void copyValue('hashtags', parsedHashtags.join(' '))}
                    className="text-[11px] text-[var(--ink-secondary)] hover:underline"
                  >
                    {copiedKey === 'hashtags' ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <textarea
                  id="edit-hashtags"
                  rows={3}
                  value={hashtagsText}
                  onChange={(e) => setHashtagsText(e.target.value)}
                  placeholder="#topic #tutorial"
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-pkw" className="mb-1.5 block text-xs font-medium text-[var(--ink-muted)]">
                  Primary Keyword
                </label>
                <input
                  id="edit-pkw"
                  type="text"
                  value={primaryKeyword}
                  onChange={(e) => setPrimaryKeyword(e.target.value)}
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="edit-skw" className="mb-1.5 block text-xs font-medium text-[var(--ink-muted)]">
                  Supporting Keywords
                </label>
                <input
                  id="edit-skw"
                  type="text"
                  value={supportingKeywordsText}
                  onChange={(e) => setSupportingKeywordsText(e.target.value)}
                  className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--border-strong)] focus:outline-none"
                />
              </div>
            </div>

            {/* Thumbnail Direction */}
            <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4 space-y-3">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                Thumbnail Packaging Direction
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="thumb-concept" className="mb-1 block text-[11px] text-[var(--ink-muted)]">
                    Visual concept
                  </label>
                  <input
                    id="thumb-concept"
                    type="text"
                    value={thumbConcept}
                    onChange={(e) => setThumbConcept(e.target.value)}
                    className="w-full rounded border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
                  />
                </div>
                <div>
                  <label htmlFor="thumb-overlay" className="mb-1 block text-[11px] text-[var(--ink-muted)]">
                    Text overlay (2–4 words)
                  </label>
                  <input
                    id="thumb-overlay"
                    type="text"
                    value={thumbOverlay}
                    onChange={(e) => setThumbOverlay(e.target.value)}
                    className="w-full rounded border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="thumb-comp" className="mb-1 block text-[11px] text-[var(--ink-muted)]">
                  Composition notes
                </label>
                <input
                  id="thumb-comp"
                  type="text"
                  value={thumbComposition}
                  onChange={(e) => setThumbComposition(e.target.value)}
                  className="w-full rounded border border-[var(--border-hairline)] bg-[var(--surface-input)] px-3 py-2 text-xs text-[var(--ink)]"
                />
              </div>
            </div>

            {caveats.length > 0 && (
              <div className="rounded-md border border-amber-500/35 bg-amber-500/10 p-4 text-xs">
                <p className="flex items-center gap-1.5 font-medium text-[var(--status-warn)]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Grounding Caveats</span>
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[var(--ink-secondary)]">
                  {caveats.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* SIDE-BY-SIDE DIFF & EXPLICIT CONFIRMATION MODAL */}
      {applyModalOpen && selectedVideo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Review and approve YouTube metadata update"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--status-warn)]">
                  EXPLICIT APPROVAL REQUIRED
                </p>
                <h2 className="mt-1 font-display text-xl font-medium text-[var(--ink)]">
                  Review side-by-side changes before updating YouTube
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setApplyModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] hover:bg-[var(--surface-elevated)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!status?.hasWriteScope && (
              <div className="mt-4 rounded-md border border-amber-500/35 bg-amber-500/10 p-4 text-xs">
                <p className="font-medium text-[var(--status-warn)]">Write Permission Required</p>
                <p className="mt-1 text-[var(--ink-secondary)]">
                  Your channel is currently connected with read-only permissions. Authorize write
                  access to push metadata edits to YouTube.
                </p>
                <button
                  type="button"
                  onClick={() => void connectYouTube(true)}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-red)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)]"
                >
                  <Shield className="h-3.5 w-3.5" />
                  <span>Grant Write Scope Now</span>
                </button>
              </div>
            )}

            <div className="mt-5 space-y-4">
              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4">
                <label className="flex items-center gap-2 text-sm font-medium text-[var(--ink)]">
                  <input
                    type="checkbox"
                    checked={applyTitle}
                    onChange={(e) => setApplyTitle(e.target.checked)}
                    className="accent-[var(--accent-red)]"
                  />
                  <span>Update Title</span>
                </label>
                <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                  <div className="rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3">
                    <p className="font-mono text-[10px] text-[var(--ink-muted)]">CURRENT ON YOUTUBE</p>
                    <p className="mt-1 text-[var(--ink-secondary)]">{selectedVideo.title}</p>
                  </div>
                  <div className="rounded border border-emerald-500/35 bg-[var(--surface-card)] p-3">
                    <p className="font-mono text-[10px] text-[var(--status-good)]">PROPOSED NEW TITLE</p>
                    <p className="mt-1 text-[var(--ink)]">{title}</p>
                  </div>
                </div>
              </div>

              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4">
                <label className="flex items-center gap-2 text-sm font-medium text-[var(--ink)]">
                  <input
                    type="checkbox"
                    checked={applyDesc}
                    onChange={(e) => setApplyDesc(e.target.checked)}
                    className="accent-[var(--accent-red)]"
                  />
                  <span>Update Description</span>
                </label>
                <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                  <div className="max-h-40 overflow-y-auto rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3">
                    <p className="font-mono text-[10px] text-[var(--ink-muted)]">CURRENT ON YOUTUBE</p>
                    <p className="mt-1 whitespace-pre-wrap text-[var(--ink-secondary)]">
                      {selectedVideo.description || 'Empty'}
                    </p>
                  </div>
                  <div className="max-h-40 overflow-y-auto rounded border border-emerald-500/35 bg-[var(--surface-card)] p-3">
                    <p className="font-mono text-[10px] text-[var(--status-good)]">PROPOSED NEW DESCRIPTION</p>
                    <p className="mt-1 whitespace-pre-wrap text-[var(--ink)]">{description}</p>
                  </div>
                </div>
              </div>

              <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-4">
                <label className="flex items-center gap-2 text-sm font-medium text-[var(--ink)]">
                  <input
                    type="checkbox"
                    checked={applyTags}
                    onChange={(e) => setApplyTags(e.target.checked)}
                    className="accent-[var(--accent-red)]"
                  />
                  <span>Update Tags ({parsedTags.length})</span>
                </label>
                <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                  <div className="rounded border border-[var(--border-hairline)] bg-[var(--surface-card)] p-3">
                    <p className="font-mono text-[10px] text-[var(--ink-muted)]">CURRENT TAGS</p>
                    <p className="mt-1 text-[var(--ink-secondary)]">
                      {selectedVideo.tags.length > 0 ? selectedVideo.tags.join(', ') : 'None'}
                    </p>
                  </div>
                  <div className="rounded border border-emerald-500/35 bg-[var(--surface-card)] p-3">
                    <p className="font-mono text-[10px] text-[var(--status-good)]">PROPOSED TAGS</p>
                    <p className="mt-1 text-[var(--ink)]">{parsedTags.join(', ') || 'None'}</p>
                  </div>
                </div>
              </div>
            </div>

            <label className="mt-5 flex cursor-pointer items-start gap-2.5 rounded-md border border-[var(--border-hairline)] bg-[var(--surface-elevated)] p-3.5 text-xs text-[var(--ink)]">
              <input
                type="checkbox"
                checked={explicitConfirm}
                onChange={(e) => setExplicitConfirm(e.target.checked)}
                className="mt-0.5 accent-[var(--accent-red)]"
              />
              <span>
                I have reviewed the side-by-side differences and explicitly approve applying the
                checked fields to YouTube. Privacy status and publishing schedule will not be
                modified.
              </span>
            </label>

            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setApplyModalOpen(false)}
                className="rounded-md border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-4 py-2 text-xs font-medium text-[var(--ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  applying ||
                  !explicitConfirm ||
                  !status?.hasWriteScope ||
                  (!applyTitle && !applyDesc && !applyTags)
                }
                onClick={() => void handleApplyToYouTube()}
                className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-red)] px-5 py-2.5 text-xs font-medium text-white hover:bg-[var(--accent-red-deep)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>{applying ? 'Applying to YouTube...' : 'Confirm & Apply Changes'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
