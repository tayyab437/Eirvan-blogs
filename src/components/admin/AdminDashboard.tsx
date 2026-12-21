import React, { useState, useMemo, useEffect, useRef, useDeferredValue } from 'react';
import {
  FileText,
  DollarSign,
  Plus,
  Trash2,
  Edit3,
  Eye,
  CheckCircle2,
  AlertTriangle,
  Globe,
  BarChart3,
  Search,
  ExternalLink,
  Save,
  RotateCcw,
  Sparkles,
  Download,
  Menu,
  X,
  LogOut,
  ChevronRight,
  Rss,
  Copy,
  Wand2,
  Loader2,
  ListChecks,
  Link2,
  BookOpen,
  History,
  ShieldCheck,
  FileJson,
  Upload,
  Image as ImageIcon,
  Film,
  FolderOpen,
  RefreshCw,
  Check,
  Layers,
  Tag,
  Users,
  UserCheck,
  MapPin,
  GraduationCap,
  Building,
  Wrench,
  Power,
  Undo2,
  Redo2,
  UserPlus,
  Mail,
  Lock,
  Package,
  ShoppingBag,
  Megaphone,
  Monitor,
  MessageSquare
} from 'lucide-react';
import { PWAInstallButton } from '../PWAInstallButton';
import {
  extractAndEnsureHeadings,
  JSON_MAKER_PROMPT,
  parseAndMapArticleJson,
  SAMPLE_IMPORT_ARTICLE_JSON
} from '../../utils/articleJsonImport';
import jsonImportGuideMarkdown from '../../../JSON_ARTICLE_IMPORT_GUIDE.md?raw';
import { AIService, GeneratedOutlineResponse } from '../../services/ai-service';
import { AUTHORS, DEFAULT_AUTHORS, slugifyAuthorSlug } from '../../data/authors';
import { AuthorProfile } from '../../types/author';
import {
  AdminUser,
  SUPER_ADMIN_EMAILS,
  canAccessAnalytics,
  canAccessMonetization,
  canAccessTechnicalSeo,
  canDeleteArticle,
  canDeleteCategoriesAndAuthors,
  canDeleteMedia,
  canManageAdmins,
  canManageMedia,
  canModerateCommunity,
  canPublishArticles,
  canUploadMedia,
  isSuperAdminEmail,
  isValidAdminEmailFormat,
  normalizeAdminEmail
} from '../../services/auth-service';
import {
  applyAuthorizedApproval,
  computeArticleRevisionHash,
  invalidateApprovalOnSubstantiveChange,
  validateEditorialApproval
} from '../../utils/editorialApproval';
import {
  analyzeArticleImageSyncState,
  toAbsoluteArticleImageUrl,
  validateAndNormalizeArticleImageUrl
} from '../../utils/articleImages';
import {
  CATEGORY_HUBS,
  DEFAULT_CATEGORY_HUBS,
  getCategoryHubByName,
  normalizeCategoryName,
  slugifyCategorySlug
} from '../../data/categories';
import {
  Article,
  ArticleInteractiveTool,
  ArticleStatus,
  ArticleSchemaType,
  CategoryHubConfig,
  RobotsDirective,
  SearchIntent,
  PublicAdSlot,
  AdMetricsLoadStatus,
  AdSlotConfig,
  VisitorAnalytics,
  MediaAsset,
  AdminAccessRole,
  AdminEmailRecord,
  EditorialReviewerRecord
} from '../../types/blog';
import { TOOL_POSITION_LABELS } from '../../utils/interactiveTools';
import { ArticleRichTextEditor, type EditorViewMode } from './ArticleRichTextEditor';
import { InteractiveToolBuilder } from './InteractiveToolBuilder';
import { DigitalProductsManager } from './DigitalProductsManager';
import { AffiliateManager } from './AffiliateManager';
import { ArticleAffiliateBuilder } from './ArticleAffiliateBuilder';
import { SponsorshipManager } from './SponsorshipManager';
import { ArticleSponsorshipBuilder } from './ArticleSponsorshipBuilder';
import { AdvertisingManager } from './AdvertisingManager';
import { ArticleAdvertisingControls } from './ArticleAdvertisingControls';
import { CommunityManager } from './CommunityManager';
import { InteractiveToolFrame } from '../InteractiveToolFrame';
import { StorageService, toPublicAdSlot } from '../../services/storage';
import { FirebaseAdminService } from '../../services/firebase-admin';
import { FirebaseSyncService } from '../../services/firebase-sync';
import { isPublicIndexableArticle } from '../../utils/seo';
import { auditArticleSEO } from '../../utils/seoAudit';
import { sanitizeArticleHtml } from '../../utils/sanitize';
import { generateSitemapXml } from '../../utils/sitemap';
import { generateRSSFeed } from '../../utils/rss';
import { getAnalyticsConfigSummary } from '../../utils/analytics';

interface AdminDashboardProps {
  articles: Article[];
  adSlots: AdSlotConfig[];
  adMetricsStatus?: AdMetricsLoadStatus;
  analytics: VisitorAnalytics;
  mediaAssets?: MediaAsset[];
  onMediaChange?: (nextMedia: MediaAsset[]) => void;
  categories?: CategoryHubConfig[];
  categoriesSeededInFirestore?: boolean;
  onCategoriesChange?: (nextCategories: CategoryHubConfig[]) => void;
  authors?: AuthorProfile[];
  authorsSeededInFirestore?: boolean;
  onAuthorsChange?: (nextAuthors: AuthorProfile[]) => void;
  onRefreshData: () => void;
  hasLiveAdminSync?: boolean;
  onArticleCommitted?: (article: Article) => void;
  onArticleDeleted?: (articleId: string) => void;
  onActiveTabChange?: (tab: string) => void;
  onPreviewSERP: (article: Article) => void;
  onExitAdmin: () => void;
  adminEmail?: string;
  adminUser?: AdminUser | null;
  onLogout?: () => void;
}

const ALL_STATUSES: ArticleStatus[] = [
  'draft',
  'in_review',
  'approved',
  'scheduled',
  'published',
  'archived'
];

const STATUS_BADGE_MAP: Record<ArticleStatus, string> = {
  published: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  approved: 'bg-blue-100 text-blue-800 border-blue-200',
  in_review: 'bg-amber-100 text-amber-800 border-amber-200',
  scheduled: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  draft: 'bg-stone-100 text-stone-700 border-stone-200',
  archived: 'bg-stone-200 text-stone-600 border-stone-300'
};

function slugifyTitle(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function formatMediaBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function escapeMediaHtmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  articles,
  adSlots,
  adMetricsStatus = 'ready',
  analytics,
  mediaAssets = [],
  onMediaChange,
  categories = CATEGORY_HUBS,
  categoriesSeededInFirestore = false,
  onCategoriesChange,
  authors = AUTHORS,
  authorsSeededInFirestore = false,
  onAuthorsChange,
  onRefreshData,
  hasLiveAdminSync = false,
  onArticleCommitted,
  onArticleDeleted,
  onActiveTabChange,
  onPreviewSERP,
  onExitAdmin,
  adminEmail,
  adminUser,
  onLogout
}) => {
  const activeCategories = categories.length > 0 ? categories : DEFAULT_CATEGORY_HUBS;
  const activeAuthors = authors.length > 0 ? authors : DEFAULT_AUTHORS;

  const [activeTab, setActiveTab] = useState<
    'articles' | 'editor' | 'tools' | 'categories' | 'authors' | 'media' | 'digital-products' | 'affiliates' | 'sponsorships' | 'display-ads' | 'ads' | 'community' | 'analytics' | 'technical' | 'admins'
  >('articles');
  const [searchFilter, setSearchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<ArticleStatus | 'all'>('all');
  const [articleSort, setArticleSort] = useState<'latest' | 'views'>('latest');
  const ADMIN_ARTICLES_PAGE_SIZE = 20;
  const [articlesPage, setArticlesPage] = useState(1);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmResetTelemetry, setConfirmResetTelemetry] = useState(false);
  const [confirmResetSeeds, setConfirmResetSeeds] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSavingArticle, setIsSavingArticle] = useState(false);

  useEffect(() => {
    onActiveTabChange?.(activeTab);
  }, [activeTab, onActiveTabChange]);

  useEffect(() => {
    setArticlesPage(1);
  }, [statusFilter, searchFilter, articleSort]);

  // Feature 1: Find & Replace + Undo/Redo History for HTML Article Body
  const contentTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [contentUndoStack, setContentUndoStack] = useState<string[]>([]);
  const [contentRedoStack, setContentRedoStack] = useState<string[]>([]);
  const lastTypingSnapshotAtRef = useRef<number>(0);

  // Feature 2 & 3: Interactive Tools Builder focus + Dedicated Tools Directory State
  const [focusedToolId, setFocusedToolId] = useState<string | null>(null);
  const [toolSearchFilter, setToolSearchFilter] = useState('');
  const [toolArticleStatusFilter, setToolArticleStatusFilter] = useState<ArticleStatus | 'all'>('all');
  const [toolEnabledFilter, setToolEnabledFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [toolPage, setToolPage] = useState(1);
  const [previewingToolEntry, setPreviewingToolEntry] = useState<{
    articleTitle: string;
    articleSlug: string;
    tool: ArticleInteractiveTool;
  } | null>(null);
  const [previewingToolNonce, setPreviewingToolNonce] = useState(0);
  const [confirmRemoveToolKey, setConfirmRemoveToolKey] = useState<string | null>(null);
  const [toolActionBusyKey, setToolActionBusyKey] = useState<string | null>(null);
  const [toolActionError, setToolActionError] = useState<string | null>(null);

  const [privateNotesStatus, setPrivateNotesStatus] = useState<
    'idle' | 'loading' | 'loaded' | 'missing' | 'error'
  >('idle');
  const privateNotesDirtyRef = useRef(false);
  const privateNotesRequestIdRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);

  const hasAdminManagement = canManageAdmins(adminUser);
  const hasMonetizationAccess = adminUser ? canAccessMonetization(adminUser) : false;
  const hasCommunityModeration = adminUser ? canModerateCommunity(adminUser) : false;
  const hasAnalyticsAccess = adminUser ? canAccessAnalytics(adminUser) : false;
  const hasTechnicalSeoAccess = adminUser ? canAccessTechnicalSeo(adminUser) : false;
  const hasPublishPermission = adminUser ? canPublishArticles(adminUser) : false;
  const canDeleteCatAuth = adminUser ? canDeleteCategoriesAndAuthors(adminUser) : false;
  const hasMediaManagePermission = adminUser ? canManageMedia(adminUser) : false;
  const hasMediaUploadPermission = adminUser ? canUploadMedia(adminUser) : false;
  const hasMediaDeletePermission = adminUser ? canDeleteMedia(adminUser) : false;

  // Admin Access Management State (Super Admin only)
  const [adminEmails, setAdminEmails] = useState<AdminEmailRecord[]>([]);
  const [editorialReviewers, setEditorialReviewers] = useState<EditorialReviewerRecord[]>([]);
  const [adminAccessStatus, setAdminAccessStatus] = useState<
    'idle' | 'loading' | 'ready' | 'permission-denied' | 'unavailable'
  >('idle');
  const [adminAccessError, setAdminAccessError] = useState<string | null>(null);
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<AdminAccessRole>('admin');
  const [newAdminCanPublish, setNewAdminCanPublish] = useState(true);
  const [newAdminCanManageMedia, setNewAdminCanManageMedia] = useState(true);
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminNote, setNewAdminNote] = useState('');
  const [isSavingAdminEmail, setIsSavingAdminEmail] = useState(false);
  const [confirmRemoveAdminEmail, setConfirmRemoveAdminEmail] = useState<string | null>(null);
  const [removingAdminEmail, setRemovingAdminEmail] = useState<string | null>(null);
  const [statusToggleAdminEmail, setStatusToggleAdminEmail] = useState<string | null>(null);

  // Categories & Topic Clusters Management State
  const [isCategoryFormOpen, setIsCategoryFormOpen] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [categoryForm, setCategoryForm] = useState<{
    id?: string;
    name: string;
    slug: string;
    shortLabel: string;
    kicker: string;
    headline: string;
    description: string;
    metaTitle: string;
    metaDescription: string;
    pillarTopic: string;
    order: number;
    clusters: string[];
    faqs: { question: string; answer: string }[];
  }>({
    name: '',
    slug: '',
    shortLabel: '',
    kicker: '',
    headline: '',
    description: '',
    metaTitle: '',
    metaDescription: '',
    pillarTopic: '',
    order: 0,
    clusters: ['General Coverage'],
    faqs: []
  });
  const [categoryFormClusterInput, setCategoryFormClusterInput] = useState('');
  const [newClusterInputs, setNewClusterInputs] = useState<Record<string, string>>({});
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [isSavingCategory, setIsSavingCategory] = useState(false);
  const [confirmDeleteCategoryId, setConfirmDeleteCategoryId] = useState<string | null>(null);
  const [confirmResetCategories, setConfirmResetCategories] = useState(false);

  // Authors & Masthead Management State
  const [isAuthorFormOpen, setIsAuthorFormOpen] = useState(false);
  const [editingAuthorId, setEditingAuthorId] = useState<string | null>(null);
  const [authorForm, setAuthorForm] = useState<{
    id?: string;
    name: string;
    slug: string;
    role: string;
    department: string;
    institution: string;
    avatar: string;
    shortBio: string;
    bio: string;
    location: string;
    education: string;
    expertise: string[];
    verified: boolean;
    featuredArticleSlug: string;
    order: number;
    socialLinks: {
      twitter: string;
      linkedin: string;
      github: string;
      scholar: string;
      website: string;
    };
  }>({
    name: '',
    slug: '',
    role: '',
    department: '',
    institution: 'EIRVAN Publication',
    avatar: '/images/brand/eirvan-icon-192.webp',
    shortBio: '',
    bio: '',
    location: 'New York · London',
    education: 'EIRVAN Editorial Masthead',
    expertise: ['Primary-Source Reporting'],
    verified: true,
    featuredArticleSlug: '',
    order: 0,
    socialLinks: {
      twitter: '',
      linkedin: '',
      github: '',
      scholar: '',
      website: ''
    }
  });
  const [authorExpertiseInput, setAuthorExpertiseInput] = useState('');
  const [authorError, setAuthorError] = useState<string | null>(null);
  const [isSavingAuthor, setIsSavingAuthor] = useState(false);
  const [confirmDeleteAuthorId, setConfirmDeleteAuthorId] = useState<string | null>(null);
  const [confirmResetAuthors, setConfirmResetAuthors] = useState(false);
  const [isUploadingAuthorAvatar, setIsUploadingAuthorAvatar] = useState(false);
  const [isAuthorMediaPickerOpen, setIsAuthorMediaPickerOpen] = useState(false);

  // Media Library & Hero Image Upload State
  const [mediaFilter, setMediaFilter] = useState<'all' | 'image' | 'video'>('all');
  const [mediaSearch, setMediaSearch] = useState('');
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [mediaUploadStatus, setMediaUploadStatus] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isDraggingMedia, setIsDraggingMedia] = useState(false);
  const [confirmDeleteMediaId, setConfirmDeleteMediaId] = useState<string | null>(null);
  const [copiedMediaId, setCopiedMediaId] = useState<string | null>(null);
  const [editingMediaAltId, setEditingMediaAltId] = useState<string | null>(null);
  const [editingMediaAltValue, setEditingMediaAltValue] = useState('');
  const [isSyncingDiskMedia, setIsSyncingDiskMedia] = useState(false);
  const [isUploadingHeroImage, setIsUploadingHeroImage] = useState(false);
  const [heroUploadError, setHeroUploadError] = useState<string | null>(null);
  const [isMediaPickerOpen, setIsMediaPickerOpen] = useState(false);
  const [heroImagePreviewBroken, setHeroImagePreviewBroken] = useState(false);
  const [socialImagePreviewBroken, setSocialImagePreviewBroken] = useState(false);
  const [brokenMediaIds, setBrokenMediaIds] = useState<Record<string, boolean>>({});
  const [isAddMediaUrlOpen, setIsAddMediaUrlOpen] = useState(false);
  const [externalMediaUrl, setExternalMediaUrl] = useState('');
  const [externalMediaName, setExternalMediaName] = useState('');
  const [externalMediaAlt, setExternalMediaAlt] = useState('');
  const [externalMediaType, setExternalMediaType] = useState<'image' | 'video'>('image');
  const [isSavingExternalMedia, setIsSavingExternalMedia] = useState(false);
  const diskSyncedOnceRef = useRef(false);
  const [editorViewMode, setEditorViewMode] = useState<EditorViewMode>('visual');
  const [editorSyncToken, setEditorSyncToken] = useState(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Editor State
  const [editingArticle, setEditingArticle] = useState<Article | null>(null);
  const [editorForm, setEditorForm] = useState<Partial<Article>>({
    title: '',
    slug: '',
    metaTitle: '',
    metaDescription: '',
    canonicalUrl: '',
    category: 'Technology',
    topicCluster: 'Neuromorphic Silicon',
    tags: ['Technology', 'Analysis'],
    author: {
      name: (activeAuthors[0] || DEFAULT_AUTHORS[0]).name,
      role: (activeAuthors[0] || DEFAULT_AUTHORS[0]).role,
      avatar: (activeAuthors[0] || DEFAULT_AUTHORS[0]).avatar,
      slug: (activeAuthors[0] || DEFAULT_AUTHORS[0]).slug,
      verified: (activeAuthors[0] || DEFAULT_AUTHORS[0]).verified
    },
    reviewer: undefined,
    readTimeMinutes: 5,
    featuredImage: '/images/editorial/about-library-1200.webp',
    socialImage: '/images/editorial/about-library-1200.jpg',
    imageAlt: 'Detailed editorial illustration',
    summary: '',
    contentHtml: '<p>Write primary-sourced analysis with verifiable citations here...</p>',
    headings: [{ id: 'overview', text: 'Overview', level: 2 }],
    faqs: [
      { question: 'What is the core finding?', answer: 'Provide a direct factual synthesis grounded in primary sources.' }
    ],
    sources: [],
    relatedArticleIds: [],
    previousSlugs: [],
    focusTopic: '',
    secondaryTopics: [],
    searchIntent: 'informational',
    articleType: 'Article',
    robotsDirective: 'index, follow',
    aiAssisted: false,
    humanReviewed: false,
    reviewedAt: undefined,
    reviewedRevisionHash: undefined,
    approval: undefined,
    editorialNotes: '',
    changelog: [],
    isFeatured: false,
    isTrending: false,
    status: 'draft',
    targetKeywords: [],
    views: 0
  });

  // AI Content Outline Generator State
  const [aiTopic, setAiTopic] = useState('');
  const [aiCategory, setAiCategory] = useState('Technology');
  const [aiKeywords, setAiKeywords] = useState('');
  const [isGeneratingOutline, setIsGeneratingOutline] = useState(false);
  const [generatedOutline, setGeneratedOutline] = useState<GeneratedOutlineResponse | null>(null);

  // Import from JSON State
  const [isJsonImportOpen, setIsJsonImportOpen] = useState(false);
  const [jsonImportText, setJsonImportText] = useState('');
  const [jsonImportErrors, setJsonImportErrors] = useState<string[]>([]);
  const [jsonImportWarnings, setJsonImportWarnings] = useState<string[]>([]);
  const [jsonImportSummary, setJsonImportSummary] = useState<string | null>(null);
  const [isGuideCopied, setIsGuideCopied] = useState(false);
  const [isPromptCopied, setIsPromptCopied] = useState(false);

  const [notification, setNotification] = useState<string | null>(null);

  const showNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3500);
  };

  useEffect(() => {
    setHeroImagePreviewBroken(false);
  }, [editorForm.featuredImage]);

  useEffect(() => {
    if (!adminUser?.uid) {
      setEditorialReviewers([]);
      return;
    }
    if (activeTab !== 'editor' && activeTab !== 'admins' && activeTab !== 'tools') {
      return;
    }
    let isActive = true;
    let unsub: (() => void) | null = null;
    FirebaseSyncService.subscribeEditorialReviewers(records => {
      if (isActive) setEditorialReviewers(records);
    })
      .then(fn => {
        if (!isActive) fn();
        else unsub = fn;
      })
      .catch(() => {});

    return () => {
      isActive = false;
      if (unsub) unsub();
    };
  }, [adminUser?.uid, activeTab]);

  useEffect(() => {
    if (!hasAdminManagement && activeTab === 'admins') {
      setActiveTab('articles');
    } else if (!hasMediaManagePermission && activeTab === 'media') {
      setActiveTab('articles');
    } else if (
      !hasMonetizationAccess &&
      ['digital-products', 'affiliates', 'sponsorships', 'display-ads', 'ads'].includes(activeTab)
    ) {
      setActiveTab('articles');
    } else if (!hasCommunityModeration && activeTab === 'community') {
      setActiveTab('articles');
    } else if (!hasAnalyticsAccess && activeTab === 'analytics') {
      setActiveTab('articles');
    } else if (!hasTechnicalSeoAccess && activeTab === 'technical') {
      setActiveTab('articles');
    }
  }, [
    activeTab,
    hasAdminManagement,
    hasMediaManagePermission,
    hasMonetizationAccess,
    hasCommunityModeration,
    hasAnalyticsAccess,
    hasTechnicalSeoAccess
  ]);

  useEffect(() => {
    if (!hasAdminManagement || !adminUser?.uid) {
      setAdminEmails([]);
      setAdminAccessStatus('idle');
      return;
    }
    if (activeTab !== 'admins') {
      return;
    }

    let isActive = true;
    let unsub: (() => void) | null = null;
    setAdminAccessStatus('loading');
    setAdminAccessError(null);

    FirebaseSyncService.subscribeAdminEmails(
      (records) => {
        if (!isActive) return;
        setAdminEmails(records);
      },
      (status, errorMessage) => {
        if (!isActive) return;
        setAdminAccessStatus(status);
        if (status !== 'ready' && errorMessage) {
          setAdminAccessError(errorMessage);
        }
      }
    )
      .then((unsubscribeFn) => {
        if (!isActive) {
          unsubscribeFn();
          return;
        }
        unsub = unsubscribeFn;
      })
      .catch((err) => {
        if (!isActive) return;
        setAdminAccessStatus('unavailable');
        setAdminAccessError(err instanceof Error ? err.message : 'Unable to load admin access roster.');
      });

    return () => {
      isActive = false;
      if (unsub) unsub();
    };
  }, [hasAdminManagement, adminUser?.uid, activeTab]);

  const handleGrantAdminAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminAccessError(null);
    const normalized = normalizeAdminEmail(newAdminEmail);
    if (!isValidAdminEmailFormat(normalized)) {
      setAdminAccessError('Please enter a valid email address (e.g. editor@gmail.com).');
      return;
    }
    if (isSuperAdminEmail(normalized)) {
      setAdminAccessError('This email is already the permanent Super Administrator.');
      return;
    }

    setIsSavingAdminEmail(true);
    try {
      await FirebaseAdminService.addOrUpdateAdminEmail({
        email: normalized,
        role: newAdminRole,
        canPublish: newAdminRole === 'editor' ? newAdminCanPublish : true,
        canManageMedia: newAdminRole === 'editor' ? newAdminCanManageMedia : true,
        name: newAdminName,
        note: newAdminNote
      });
      setNewAdminEmail('');
      setNewAdminName('');
      setNewAdminNote('');
      setNewAdminRole('admin');
      setNewAdminCanPublish(true);
      setNewAdminCanManageMedia(true);
      showNotification(`Granted Studio access to ${normalized}.`);
    } catch (err) {
      setAdminAccessError(err instanceof Error ? err.message : 'Failed to save administrator email.');
    } finally {
      if (isMountedRef.current) setIsSavingAdminEmail(false);
    }
  };

  const handleUpdateAdminEmailRole = async (
    record: AdminEmailRecord,
    nextRole: AdminAccessRole,
    nextCanPublish?: boolean,
    nextCanManageMedia?: boolean
  ) => {
    const resolvedCanPublish =
      nextRole === 'editor'
        ? typeof nextCanPublish === 'boolean'
          ? nextCanPublish
          : Boolean(record.canPublish)
        : true;
    const resolvedCanManageMedia =
      nextRole === 'editor'
        ? typeof nextCanManageMedia === 'boolean'
          ? nextCanManageMedia
          : Boolean(record.canManageMedia || record.canUploadMedia)
        : true;
    const currentCanManageMedia = Boolean(record.canManageMedia || record.canUploadMedia);
    if (
      record.role === nextRole &&
      Boolean(record.canPublish) === resolvedCanPublish &&
      currentCanManageMedia === resolvedCanManageMedia
    ) {
      return;
    }
    setAdminAccessError(null);
    try {
      await FirebaseAdminService.addOrUpdateAdminEmail({
        email: record.email,
        role: nextRole,
        canPublish: resolvedCanPublish,
        canManageMedia: resolvedCanManageMedia,
        name: record.name,
        note: record.note
      });
      const roleLabel =
        nextRole === 'editor'
          ? 'Editorial Reviewer'
          : nextRole === 'admin_editor'
            ? 'Admin Editor'
            : 'Administrator';
      showNotification(`Updated ${record.email} permissions (${roleLabel}).`);
    } catch (err) {
      setAdminAccessError(err instanceof Error ? err.message : 'Unable to update role.');
    }
  };

  const handleToggleAdminStatus = async (record: AdminEmailRecord) => {
    setAdminAccessError(null);
    setStatusToggleAdminEmail(record.email);
    const nextStatus = record.status === 'revoked' ? 'active' : 'revoked';
    try {
      await FirebaseAdminService.setAdminAccessStatus({
        email: record.email,
        status: nextStatus
      });
      showNotification(
        nextStatus === 'revoked'
          ? `Revoked Studio access for ${record.email}.`
          : `Restored Studio access for ${record.email}.`
      );
    } catch (err) {
      setAdminAccessError(err instanceof Error ? err.message : 'Failed to update staff status.');
    } finally {
      if (isMountedRef.current) setStatusToggleAdminEmail(null);
    }
  };

  const handleRemoveAdminAccess = async (email: string) => {
    setAdminAccessError(null);
    setRemovingAdminEmail(email);
    try {
      await FirebaseAdminService.removeAdminEmail(email);
      setConfirmRemoveAdminEmail(null);
      showNotification(`Removed Studio access for ${email}.`);
    } catch (err) {
      setAdminAccessError(err instanceof Error ? err.message : 'Failed to remove administrator.');
    } finally {
      if (isMountedRef.current) setRemovingAdminEmail(null);
    }
  };

  const appendOrReplaceMediaInState = (added: MediaAsset[]) => {
    if (added.length === 0) return;
    const map = new Map<string, MediaAsset>();
    added.forEach(item => map.set(item.id, item));
    mediaAssets.forEach(item => {
      if (!map.has(item.id)) map.set(item.id, item);
    });
    const next = Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    StorageService.saveMedia(next);
    onMediaChange?.(next);
  };

  const handleSyncDiskMedia = async (silent = false) => {
    if (!adminUser?.uid || !hasMediaManagePermission) return;
    if (!FirebaseAdminService.canSyncDiskMedia()) {
      if (!silent) {
        showNotification(
          'Static production host detected: use Upload Images/Videos (Firebase Storage) or Add by URL.'
        );
      }
      return;
    }
    setIsSyncingDiskMedia(true);
    if (!silent) setMediaError(null);
    try {
      const diskFiles = await FirebaseAdminService.listDiskMediaFiles();
      const existingUrls = new Set(mediaAssets.map(m => m.url));
      const missing = diskFiles.filter(f => !existingUrls.has(f.url));
      const registered: MediaAsset[] = [];
      for (const item of missing) {
        const saved = await FirebaseAdminService.registerExistingDiskMedia(item);
        if (saved) registered.push(saved);
      }
      if (registered.length > 0) {
        appendOrReplaceMediaInState(registered);
        if (!silent) {
          showNotification(`Synced ${registered.length} media file(s) from server storage.`);
        }
      } else if (!silent) {
        showNotification('Media library is up to date with server storage.');
      }
    } catch (e) {
      if (!silent) {
        setMediaError(e instanceof Error ? e.message : 'Unable to sync media files from server.');
      }
    } finally {
      if (isMountedRef.current) setIsSyncingDiskMedia(false);
    }
  };

  useEffect(() => {
    if (
      activeTab === 'media' &&
      hasMediaManagePermission &&
      adminUser?.uid &&
      !diskSyncedOnceRef.current &&
      FirebaseAdminService.canSyncDiskMedia()
    ) {
      diskSyncedOnceRef.current = true;
      void handleSyncDiskMedia(true);
    }
  }, [activeTab, adminUser?.uid, hasMediaManagePermission]);

  const handleAddExternalMediaUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setMediaError(null);
    setIsSavingExternalMedia(true);
    try {
      const asset = await FirebaseAdminService.registerExternalMediaUrl({
        url: externalMediaUrl,
        name: externalMediaName,
        alt: externalMediaAlt,
        mediaType: externalMediaType
      });
      appendOrReplaceMediaInState([asset]);
      setExternalMediaUrl('');
      setExternalMediaName('');
      setExternalMediaAlt('');
      setIsAddMediaUrlOpen(false);
      showNotification(`Registered "${asset.name}" in Media Library.`);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Failed to register media URL.');
    } finally {
      if (isMountedRef.current) setIsSavingExternalMedia(false);
    }
  };

  const handleUploadMediaFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    setMediaError(null);
    setIsUploadingMedia(true);
    const uploadedAssets: MediaAsset[] = [];
    const errors: string[] = [];

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setMediaUploadStatus(`Uploading ${i + 1} of ${files.length}: ${file.name}...`);
        try {
          const asset = await FirebaseAdminService.uploadMediaFile(file, {
            onProgressLabel: label => setMediaUploadStatus(label)
          });
          uploadedAssets.push(asset);
        } catch (err) {
          errors.push(err instanceof Error ? err.message : `Failed to upload ${file.name}`);
        }
      }

      if (uploadedAssets.length > 0) {
        appendOrReplaceMediaInState(uploadedAssets);
        showNotification(`Uploaded ${uploadedAssets.length} media file(s) to library.`);
      }
      if (errors.length > 0) {
        setMediaError(errors.join(' | '));
      }
    } finally {
      if (isMountedRef.current) {
        setIsUploadingMedia(false);
        setMediaUploadStatus(null);
      }
    }
  };

  const handleHeroImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setHeroUploadError('Please select an image file (JPG, PNG, WebP, AVIF, or GIF) for the article hero image.');
      return;
    }

    setHeroUploadError(null);
    setIsUploadingHeroImage(true);
    try {
      const asset = await FirebaseAdminService.uploadMediaFile(file, {
        alt: editorForm.imageAlt || editorForm.title || undefined
      });
      appendOrReplaceMediaInState([asset]);
      setEditorForm(prev => {
        const isPlaceholderAlt =
          !prev.imageAlt ||
          prev.imageAlt === 'Detailed editorial illustration' ||
          prev.imageAlt === 'Technical editorial figure';
        return {
          ...prev,
          featuredImage: asset.url,
          imageAlt: isPlaceholderAlt ? (asset.alt || prev.title || file.name.replace(/\.[^.]+$/, '')) : prev.imageAlt
        };
      });
      setHeroImagePreviewBroken(false);
      showNotification(`Uploaded "${asset.name}" and set as article hero image.`);
    } catch (err) {
      setHeroUploadError(err instanceof Error ? err.message : 'Failed to upload article image.');
    } finally {
      if (isMountedRef.current) setIsUploadingHeroImage(false);
    }
  };

  const handleCopyMediaUrl = async (asset: MediaAsset) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(asset.url);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = asset.url;
        textarea.style.position = 'fixed';
        textarea.style.top = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedMediaId(asset.id);
      setTimeout(() => {
        if (isMountedRef.current) setCopiedMediaId(null);
      }, 2000);
      showNotification(`Copied URL: ${asset.url}`);
    } catch {
      setMediaError(`Unable to copy automatically. URL: ${asset.url}`);
    }
  };

  const handleUseMediaInStory = (asset: MediaAsset) => {
    if (!editingArticle && !editorForm.title && !editorForm.id) {
      handleStartNewArticle();
    }
    if (asset.mediaType === 'image') {
      setEditorForm(prev => {
        const isPlaceholderAlt =
          !prev.imageAlt ||
          prev.imageAlt === 'Detailed editorial illustration' ||
          prev.imageAlt === 'Technical editorial figure';
        return {
          ...prev,
          featuredImage: asset.url,
          imageAlt: asset.alt || (isPlaceholderAlt ? asset.name.replace(/\.[^.]+$/, '') : prev.imageAlt)
        };
      });
      setHeroImagePreviewBroken(false);
      setActiveTab('editor');
      showNotification(`Set "${asset.name}" as article hero image.`);
    } else {
      const safeUrl = escapeMediaHtmlAttr(asset.url);
      const caption = escapeMediaHtmlAttr(asset.alt || asset.name);
      const videoBlock = `\n<figure class="my-6">\n  <video src="${safeUrl}" controls preload="metadata" playsinline class="w-full rounded-xl"></video>\n  <figcaption>${caption}</figcaption>\n</figure>`;
      applyBodyHtmlChange(`${editorForm.contentHtml || ''}${videoBlock}`);
      setActiveTab('editor');
      showNotification(`Inserted video "${asset.name}" into HTML Article Body.`);
    }
  };

  const handleSaveMediaAlt = async (asset: MediaAsset) => {
    const trimmed = editingMediaAltValue.trim();
    try {
      await FirebaseAdminService.updateMediaMetadata(asset.id, { alt: trimmed });
      const next = mediaAssets.map(m => (m.id === asset.id ? { ...m, alt: trimmed } : m));
      StorageService.saveMedia(next);
      onMediaChange?.(next);
      setEditingMediaAltId(null);
      showNotification('Updated media alt/caption text.');
    } catch (e) {
      setMediaError(e instanceof Error ? e.message : 'Failed to update media caption.');
    }
  };

  const handleDeleteMedia = async (asset: MediaAsset) => {
    setMediaError(null);
    if (!hasMediaDeletePermission) {
      setMediaError('Only Full Administrators or Super Admin can delete editorial media assets.');
      setConfirmDeleteMediaId(null);
      return;
    }
    try {
      await FirebaseAdminService.deleteMediaAsset(asset);
      const next = mediaAssets.filter(m => m.id !== asset.id);
      StorageService.saveMedia(next);
      onMediaChange?.(next);
      setConfirmDeleteMediaId(null);
      showNotification(`Deleted "${asset.name}" from Media Library.`);
    } catch (e) {
      setMediaError(e instanceof Error ? e.message : 'Failed to delete media file.');
    }
  };

  const handleCopyJsonGuide = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(jsonImportGuideMarkdown);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      setIsGuideCopied(true);
      setTimeout(() => setIsGuideCopied(false), 2500);
      showNotification('Copied entire JSON_ARTICLE_IMPORT_GUIDE.md to clipboard.');
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = jsonImportGuideMarkdown;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '-9999px';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        const copied = document.execCommand('copy');
        document.body.removeChild(textarea);
        if (!copied) {
          throw new Error('execCommand copy returned false');
        }
        setIsGuideCopied(true);
        setTimeout(() => setIsGuideCopied(false), 2500);
        showNotification('Copied entire JSON_ARTICLE_IMPORT_GUIDE.md to clipboard.');
      } catch {
        setValidationError(
          'Clipboard copy was blocked by the browser. Use "Download .md" inside Import JSON to save JSON_ARTICLE_IMPORT_GUIDE.md.'
        );
      }
    }
  };

  const handleCopyJsonPrompt = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(JSON_MAKER_PROMPT);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      setIsPromptCopied(true);
      setTimeout(() => setIsPromptCopied(false), 2500);
      showNotification('Copied self-contained AI JSON Maker Prompt to clipboard.');
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = JSON_MAKER_PROMPT;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '-9999px';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        const copied = document.execCommand('copy');
        document.body.removeChild(textarea);
        if (!copied) {
          throw new Error('execCommand copy returned false');
        }
        setIsPromptCopied(true);
        setTimeout(() => setIsPromptCopied(false), 2500);
        showNotification('Copied self-contained AI JSON Maker Prompt to clipboard.');
      } catch {
        setValidationError(
          'Clipboard copy was blocked by the browser. Use "Download .md" inside Import JSON to save JSON_ARTICLE_IMPORT_GUIDE.md.'
        );
      }
    }
  };

  const handleDownloadJsonGuide = () => {
    const blob = new Blob([jsonImportGuideMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'JSON_ARTICLE_IMPORT_GUIDE.md';
    a.click();
    URL.revokeObjectURL(url);
    showNotification('Downloaded JSON_ARTICLE_IMPORT_GUIDE.md.');
  };

  const handleApplyJsonImport = () => {
    setValidationError(null);
    const result = parseAndMapArticleJson(jsonImportText, {
      existingArticle: editingArticle,
      currentDraftId: editorForm.id
    });

    if (!result.success || !result.mappedForm) {
      setJsonImportErrors(result.errors);
      setJsonImportWarnings(result.warnings);
      setJsonImportSummary(null);
      return;
    }

    const mapped = result.mappedForm;
    const hasImportedNotes =
      typeof mapped.editorialNotes === 'string' && mapped.editorialNotes.trim().length > 0;
    if (hasImportedNotes) {
      privateNotesDirtyRef.current = true;
    }
    setEditorForm(prev => ({
      ...prev,
      ...mapped,
      id: editingArticle?.id || mapped.id || prev.id,
      views: editingArticle ? editingArticle.views : (mapped.views ?? 0),
      editorialNotes: hasImportedNotes ? mapped.editorialNotes : prev.editorialNotes
    }));
    resetContentHistory();
    setEditorViewMode('visual');
    setEditorSyncToken(prev => prev + 1);

    setJsonImportErrors([]);
    setJsonImportWarnings(result.warnings);
    const s = result.summary;
    setJsonImportSummary(
      s
        ? `Mapped "${s.title}" (${s.category} / ${s.topicCluster}, ${s.authorName}, ${s.wordCount} words, ${s.headingsCount} headings, ${s.sourcesCount} sources, ${s.faqsCount} FAQs) as "${s.status}".`
        : 'JSON mapped into Story Composer fields.'
    );
    showNotification('JSON imported into Story Composer. Review fields and sign off before publishing.');
  };

  const handleJsonFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      setJsonImportText(content);
      setJsonImportErrors([]);
      setJsonImportWarnings([]);
      setJsonImportSummary(null);
    } catch {
      setJsonImportErrors(['Unable to read the selected .json file.']);
    } finally {
      e.target.value = '';
    }
  };

  const handleGenerateOutline = async () => {
    if (!aiTopic.trim()) {
      setValidationError('Enter a topic or target subject before generating an outline.');
      return;
    }
    setValidationError(null);
    setIsGeneratingOutline(true);
    try {
      const keywords = aiKeywords.split(',').map(s => s.trim()).filter(Boolean);
      const result = await AIService.generateOutline(aiTopic, aiCategory, keywords);
      setGeneratedOutline(result);
      showNotification('AI editorial outline ready for human review.');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Failed to generate outline';
      setValidationError(`Outline generation notice: ${msg}`);
    } finally {
      setIsGeneratingOutline(false);
    }
  };

  const handleApplyOutline = () => {
    if (!generatedOutline) return;
    const normalizedCat = normalizeCategoryName(generatedOutline.category);
    const hub = getCategoryHubByName(normalizedCat);
    const slug = generatedOutline.slug || slugifyTitle(generatedOutline.title);
    setEditorForm(prev => ({
      ...prev,
      title: generatedOutline.title,
      slug,
      canonicalUrl: `https://eirvan.com/articles/${slug}`,
      metaTitle: generatedOutline.metaTitle,
      metaDescription: generatedOutline.metaDescription,
      category: normalizedCat,
      topicCluster: hub.clusters[0],
      targetKeywords: generatedOutline.targetKeywords,
      focusTopic: generatedOutline.targetKeywords[0] || aiTopic,
      readTimeMinutes: generatedOutline.readTimeMinutes,
      summary: generatedOutline.summary,
      headings: generatedOutline.headings,
      faqs: generatedOutline.faqs,
      contentHtml: generatedOutline.contentHtml,
      aiAssisted: true,
      humanReviewed: false,
      status: 'draft'
    }));
    resetContentHistory();
    setEditorViewMode('visual');
    setEditorSyncToken(prev => prev + 1);
    showNotification('Outline applied as draft. Complete human review before publishing.');
  };

  const resetContentHistory = () => {
    setContentUndoStack([]);
    setContentRedoStack([]);
    lastTypingSnapshotAtRef.current = 0;
  };

  const applyBodyHtmlChange = (
    nextHtml: string,
    selectionRange?: { start: number; end: number },
    options?: { coalesceTyping?: boolean }
  ) => {
    const prevHtml = editorForm.contentHtml || '';
    if (nextHtml === prevHtml) return;

    const nowMs = Date.now();
    const shouldPushSnapshot =
      !options?.coalesceTyping || nowMs - lastTypingSnapshotAtRef.current > 650;
    if (shouldPushSnapshot) {
      setContentUndoStack(stack => [...stack.slice(-59), prevHtml]);
    }
    lastTypingSnapshotAtRef.current = options?.coalesceTyping ? nowMs : 0;
    setContentRedoStack([]);

    setEditorForm(prev => ({ ...prev, contentHtml: nextHtml }));
    if (selectionRange) {
      requestAnimationFrame(() => {
        const el = contentTextareaRef.current;
        if (!el) return;
        try {
          el.setSelectionRange(selectionRange.start, selectionRange.end);
        } catch {
          // Ignore if unmounted
        }
      });
    }
  };

  const handleUndoBody = () => {
    if (contentUndoStack.length === 0) return;
    const previousHtml = contentUndoStack[contentUndoStack.length - 1];
    const currentHtml = editorForm.contentHtml || '';
    setContentUndoStack(stack => stack.slice(0, -1));
    setContentRedoStack(stack => [...stack.slice(-59), currentHtml]);
    lastTypingSnapshotAtRef.current = 0;
    setEditorForm(prev => ({ ...prev, contentHtml: previousHtml }));
  };

  const handleRedoBody = () => {
    if (contentRedoStack.length === 0) return;
    const nextHtml = contentRedoStack[contentRedoStack.length - 1];
    const currentHtml = editorForm.contentHtml || '';
    setContentRedoStack(stack => stack.slice(0, -1));
    setContentUndoStack(stack => [...stack.slice(-59), currentHtml]);
    lastTypingSnapshotAtRef.current = 0;
    setEditorForm(prev => ({ ...prev, contentHtml: nextHtml }));
  };

  const handleStartNewArticle = () => {
    const defaultHub = activeCategories[0] || DEFAULT_CATEGORY_HUBS[0];
    const defaultAuthor = activeAuthors[0] || DEFAULT_AUTHORS[0];
    setEditingArticle(null);
    setFocusedToolId(null);
    setShowFindReplace(false);
    resetContentHistory();
    setValidationError(null);
    setJsonImportErrors([]);
    setJsonImportWarnings([]);
    setJsonImportSummary(null);
    const id = `art-${Date.now()}`;
    const slug = `dispatch-${Date.now().toString().slice(-4)}`;
    privateNotesDirtyRef.current = false;
    privateNotesRequestIdRef.current = id;
    setPrivateNotesStatus('missing');
    setEditorForm({
      id,
      slug,
      title: '',
      metaTitle: '',
      metaDescription: '',
      canonicalUrl: `https://eirvan.com/articles/${slug}`,
      category: defaultHub.name,
      topicCluster: defaultHub.clusters[0] || 'General Coverage',
      tags: ['Analysis'],
      author: {
        name: defaultAuthor.name,
        role: defaultAuthor.role,
        avatar: defaultAuthor.avatar,
        slug: defaultAuthor.slug,
        bio: defaultAuthor.shortBio,
        verified: defaultAuthor.verified
      },
      reviewer: undefined,
      publishedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      readTimeMinutes: 5,
      featuredImage: '/images/editorial/about-library-1200.webp',
      socialImage: '/images/editorial/about-library-1200.jpg',
      imageAlt: 'Technical editorial figure',
      summary: '',
      contentHtml:
        '<h2 id="context">Background &amp; Technical Context</h2><p>Establish factual scope and link to primary documentation.</p><h2 id="analysis">Key Findings &amp; Trade-offs</h2><p>Present verifiable evidence, methodology, and limitations.</p>',
      headings: [
        { id: 'context', text: 'Background & Technical Context', level: 2 },
        { id: 'analysis', text: 'Key Findings & Trade-offs', level: 2 }
      ],
      faqs: [
        { question: 'What is the primary finding?', answer: 'Summarize key conclusions grounded in cited primary sources.' }
      ],
      sources: [],
      relatedArticleIds: [],
      previousSlugs: [],
      focusTopic: '',
      secondaryTopics: [],
      searchIntent: 'informational',
      articleType: 'Article',
      robotsDirective: 'index, follow',
      aiAssisted: false,
      humanReviewed: false,
      reviewedAt: undefined,
      reviewedRevisionHash: undefined,
      approval: undefined,
      editorialNotes: '',
      changelog: [],
      tools: [],
      affiliateSections: [],
      sponsorship: undefined,
      advertising: undefined,
      isFeatured: false,
      isTrending: false,
      status: 'draft',
      targetKeywords: [],
      views: 0
    });
    setEditorViewMode('visual');
    setEditorSyncToken(prev => prev + 1);
    setActiveTab('editor');
  };

  const handleEditArticle = (art: Article, focusToolId?: string) => {
    setEditingArticle(art);
    setFocusedToolId(focusToolId || null);
    setShowFindReplace(false);
    resetContentHistory();
    setValidationError(null);
    setHeroImagePreviewBroken(false);
    setSocialImagePreviewBroken(false);
    setJsonImportErrors([]);
    setJsonImportWarnings([]);
    setJsonImportSummary(null);
    privateNotesDirtyRef.current = false;
    privateNotesRequestIdRef.current = art.id;
    setPrivateNotesStatus(adminUser?.uid ? 'loading' : 'error');
    setEditorForm({
      ...art,
      category: normalizeCategoryName(art.category),
      sources: art.sources || [],
      previousSlugs: art.previousSlugs || [],
      relatedArticleIds: art.relatedArticleIds || [],
      secondaryTopics: art.secondaryTopics || [],
      changelog: art.changelog || [],
      tools: art.tools || [],
      affiliateSections: art.affiliateSections || [],
      sponsorship: art.sponsorship,
      advertising: art.advertising,
      reviewer: art.reviewer,
      reviewedAt: art.reviewedAt,
      reviewedRevisionHash: art.reviewedRevisionHash,
      approval: art.approval,
      editorialNotes: ''
    });
    setEditorViewMode('visual');
    setEditorSyncToken(prev => prev + 1);
    setActiveTab('editor');

    if (adminUser?.uid) {
      void FirebaseAdminService.fetchArticlePrivateNotes(art.id).then(res => {
        if (!isMountedRef.current || privateNotesRequestIdRef.current !== art.id) {
          return;
        }
        setPrivateNotesStatus(res.status);
        if (res.status === 'loaded' && !privateNotesDirtyRef.current) {
          setEditorForm(prev =>
            prev.id === art.id ? { ...prev, editorialNotes: res.editorialNotes } : prev
          );
        }
      });
    }
  };

  const featuredImageValidation = useMemo(
    () => validateAndNormalizeArticleImageUrl(editorForm.featuredImage, { allowEmpty: false }),
    [editorForm.featuredImage]
  );
  const socialImageValidation = useMemo(
    () => validateAndNormalizeArticleImageUrl(editorForm.socialImage, { allowEmpty: true }),
    [editorForm.socialImage]
  );
  const imageSyncAnalysis = useMemo(
    () =>
      analyzeArticleImageSyncState({
        featuredImage: editorForm.featuredImage,
        socialImage: editorForm.socialImage,
        previousFeaturedImage: editingArticle?.featuredImage,
        previousSocialImage: editingArticle?.socialImage
      }),
    [
      editorForm.featuredImage,
      editorForm.socialImage,
      editingArticle?.featuredImage,
      editingArticle?.socialImage
    ]
  );

  const handleCopyFeaturedToSocial = () => {
    if (!featuredImageValidation.valid || !featuredImageValidation.absoluteUrl) {
      setValidationError(
        featuredImageValidation.error ||
          'Provide a valid Featured Image URL before copying it to Social Image.'
      );
      return;
    }
    setSocialImagePreviewBroken(false);
    setEditorForm(prev => ({
      ...prev,
      socialImage: featuredImageValidation.absoluteUrl
    }));
    showNotification(`Copied canonical featured URL to Social Image: ${featuredImageValidation.absoluteUrl}`);
  };

  const currentRevisionHash = useMemo(() => computeArticleRevisionHash(editorForm), [editorForm]);
  const activeAuthorizedReviewerEmails = useMemo(() => {
    const emailSet = new Set<string>();
    adminEmails
      .filter(a => a.status !== 'revoked' && a.canPublish !== false)
      .forEach(a => emailSet.add(a.email));
    editorialReviewers
      .filter(r => r.status !== 'revoked' && r.canPublish !== false)
      .forEach(r => emailSet.add(r.email));
    return Array.from(emailSet);
  }, [adminEmails, editorialReviewers]);
  const approvalCheck = useMemo(
    () =>
      validateEditorialApproval(editorForm, {
        authorizedEmails: activeAuthorizedReviewerEmails
      }),
    [editorForm, activeAuthorizedReviewerEmails]
  );

  // Automatically invalidate any prior approval sign-off if substantive fields change in the composer
  useEffect(() => {
    if (
      editorForm.humanReviewed &&
      (!editorForm.approval?.reviewedRevisionHash ||
        editorForm.approval.reviewedRevisionHash !== currentRevisionHash)
    ) {
      setEditorForm(prev => {
        const nextStatus: ArticleStatus =
          prev.status && ['approved', 'scheduled', 'published'].includes(prev.status)
            ? 'in_review'
            : prev.status || 'draft';
        return {
          ...prev,
          status: nextStatus,
          humanReviewed: false,
          reviewedAt: undefined,
          reviewedRevisionHash: undefined,
          approval: undefined,
          reviewer: undefined
        };
      });
      showNotification(
        'Substantive edit detected — previous editorial approval invalidated until re-reviewed.'
      );
    }
  }, [
    currentRevisionHash,
    editorForm.humanReviewed,
    editorForm.approval?.reviewedRevisionHash
  ]);

  const handleApproveCurrentRevision = () => {
    setValidationError(null);
    if (!adminUser?.uid || !adminUser?.email) {
      setValidationError(
        'Approval Blocked: Only an authenticated, verified Administrator session with a valid UID can sign off articles.'
      );
      return;
    }
    if (!hasPublishPermission) {
      setValidationError(
        'Approval Blocked: Editors without publishing permission cannot sign off revisions for publication.'
      );
      return;
    }
    if (!featuredImageValidation.valid) {
      setValidationError(`Approval Blocked: Invalid Featured Image URL. ${featuredImageValidation.error}`);
      return;
    }
    if (!socialImageValidation.valid) {
      setValidationError(`Approval Blocked: Invalid Social Image URL. ${socialImageValidation.error}`);
      return;
    }
    const normalizedForApproval: Partial<Article> = {
      ...editorForm,
      featuredImage: featuredImageValidation.normalized,
      socialImage: socialImageValidation.normalized || undefined
    };
    try {
      const signed = applyAuthorizedApproval(normalizedForApproval, {
        uid: adminUser.uid,
        email: adminUser.email,
        emailVerified: adminUser.emailVerified,
        displayName: adminUser.displayName || adminUser.email.split('@')[0],
        role: adminUser.role || 'Authorized Administrator',
        verifiedInAdmins: Boolean(adminUser.verifiedInAdmins)
      });
      setEditorForm(signed);
      showNotification(
        `Revision ${signed.reviewedRevisionHash?.slice(0, 12)} approved by ${signed.approval?.reviewerName}.`
      );
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Unable to record editorial approval.');
    }
  };

  const handleRevokeApproval = () => {
    setEditorForm(prev => ({
      ...prev,
      humanReviewed: false,
      reviewedAt: undefined,
      reviewedRevisionHash: undefined,
      approval: undefined,
      reviewer: undefined,
      status:
        prev.status && ['approved', 'scheduled', 'published'].includes(prev.status)
          ? 'in_review'
          : prev.status
    }));
    showNotification('Editorial approval cleared. Status set to In Review.');
  };

  const handleDeleteArticle = async (id: string) => {
    const target = articles.find(a => a.id === id);
    if (!canDeleteArticle(adminUser, target?.status)) {
      setConfirmDeleteId(null);
      showNotification('Permission Denied: Only Full Administrators or Super Admin can delete published articles.');
      return;
    }
    try {
      await FirebaseAdminService.deleteArticle(id, target?.status);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (
        msg.includes('Editorial Gate Blocked:') ||
        msg.includes('permission-denied') ||
        msg.includes('Missing or insufficient permissions')
      ) {
        setConfirmDeleteId(null);
        showNotification(msg);
        return;
      }
      console.warn('Firestore delete notice', e);
    }
    if (hasLiveAdminSync && onArticleDeleted) {
      onArticleDeleted(id);
    } else {
      StorageService.deleteArticle(id);
      onRefreshData();
    }
    setConfirmDeleteId(null);
    showNotification(
      target?.status === 'published'
        ? 'Published article removed from Firestore. Live /sitemap.xml & /rss.xml update immediately; run "npm run build:seo:affected" and upload updated dist/ files via SFTP to remove or refresh prebuilt static HTML on IONOS.'
        : 'Article deleted from Firestore.'
    );
  };

  const handleSaveArticle = async () => {
    if (isSavingArticle) return;
    setValidationError(null);
    if (!editorForm.title || !editorForm.title.trim()) {
      setValidationError('Provide an article H1 title before saving.');
      return;
    }

    const slug = (editorForm.slug || slugifyTitle(editorForm.title)).replace(/^\/+|\/+$/g, '');
    const canonical =
      editorForm.canonicalUrl && editorForm.canonicalUrl.startsWith('https://eirvan.com/articles/')
        ? editorForm.canonicalUrl
        : `https://eirvan.com/articles/${slug}`;

    const sanitizedBody = sanitizeArticleHtml(editorForm.contentHtml || '');
    const wordCount = sanitizedBody.replace(/<[^>]*>/g, ' ').trim().split(/\s+/).filter(Boolean).length;
    const computedReadTime = Math.max(3, Math.ceil(wordCount / 210));
    const normalizedCat = normalizeCategoryName(editorForm.category);
    const nextStatus: ArticleStatus = editorForm.status || 'draft';

    if (
      !hasPublishPermission &&
      ['approved', 'scheduled', 'published'].includes(nextStatus)
    ) {
      setValidationError(
        'Editors without publishing permission cannot approve, schedule, or publish stories. Save as draft or in_review.'
      );
      return;
    }

    const featuredInput = editorForm.featuredImage?.trim()
      ? editorForm.featuredImage
      : '/images/editorial/about-library-1200.webp';
    const featuredCheck = validateAndNormalizeArticleImageUrl(featuredInput, { allowEmpty: false });
    if (!featuredCheck.valid) {
      setValidationError(`Invalid Featured Image URL: ${featuredCheck.error}`);
      return;
    }
    const socialCheck = validateAndNormalizeArticleImageUrl(editorForm.socialImage, { allowEmpty: true });
    if (!socialCheck.valid) {
      setValidationError(`Invalid Social Image URL: ${socialCheck.error}`);
      return;
    }

    const candidateArticle: Article = {
      id: editingArticle?.id || editorForm.id || `art-${Date.now()}`,
      slug,
      title: editorForm.title.trim(),
      metaTitle: (editorForm.metaTitle || editorForm.title).trim(),
      metaDescription: (editorForm.metaDescription || editorForm.summary || '').trim(),
      canonicalUrl: canonical,
      category: normalizedCat,
      topicCluster: editorForm.topicCluster || getCategoryHubByName(normalizedCat).clusters[0],
      tags: editorForm.tags && editorForm.tags.length > 0 ? editorForm.tags : [normalizedCat],
      author: editorForm.author || {
        name: (activeAuthors[0] || DEFAULT_AUTHORS[0]).name,
        role: (activeAuthors[0] || DEFAULT_AUTHORS[0]).role,
        avatar: (activeAuthors[0] || DEFAULT_AUTHORS[0]).avatar,
        slug: (activeAuthors[0] || DEFAULT_AUTHORS[0]).slug,
        verified: (activeAuthors[0] || DEFAULT_AUTHORS[0]).verified
      },
      reviewer: editorForm.reviewer,
      publishedAt: editorForm.publishedAt || editingArticle?.publishedAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      scheduledAt: editorForm.scheduledAt || undefined,
      readTimeMinutes: Number(editorForm.readTimeMinutes) || computedReadTime,
      featuredImage: featuredCheck.normalized,
      socialImage: socialCheck.normalized || undefined,
      imageAlt: editorForm.imageAlt || editorForm.title.trim(),
      summary: (editorForm.summary || '').trim(),
      contentHtml: sanitizedBody,
      headings: editorForm.headings || [],
      faqs: (editorForm.faqs || []).filter(f => f.question.trim() && f.answer.trim()),
      sources: (editorForm.sources || []).filter(s => s.title.trim() && s.url.trim()),
      relatedArticleIds: editorForm.relatedArticleIds || [],
      previousSlugs: editorForm.previousSlugs || [],
      focusTopic: editorForm.focusTopic || undefined,
      secondaryTopics: editorForm.secondaryTopics || [],
      searchIntent: editorForm.searchIntent || 'informational',
      articleType: editorForm.articleType || 'Article',
      robotsDirective: editorForm.robotsDirective || 'index, follow',
      aiAssisted: Boolean(editorForm.aiAssisted),
      humanReviewed: Boolean(editorForm.humanReviewed),
      reviewedAt: editorForm.reviewedAt,
      reviewedRevisionHash: editorForm.reviewedRevisionHash,
      approval: editorForm.approval,
      editorialNotes: editorForm.editorialNotes || undefined,
      changelog: editorForm.changelog || [],
      ...(editorForm.tools && editorForm.tools.length > 0 ? { tools: editorForm.tools } : {}),
      ...(hasMonetizationAccess
        ? editorForm.affiliateSections && editorForm.affiliateSections.length > 0
          ? { affiliateSections: editorForm.affiliateSections }
          : {}
        : editingArticle?.affiliateSections && editingArticle.affiliateSections.length > 0
          ? { affiliateSections: editingArticle.affiliateSections }
          : {}),
      ...(hasMonetizationAccess
        ? editorForm.sponsorship
          ? { sponsorship: editorForm.sponsorship }
          : {}
        : editingArticle?.sponsorship
          ? { sponsorship: editingArticle.sponsorship }
          : {}),
      ...(hasMonetizationAccess
        ? editorForm.advertising
          ? { advertising: editorForm.advertising }
          : {}
        : editingArticle?.advertising
          ? { advertising: editingArticle.advertising }
          : {}),
      isFeatured: Boolean(editorForm.isFeatured),
      isTrending: Boolean(editorForm.isTrending),
      status: nextStatus,
      targetKeywords: editorForm.targetKeywords || [],
      views: editingArticle
        ? (articles.find(a => a.id === editingArticle.id)?.views ?? editorForm.views ?? 0)
        : (editorForm.views || 0),
      reactions: editorForm.reactions || { helpful: 0, fire: 0, insightful: 0 },
      isBookmarked: editorForm.isBookmarked || false
    };

    const validatedArticle = editingArticle
      ? invalidateApprovalOnSubstantiveChange(editingArticle, candidateArticle)
      : candidateArticle;

    if (['approved', 'scheduled', 'published'].includes(nextStatus)) {
      const check = validateEditorialApproval(validatedArticle, {
        authorizedEmails: activeAuthorizedReviewerEmails
      });
      if (!check.valid || validatedArticle.status !== nextStatus) {
        setValidationError(
          `Release Gate Blocked (${nextStatus}): ${check.reason} Sign off the exact current revision as an authorized reviewer before moving to "${nextStatus}".`
        );
        return;
      }
    }

    const canSyncEmptyPrivateNotes =
      !editingArticle || privateNotesStatus === 'loaded' || privateNotesDirtyRef.current;

    setIsSavingArticle(true);
    try {
      await FirebaseAdminService.saveArticle(validatedArticle, editingArticle, {
        syncPrivateNotes: canSyncEmptyPrivateNotes
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('Editorial Gate Blocked')) {
        setValidationError(msg);
      } else {
        setValidationError(
          `Save failed: ${msg}. Changes were not confirmed as saved in Firestore. Verify your connection and permissions, then retry.`
        );
      }
      setIsSavingArticle(false);
      return;
    }

    try {
      const { editorialNotes: _privateNotesOmitted, ...publicSafeArticle } = validatedArticle;
      if (hasLiveAdminSync && onArticleCommitted) {
        onArticleCommitted(publicSafeArticle);
      } else {
        StorageService.saveArticle(publicSafeArticle);
        onRefreshData();
      }
      showNotification(
        validatedArticle.status === 'published'
          ? 'Published in Firestore. Dynamic /sitemap.xml & /rss.xml update immediately and unbuilt routes use PHP SSR; run "npm run build:seo:affected" (or "npm run build") and upload updated dist/ via SFTP so IONOS serves updated prebuilt static HTML.'
          : `Saved (${validatedArticle.status}) in Firestore. Run "npm run build:seo:affected" (or "npm run build") before uploading updated static dist/ to IONOS.`
      );
      setActiveTab('articles');
    } finally {
      setIsSavingArticle(false);
    }
  };

  // Feature 3: Flattened interactive tools directory across all articles that contain >= 1 tool
  const allInteractiveToolEntries = useMemo(() => {
    const entries: Array<{
      key: string;
      article: Article;
      tool: ArticleInteractiveTool;
    }> = [];
    articles.forEach(art => {
      const list = art.tools || [];
      if (list.length === 0) return;
      list.forEach(tool => {
        entries.push({
          key: `${art.id}::${tool.id}`,
          article: art,
          tool
        });
      });
    });
    return entries.sort(
      (a, b) =>
        new Date(b.tool.updatedAt || b.article.updatedAt || b.article.publishedAt).getTime() -
        new Date(a.tool.updatedAt || a.article.updatedAt || a.article.publishedAt).getTime()
    );
  }, [articles]);

  const filteredToolEntries = useMemo(() => {
    const q = toolSearchFilter.trim().toLowerCase();
    return allInteractiveToolEntries.filter(({ article, tool }) => {
      if (toolArticleStatusFilter !== 'all' && article.status !== toolArticleStatusFilter) {
        return false;
      }
      if (toolEnabledFilter === 'enabled' && !tool.isEnabled) return false;
      if (toolEnabledFilter === 'disabled' && tool.isEnabled) return false;
      if (!q) return true;
      return (
        tool.title.toLowerCase().includes(q) ||
        tool.description.toLowerCase().includes(q) ||
        article.title.toLowerCase().includes(q) ||
        article.slug.toLowerCase().includes(q)
      );
    });
  }, [
    allInteractiveToolEntries,
    toolSearchFilter,
    toolArticleStatusFilter,
    toolEnabledFilter
  ]);

  const TOOLS_PAGE_SIZE = 10;
  const totalToolPages = Math.max(1, Math.ceil(filteredToolEntries.length / TOOLS_PAGE_SIZE));
  const safeToolPage = Math.min(toolPage, totalToolPages);
  const paginatedToolEntries = useMemo(() => {
    const start = (safeToolPage - 1) * TOOLS_PAGE_SIZE;
    return filteredToolEntries.slice(start, start + TOOLS_PAGE_SIZE);
  }, [filteredToolEntries, safeToolPage]);

  const deferredEditorContentHtml = useDeferredValue(editorForm.contentHtml || '');
  const deferredEditorForm = useDeferredValue(editorForm);

  const composerAvailableHeadings = useMemo(() => {
    if (activeTab !== 'editor') return editorForm.headings || [];
    const parsedFromHtml = extractAndEnsureHeadings(deferredEditorContentHtml).headings;
    const saved = editorForm.headings || [];
    const seen = new Set<string>();
    const combined = [...parsedFromHtml, ...saved].filter(h => {
      if (!h.id || seen.has(h.id)) return false;
      seen.add(h.id);
      return true;
    });
    return combined;
  }, [activeTab, deferredEditorContentHtml, editorForm.headings]);

  const persistUpdatedToolsForArticle = async (
    article: Article,
    nextTools: ArticleInteractiveTool[],
    busyKey: string,
    successMessage: string
  ) => {
    setToolActionError(null);
    setToolActionBusyKey(busyKey);
    try {
      const nowIso = new Date().toISOString();
      let updated: Article = {
        ...article,
        ...(nextTools.length > 0 ? { tools: nextTools } : { tools: undefined }),
        updatedAt: nowIso
      };

      if (['approved', 'scheduled', 'published'].includes(article.status)) {
        if (!adminUser?.uid || !adminUser?.email || !canPublishArticles(adminUser)) {
          throw new Error(
            'Verified publish-capable reviewer sign-in is required to update tools on published articles.'
          );
        }
        updated = applyAuthorizedApproval(
          updated,
          {
            uid: adminUser.uid,
            email: adminUser.email,
            emailVerified: adminUser.emailVerified,
            displayName: adminUser.displayName || adminUser.email.split('@')[0],
            role: adminUser.role || 'Authorized Administrator',
            verifiedInAdmins: Boolean(adminUser.verifiedInAdmins)
          },
          nowIso
        );
      }

      await FirebaseAdminService.saveArticle(updated, article);
      const { editorialNotes: _omitted, ...publicSafe } = updated;
      if (hasLiveAdminSync && onArticleCommitted) {
        onArticleCommitted(publicSafe);
      } else {
        StorageService.saveArticle(publicSafe);
        onRefreshData();
      }
      showNotification(successMessage);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update interactive tool.';
      setToolActionError(msg);
    } finally {
      setToolActionBusyKey(null);
    }
  };

  const handleToggleToolInDirectory = async (article: Article, toolId: string) => {
    const nowIso = new Date().toISOString();
    const target = (article.tools || []).find(t => t.id === toolId);
    if (!target) return;
    const nextEnabled = !target.isEnabled;
    const nextTools = (article.tools || []).map(t =>
      t.id === toolId ? { ...t, isEnabled: nextEnabled, updatedAt: nowIso } : t
    );
    await persistUpdatedToolsForArticle(
      article,
      nextTools,
      `${article.id}::${toolId}`,
      `Tool "${target.title}" ${nextEnabled ? 'enabled' : 'disabled'} cleanly.`
    );
  };

  const handleRemoveToolInDirectory = async (article: Article, toolId: string) => {
    const target = (article.tools || []).find(t => t.id === toolId);
    if (!target) return;
    const nextTools = (article.tools || []).filter(t => t.id !== toolId);
    setConfirmRemoveToolKey(null);
    await persistUpdatedToolsForArticle(
      article,
      nextTools,
      `${article.id}::${toolId}`,
      `Removed tool "${target.title}" from "${article.title}".`
    );
  };

  // FAQs handlers
  const handleAddFAQ = () => {
    setEditorForm(prev => ({
      ...prev,
      faqs: [...(prev.faqs || []), { question: '', answer: '' }]
    }));
  };
  const handleUpdateFAQ = (index: number, field: 'question' | 'answer', value: string) => {
    setEditorForm(prev => {
      const list = [...(prev.faqs || [])];
      list[index] = { ...list[index], [field]: value };
      return { ...prev, faqs: list };
    });
  };
  const handleRemoveFAQ = (index: number) => {
    setEditorForm(prev => ({
      ...prev,
      faqs: (prev.faqs || []).filter((_, i) => i !== index)
    }));
  };

  // Sources handlers
  const handleAddSource = () => {
    setEditorForm(prev => ({
      ...prev,
      sources: [...(prev.sources || []), { title: '', publisher: '', url: '', year: '2026' }]
    }));
  };
  const handleUpdateSource = (
    index: number,
    field: 'title' | 'publisher' | 'url' | 'year',
    value: string
  ) => {
    setEditorForm(prev => {
      const list = [...(prev.sources || [])];
      list[index] = { ...list[index], [field]: value };
      return { ...prev, sources: list };
    });
  };
  const handleRemoveSource = (index: number) => {
    setEditorForm(prev => ({
      ...prev,
      sources: (prev.sources || []).filter((_, i) => i !== index)
    }));
  };

  // Changelog handlers
  const handleAddChangelog = () => {
    const today = new Date().toISOString().split('T')[0];
    setEditorForm(prev => ({
      ...prev,
      changelog: [{ date: today, note: '' }, ...(prev.changelog || [])]
    }));
  };

  // Ad Slot Toggle (writes allowlisted PublicAdSlot creative fields with { merge: true } to preserve any legacy metrics)
  const handleToggleAdSlot = async (slotId: string) => {
    const targetSlot = adSlots.find(s => s.id === slotId);
    if (!targetSlot) return;

    const updated: PublicAdSlot[] = adSlots.map(s => {
      const publicSlot = toPublicAdSlot(s);
      if (publicSlot.id === slotId) {
        return { ...publicSlot, isEnabled: !publicSlot.isEnabled };
      }
      return publicSlot;
    });
    const nextSlot = updated.find(s => s.id === slotId)!;

    try {
      await FirebaseAdminService.savePublicAdSlot(nextSlot);
      StorageService.saveAdSlots(updated);
      onRefreshData();
      showNotification('Ad slot configuration updated & synced to Cloud.');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showNotification(
        msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')
          ? 'Permission denied while updating ad slot in Firestore.'
          : 'Failed to update ad slot in Firestore.'
      );
    }
  };

  const handleToggleAllAds = async (turnOff: boolean) => {
    const updated: PublicAdSlot[] = adSlots.map(s => ({
      ...toPublicAdSlot(s),
      isEnabled: !turnOff
    }));

    try {
      await FirebaseAdminService.saveAllPublicAdSlots(updated);
      StorageService.saveAdSlots(updated);
      onRefreshData();
      showNotification(turnOff ? 'All ad slots disabled site-wide.' : 'All ad slots activated site-wide.');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      showNotification(
        msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')
          ? 'Permission denied while updating ad slots in Firestore.'
          : 'Failed to update ad slots in Firestore.'
      );
    }
  };

  // Categories & Topic Clusters Management Handlers
  const handleStartNewCategory = () => {
    setCategoryError(null);
    setEditingCategoryId(null);
    setCategoryFormClusterInput('');
    setCategoryForm({
      name: '',
      slug: '',
      shortLabel: '',
      kicker: '',
      headline: '',
      description: '',
      metaTitle: '',
      metaDescription: '',
      pillarTopic: '',
      order: activeCategories.length,
      clusters: ['General Coverage'],
      faqs: []
    });
    setIsCategoryFormOpen(true);
  };

  const handleEditCategory = (hub: CategoryHubConfig) => {
    setCategoryError(null);
    setEditingCategoryId(hub.id);
    setCategoryFormClusterInput('');
    setCategoryForm({
      id: hub.id,
      name: hub.name,
      slug: hub.slug,
      shortLabel: hub.shortLabel,
      kicker: hub.kicker,
      headline: hub.headline,
      description: hub.description,
      metaTitle: hub.metaTitle,
      metaDescription: hub.metaDescription,
      pillarTopic: hub.pillarTopic,
      order: hub.order ?? 0,
      clusters: [...hub.clusters],
      faqs: hub.faqs.map(f => ({ ...f }))
    });
    setIsCategoryFormOpen(true);
  };

  const handleAddFormCluster = () => {
    const clean = categoryFormClusterInput.trim().slice(0, 100);
    if (!clean) return;
    if (categoryForm.clusters.some(c => c.toLowerCase() === clean.toLowerCase())) {
      setCategoryError(`Topic cluster "${clean}" already exists in this category.`);
      return;
    }
    if (categoryForm.clusters.length >= 30) {
      setCategoryError('Maximum of 30 topic clusters per category reached.');
      return;
    }
    setCategoryError(null);
    setCategoryForm(prev => ({
      ...prev,
      clusters: [...prev.clusters, clean]
    }));
    setCategoryFormClusterInput('');
  };

  const handleRemoveFormCluster = (clusterName: string) => {
    if (categoryForm.clusters.length <= 1) {
      setCategoryError('Every category hub must retain at least 1 topic cluster.');
      return;
    }
    setCategoryError(null);
    setCategoryForm(prev => ({
      ...prev,
      clusters: prev.clusters.filter(c => c !== clusterName)
    }));
  };

  const handleSaveCategoryForm = async () => {
    setCategoryError(null);
    const trimmedName = categoryForm.name.trim();
    if (!trimmedName) {
      setCategoryError('Category Name is required.');
      return;
    }
    const cleanSlug = slugifyCategorySlug(categoryForm.slug || trimmedName);
    if (!cleanSlug) {
      setCategoryError('Provide a valid lowercase URL slug (letters, numbers, hyphens).');
      return;
    }
    const targetId = editingCategoryId || `cat-${cleanSlug}`;
    const duplicateSlug = activeCategories.find(
      c => c.id !== targetId && c.slug.toLowerCase() === cleanSlug.toLowerCase()
    );
    if (duplicateSlug) {
      setCategoryError(
        `Slug "/category/${cleanSlug}" is already assigned to "${duplicateSlug.name}".`
      );
      return;
    }
    const duplicateName = activeCategories.find(
      c => c.id !== targetId && c.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicateName) {
      setCategoryError(`Category "${trimmedName}" already exists.`);
      return;
    }
    if (categoryForm.clusters.length === 0) {
      setCategoryError('Add at least 1 topic cluster to this category.');
      return;
    }

    const candidateHub: CategoryHubConfig = {
      id: targetId,
      slug: cleanSlug,
      name: trimmedName.slice(0, 100),
      shortLabel: (categoryForm.shortLabel.trim() || trimmedName).slice(0, 60),
      kicker: (categoryForm.kicker.trim() || `${trimmedName} Desk`).slice(0, 200),
      headline: (categoryForm.headline.trim() || `${trimmedName} Briefings & Research`).slice(0, 300),
      description: (
        categoryForm.description.trim() ||
        `Primary-sourced reporting and analysis from the EIRVAN ${trimmedName} desk.`
      ).slice(0, 1000),
      metaTitle: (
        categoryForm.metaTitle.trim() || `${trimmedName}: ${categoryForm.headline.trim() || 'Editorial Briefings'}`
      ).slice(0, 300),
      metaDescription: (
        categoryForm.metaDescription.trim() ||
        categoryForm.description.trim() ||
        `Primary-sourced reporting and analysis from the EIRVAN ${trimmedName} desk.`
      ).slice(0, 1000),
      pillarTopic: (categoryForm.pillarTopic.trim() || trimmedName).slice(0, 200),
      order: Math.max(0, Math.min(1000, Math.floor(Number(categoryForm.order) || 0))),
      clusters: categoryForm.clusters.slice(0, 30),
      faqs: categoryForm.faqs
        .filter(f => f.question.trim() && f.answer.trim())
        .slice(0, 20)
        .map(f => ({
          question: f.question.trim().slice(0, 300),
          answer: f.answer.trim().slice(0, 1500)
        }))
    };

    setIsSavingCategory(true);
    try {
      const saved = await FirebaseAdminService.saveCategoryHub(
        candidateHub,
        categoriesSeededInFirestore ? undefined : activeCategories
      );
      const exists = activeCategories.some(c => c.id === saved.id);
      const nextList = exists
        ? activeCategories.map(c => (c.id === saved.id ? saved : c))
        : [...activeCategories, saved];
      onCategoriesChange?.(nextList);
      setIsCategoryFormOpen(false);
      setEditingCategoryId(null);
      showNotification(`Saved category "${saved.name}" (/category/${saved.slug}).`);
    } catch (e) {
      setCategoryError(e instanceof Error ? e.message : 'Failed to save category in Firestore.');
    } finally {
      if (isMountedRef.current) setIsSavingCategory(false);
    }
  };

  const handleDeleteCategory = async (hub: CategoryHubConfig) => {
    setCategoryError(null);
    if (!canDeleteCatAuth) {
      setCategoryError('Only Full Administrators or Super Admin can delete editorial categories.');
      setConfirmDeleteCategoryId(null);
      return;
    }
    if (activeCategories.length <= 1) {
      setCategoryError('At least 1 category hub must remain active on the publication.');
      setConfirmDeleteCategoryId(null);
      return;
    }
    setIsSavingCategory(true);
    try {
      await FirebaseAdminService.deleteCategoryHub(
        hub.id,
        categoriesSeededInFirestore ? undefined : activeCategories
      );
      const nextList = activeCategories.filter(c => c.id !== hub.id);
      onCategoriesChange?.(nextList);
      setConfirmDeleteCategoryId(null);
      showNotification(`Removed category "${hub.name}".`);
    } catch (e) {
      setCategoryError(e instanceof Error ? e.message : 'Failed to delete category from Firestore.');
    } finally {
      if (isMountedRef.current) setIsSavingCategory(false);
    }
  };

  const handleQuickAddCluster = async (hub: CategoryHubConfig) => {
    setCategoryError(null);
    const rawCluster = (newClusterInputs[hub.id] || '').trim().slice(0, 100);
    if (!rawCluster) return;
    if (hub.clusters.some(c => c.toLowerCase() === rawCluster.toLowerCase())) {
      setCategoryError(`Cluster "${rawCluster}" already exists inside ${hub.name}.`);
      return;
    }
    if (hub.clusters.length >= 30) {
      setCategoryError(`Maximum of 30 clusters reached for ${hub.name}.`);
      return;
    }
    setIsSavingCategory(true);
    try {
      const updated = await FirebaseAdminService.saveCategoryHub(
        { ...hub, clusters: [...hub.clusters, rawCluster] },
        categoriesSeededInFirestore ? undefined : activeCategories
      );
      const nextList = activeCategories.map(c => (c.id === updated.id ? updated : c));
      onCategoriesChange?.(nextList);
      setNewClusterInputs(prev => ({ ...prev, [hub.id]: '' }));
      showNotification(`Added cluster "${rawCluster}" to ${hub.name}.`);
    } catch (e) {
      setCategoryError(e instanceof Error ? e.message : 'Failed to add topic cluster.');
    } finally {
      if (isMountedRef.current) setIsSavingCategory(false);
    }
  };

  const handleQuickRemoveCluster = async (hub: CategoryHubConfig, clusterName: string) => {
    setCategoryError(null);
    if (hub.clusters.length <= 1) {
      setCategoryError(`"${hub.name}" must keep at least 1 topic cluster.`);
      return;
    }
    setIsSavingCategory(true);
    try {
      const updated = await FirebaseAdminService.saveCategoryHub(
        { ...hub, clusters: hub.clusters.filter(c => c !== clusterName) },
        categoriesSeededInFirestore ? undefined : activeCategories
      );
      const nextList = activeCategories.map(c => (c.id === updated.id ? updated : c));
      onCategoriesChange?.(nextList);
      showNotification(`Removed cluster "${clusterName}" from ${hub.name}.`);
    } catch (e) {
      setCategoryError(e instanceof Error ? e.message : 'Failed to remove topic cluster.');
    } finally {
      if (isMountedRef.current) setIsSavingCategory(false);
    }
  };

  const handleResetCategoriesToDefaults = async () => {
    setCategoryError(null);
    if (!canDeleteCatAuth) {
      setCategoryError('Only Full Administrators or Super Admin can restore default categories.');
      setConfirmResetCategories(false);
      return;
    }
    setIsSavingCategory(true);
    try {
      const defaults = await FirebaseAdminService.resetCategoriesToDefaults();
      onCategoriesChange?.(defaults);
      setConfirmResetCategories(false);
      setIsCategoryFormOpen(false);
      showNotification('Restored all 5 default EIRVAN categories and topic clusters.');
    } catch (e) {
      setCategoryError(e instanceof Error ? e.message : 'Failed to reset categories.');
    } finally {
      if (isMountedRef.current) setIsSavingCategory(false);
    }
  };

  // Authors & Masthead Management Handlers
  const handleStartNewAuthor = () => {
    setAuthorError(null);
    setEditingAuthorId(null);
    setAuthorExpertiseInput('');
    setIsAuthorMediaPickerOpen(false);
    setAuthorForm({
      name: '',
      slug: '',
      role: 'Contributing Analyst',
      department: 'Editorial Desk',
      institution: 'EIRVAN Publication',
      avatar: '/images/brand/eirvan-icon-192.webp',
      shortBio: '',
      bio: '',
      location: 'New York · London',
      education: 'EIRVAN Editorial Masthead',
      expertise: ['Primary-Source Reporting'],
      verified: true,
      featuredArticleSlug: '',
      order: activeAuthors.length,
      socialLinks: {
        twitter: '',
        linkedin: '',
        github: '',
        scholar: '',
        website: ''
      }
    });
    setIsAuthorFormOpen(true);
  };

  const handleEditAuthor = (author: AuthorProfile) => {
    setAuthorError(null);
    setEditingAuthorId(author.id);
    setAuthorExpertiseInput('');
    setIsAuthorMediaPickerOpen(false);
    setAuthorForm({
      id: author.id,
      name: author.name,
      slug: author.slug,
      role: author.role,
      department: author.department,
      institution: author.institution || 'EIRVAN Publication',
      avatar: author.avatar || '/images/brand/eirvan-icon-192.webp',
      shortBio: author.shortBio,
      bio: author.bio,
      location: author.location || '',
      education: author.education || '',
      expertise: author.expertise.length > 0 ? [...author.expertise] : ['Primary-Source Reporting'],
      verified: author.verified,
      featuredArticleSlug: author.featuredArticleSlug || '',
      order: author.order ?? 0,
      socialLinks: {
        twitter: author.socialLinks?.twitter || '',
        linkedin: author.socialLinks?.linkedin || '',
        github: author.socialLinks?.github || '',
        scholar: author.socialLinks?.scholar || '',
        website: author.socialLinks?.website || ''
      }
    });
    setIsAuthorFormOpen(true);
  };

  const handleAddAuthorExpertise = () => {
    const clean = authorExpertiseInput.trim().slice(0, 100);
    if (!clean) return;
    if (authorForm.expertise.some(item => item.toLowerCase() === clean.toLowerCase())) {
      setAuthorError(`Expertise topic "${clean}" is already listed.`);
      return;
    }
    if (authorForm.expertise.length >= 20) {
      setAuthorError('Maximum of 20 expertise topics per author reached.');
      return;
    }
    setAuthorError(null);
    setAuthorForm(prev => ({
      ...prev,
      expertise: [...prev.expertise, clean]
    }));
    setAuthorExpertiseInput('');
  };

  const handleRemoveAuthorExpertise = (topic: string) => {
    if (authorForm.expertise.length <= 1) {
      setAuthorError('Every author profile must retain at least 1 expertise topic.');
      return;
    }
    setAuthorError(null);
    setAuthorForm(prev => ({
      ...prev,
      expertise: prev.expertise.filter(item => item !== topic)
    }));
  };

  const handleAuthorAvatarFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAuthorError('Please select an image file (JPG, PNG, WebP, AVIF, or GIF) for the author portrait.');
      return;
    }
    setAuthorError(null);
    setIsUploadingAuthorAvatar(true);
    try {
      const asset = await FirebaseAdminService.uploadMediaFile(file, {
        alt: authorForm.name ? `${authorForm.name} editorial portrait` : undefined
      });
      appendOrReplaceMediaInState([asset]);
      setAuthorForm(prev => ({ ...prev, avatar: asset.url }));
      showNotification(`Uploaded "${asset.name}" and assigned as author avatar.`);
    } catch (err) {
      setAuthorError(err instanceof Error ? err.message : 'Failed to upload author portrait.');
    } finally {
      if (isMountedRef.current) setIsUploadingAuthorAvatar(false);
    }
  };

  const handleSaveAuthorForm = async () => {
    setAuthorError(null);
    const trimmedName = authorForm.name.trim();
    if (!trimmedName) {
      setAuthorError('Author Full Name is required.');
      return;
    }
    const cleanSlug = slugifyAuthorSlug(authorForm.slug || trimmedName);
    if (!cleanSlug) {
      setAuthorError('Provide a valid lowercase URL slug (letters, numbers, hyphens).');
      return;
    }
    const targetId = editingAuthorId || `auth-${cleanSlug}`;
    const duplicateSlug = activeAuthors.find(
      a => a.id !== targetId && a.slug.toLowerCase() === cleanSlug.toLowerCase()
    );
    if (duplicateSlug) {
      setAuthorError(`Slug "/author/${cleanSlug}" is already assigned to "${duplicateSlug.name}".`);
      return;
    }
    const duplicateName = activeAuthors.find(
      a => a.id !== targetId && a.name.toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicateName) {
      setAuthorError(`Author "${trimmedName}" already exists on the masthead.`);
      return;
    }
    if (!authorForm.role.trim()) {
      setAuthorError('Editorial Role / Title is required.');
      return;
    }
    if (authorForm.expertise.length === 0) {
      setAuthorError('Add at least 1 expertise topic for this author.');
      return;
    }

    const socialLinks: AuthorProfile['socialLinks'] = {};
    if (authorForm.socialLinks.twitter.trim()) socialLinks.twitter = authorForm.socialLinks.twitter.trim().slice(0, 500);
    if (authorForm.socialLinks.linkedin.trim()) socialLinks.linkedin = authorForm.socialLinks.linkedin.trim().slice(0, 500);
    if (authorForm.socialLinks.github.trim()) socialLinks.github = authorForm.socialLinks.github.trim().slice(0, 500);
    if (authorForm.socialLinks.scholar.trim()) socialLinks.scholar = authorForm.socialLinks.scholar.trim().slice(0, 500);
    if (authorForm.socialLinks.website.trim()) socialLinks.website = authorForm.socialLinks.website.trim().slice(0, 500);

    const shortBioClean = (
      authorForm.shortBio.trim() ||
      authorForm.bio.trim() ||
      `${trimmedName} contributes primary-sourced reporting to EIRVAN.`
    ).slice(0, 500);
    const bioClean = (
      authorForm.bio.trim() ||
      shortBioClean ||
      `${trimmedName} contributes primary-sourced reporting to EIRVAN.`
    ).slice(0, 3000);

    const candidateAuthor: AuthorProfile = {
      id: targetId,
      slug: cleanSlug,
      name: trimmedName.slice(0, 120),
      role: authorForm.role.trim().slice(0, 160),
      department: (authorForm.department.trim() || 'Editorial Desk').slice(0, 120),
      ...(authorForm.institution.trim() ? { institution: authorForm.institution.trim().slice(0, 160) } : {}),
      avatar: (authorForm.avatar.trim() || '/images/brand/eirvan-icon-192.webp').slice(0, 1000),
      shortBio: shortBioClean,
      bio: bioClean,
      location: (authorForm.location.trim() || 'Remote').slice(0, 160),
      education: (authorForm.education.trim() || 'EIRVAN Editorial Masthead').slice(0, 300),
      expertise: authorForm.expertise.slice(0, 20),
      socialLinks,
      verified: Boolean(authorForm.verified),
      ...(authorForm.featuredArticleSlug.trim()
        ? { featuredArticleSlug: authorForm.featuredArticleSlug.trim().slice(0, 256) }
        : {}),
      order: Math.max(0, Math.min(1000, Math.floor(Number(authorForm.order) || 0)))
    };

    setIsSavingAuthor(true);
    try {
      const saved = await FirebaseAdminService.saveAuthorProfile(
        candidateAuthor,
        authorsSeededInFirestore ? undefined : activeAuthors
      );
      const exists = activeAuthors.some(a => a.id === saved.id);
      const nextList = exists
        ? activeAuthors.map(a => (a.id === saved.id ? saved : a))
        : [...activeAuthors, saved];
      onAuthorsChange?.(nextList);
      setIsAuthorFormOpen(false);
      setEditingAuthorId(null);
      showNotification(`Saved author "${saved.name}" (/author/${saved.slug}).`);
    } catch (e) {
      setAuthorError(e instanceof Error ? e.message : 'Failed to save author profile in Firestore.');
    } finally {
      if (isMountedRef.current) setIsSavingAuthor(false);
    }
  };

  const handleDeleteAuthor = async (author: AuthorProfile) => {
    setAuthorError(null);
    if (!canDeleteCatAuth) {
      setAuthorError('Only Full Administrators or Super Admin can delete editorial authors.');
      setConfirmDeleteAuthorId(null);
      return;
    }
    if (activeAuthors.length <= 1) {
      setAuthorError('At least 1 author profile must remain on the editorial masthead.');
      setConfirmDeleteAuthorId(null);
      return;
    }
    setIsSavingAuthor(true);
    try {
      await FirebaseAdminService.deleteAuthorProfile(
        author.id,
        authorsSeededInFirestore ? undefined : activeAuthors
      );
      const nextList = activeAuthors.filter(a => a.id !== author.id);
      onAuthorsChange?.(nextList);
      setConfirmDeleteAuthorId(null);
      showNotification(`Removed author "${author.name}" from Masthead.`);
    } catch (e) {
      setAuthorError(e instanceof Error ? e.message : 'Failed to delete author from Firestore.');
    } finally {
      if (isMountedRef.current) setIsSavingAuthor(false);
    }
  };

  const handleResetAuthorsToDefaults = async () => {
    setAuthorError(null);
    if (!canDeleteCatAuth) {
      setAuthorError('Only Full Administrators or Super Admin can restore default authors.');
      setConfirmResetAuthors(false);
      return;
    }
    setIsSavingAuthor(true);
    try {
      const defaults = await FirebaseAdminService.resetAuthorsToDefaults();
      onAuthorsChange?.(defaults);
      setConfirmResetAuthors(false);
      setIsAuthorFormOpen(false);
      showNotification('Restored all 6 default EIRVAN masthead authors.');
    } catch (e) {
      setAuthorError(e instanceof Error ? e.message : 'Failed to restore default authors.');
    } finally {
      if (isMountedRef.current) setIsSavingAuthor(false);
    }
  };

  const currentAudit = useMemo(
    () =>
      activeTab === 'editor'
        ? auditArticleSEO(deferredEditorForm, articles)
        : { score: 0, grade: 'N/A', checks: [] },
    [activeTab, deferredEditorForm, articles]
  );

  const catalogAverageScore = useMemo(() => {
    const pub = articles.filter(a => a.status === 'published');
    if (pub.length === 0) return 0;
    const sum = pub.reduce((acc, art) => acc + auditArticleSEO(art, articles).score, 0);
    return Math.round(sum / pub.length);
  }, [articles]);

  // Internal Link Suggestions for Composer
  const internalLinkSuggestions = useMemo(() => {
    if (activeTab !== 'editor') return [];
    const currentId = editingArticle?.id || editorForm.id;
    const activeCat = normalizeCategoryName(editorForm.category);
    const terms = new Set(
      [
        ...(editorForm.targetKeywords || []),
        editorForm.focusTopic || '',
        editorForm.topicCluster || '',
        ...(editorForm.title || '').split(/\s+/).filter(w => w.length > 4)
      ]
        .map(s => s.toLowerCase())
        .filter(Boolean)
    );

    return articles
      .filter(a => a.status === 'published' && a.id !== currentId)
      .map(a => {
        let relevance = getCategoryHubByName(a.category).name === activeCat ? 2 : 0;
        const hay = `${a.title} ${a.tags.join(' ')} ${a.topicCluster || ''}`.toLowerCase();
        terms.forEach(t => {
          if (hay.includes(t)) relevance += 1;
        });
        return { article: a, relevance };
      })
      .sort((a, b) => b.relevance - a.relevance)
      .slice(0, 5);
  }, [activeTab, articles, editorForm.title, editorForm.category, editorForm.targetKeywords, editorForm.focusTopic, editorForm.topicCluster, editingArticle?.id, editorForm.id]);

  const totalArticleVisits = useMemo(
    () => articles.reduce((sum, art) => sum + (typeof art.views === 'number' ? art.views : 0), 0),
    [articles]
  );

  const articleStatusCounts = useMemo(() => {
    const counts: Record<ArticleStatus, number> = {
      draft: 0,
      in_review: 0,
      approved: 0,
      scheduled: 0,
      published: 0,
      archived: 0
    };
    let unpublishedCount = 0;
    for (const art of articles) {
      if (art.status in counts) {
        counts[art.status] += 1;
      }
      if (art.status !== 'published') {
        unpublishedCount += 1;
      }
    }
    return { ...counts, unpublished: unpublishedCount };
  }, [articles]);

  const filteredArticles = useMemo(() => {
    const filtered = articles.filter(a => {
      const matchesStatus = statusFilter === 'all' || a.status === statusFilter;
      const q = searchFilter.toLowerCase();
      const matchesQuery =
        !q ||
        a.title.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.slug.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
    if (articleSort === 'views') {
      return [...filtered].sort((a, b) => (b.views || 0) - (a.views || 0));
    }
    return filtered;
  }, [articles, statusFilter, searchFilter, articleSort]);

  const totalArticlePages = Math.max(1, Math.ceil(filteredArticles.length / ADMIN_ARTICLES_PAGE_SIZE));
  const safeArticlesPage = Math.min(articlesPage, totalArticlePages);
  const paginatedArticles = useMemo(() => {
    const start = (safeArticlesPage - 1) * ADMIN_ARTICLES_PAGE_SIZE;
    return filteredArticles.slice(start, start + ADMIN_ARTICLES_PAGE_SIZE);
  }, [filteredArticles, safeArticlesPage]);

  const paginatedArticleAudits = useMemo(() => {
    if (activeTab !== 'articles') return new Map<string, ReturnType<typeof auditArticleSEO>>();
    const map = new Map<string, ReturnType<typeof auditArticleSEO>>();
    for (const art of paginatedArticles) {
      map.set(art.id, auditArticleSEO(art, articles));
    }
    return map;
  }, [activeTab, paginatedArticles, articles]);

  const filteredMedia = useMemo(() => {
    const q = mediaSearch.trim().toLowerCase();
    return mediaAssets.filter(item => {
      const matchesType = mediaFilter === 'all' || item.mediaType === mediaFilter;
      const matchesQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        (item.alt || '').toLowerCase().includes(q) ||
        item.mimeType.toLowerCase().includes(q);
      return matchesType && matchesQuery;
    });
  }, [mediaAssets, mediaFilter, mediaSearch]);

  const mediaImageAssets = useMemo(
    () => mediaAssets.filter(item => item.mediaType === 'image'),
    [mediaAssets]
  );

  const generatedSitemapPreview = useMemo(
    () => (activeTab === 'technical' ? generateSitemapXml(articles) : ''),
    [activeTab, articles]
  );
  const generatedRssPreview = useMemo(
    () => (activeTab === 'technical' ? generateRSSFeed(articles) : ''),
    [activeTab, articles]
  );
  const analyticsEnv = getAnalyticsConfigSummary();

  const downloadTextFile = (filename: string, content: string, mime = 'text/plain') => {
    const blob = new Blob([content], { type: `${mime};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-stone-900 flex flex-col md:flex-row antialiased">
      {/* Mobile Top Bar */}
      <div className="md:hidden bg-white border-b border-stone-200 px-4 py-3 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-2.5">
          <img
            src="/images/brand/eirvan-icon-192.webp"
            alt="EIRVAN Icon"
            width={32}
            height={32}
            className="w-8 h-8 rounded-lg object-contain"
          />
          <div>
            <span className="font-serif font-bold text-base tracking-tight text-stone-900 block leading-tight">
              EIRVAN Studio
            </span>
            <span className="text-[10px] font-mono uppercase text-blue-900 font-bold block">
              CMS &amp; Editorial Control
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
          className="p-2 text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-lg cursor-pointer"
          aria-label="Toggle navigation menu"
        >
          {isMobileSidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {isMobileSidebarOpen && (
        <div
          className="fixed inset-0 bg-stone-900/40 backdrop-blur-xs z-40 md:hidden"
          onClick={() => setIsMobileSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed md:sticky top-0 left-0 z-50 md:z-30 w-64 xl:w-72 h-screen bg-white border-r border-stone-200 flex flex-col transition-transform duration-200 shrink-0 ${
          isMobileSidebarOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="p-5 border-b border-stone-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/images/brand/eirvan-icon-192.webp"
              alt="EIRVAN Icon"
              width={36}
              height={36}
              className="w-9 h-9 rounded-lg object-contain"
            />
            <div>
              <span className="font-serif font-bold text-lg tracking-tight text-stone-900 block leading-tight">
                EIRVAN Studio
              </span>
              <span className="text-[10px] font-mono uppercase text-blue-900 font-semibold block">
                Editorial &amp; Ad Control
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(false)}
            className="md:hidden p-1.5 text-stone-500 hover:text-stone-900 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 pt-4 pb-2">
          <button
            type="button"
            onClick={() => {
              handleStartNewArticle();
              setIsMobileSidebarOpen(false);
            }}
            className="w-full px-4 py-2.5 text-xs font-semibold text-white bg-stone-900 hover:bg-blue-900 rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Compose New Story</span>
          </button>
        </div>

        <nav className="flex-1 px-3 py-3 space-y-5 overflow-y-auto text-xs">
          <div>
            <span className="px-3 text-[10px] font-mono uppercase tracking-wider text-stone-400 font-bold block mb-1.5">
              Editorial Workflow
            </span>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('articles');
                  setIsMobileSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                  activeTab === 'articles'
                    ? 'bg-blue-50 text-blue-900 font-semibold'
                    : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <FileText className="w-4 h-4" />
                  <span>Articles Directory</span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                  {articles.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!editingArticle && !editorForm.title) {
                    handleStartNewArticle();
                  } else {
                    setActiveTab('editor');
                  }
                  setIsMobileSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                  activeTab === 'editor'
                    ? 'bg-blue-50 text-blue-900 font-semibold'
                    : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Edit3 className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {editingArticle ? `Edit: ${editingArticle.title.slice(0, 16)}...` : 'Story Composer'}
                  </span>
                </div>
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 font-bold shrink-0">
                  {editorForm.status || 'draft'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('tools');
                  setIsMobileSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                  activeTab === 'tools'
                    ? 'bg-blue-50 text-blue-900 font-semibold'
                    : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Wrench className="w-4 h-4" />
                  <span>Tools</span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                  {allInteractiveToolEntries.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('categories');
                  setIsMobileSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                  activeTab === 'categories'
                    ? 'bg-blue-50 text-blue-900 font-semibold'
                    : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Layers className="w-4 h-4" />
                  <span>Categories &amp; Clusters</span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                  {activeCategories.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('authors');
                  setIsMobileSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                  activeTab === 'authors'
                    ? 'bg-blue-50 text-blue-900 font-semibold'
                    : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Users className="w-4 h-4" />
                  <span>Authors &amp; Masthead</span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                  {activeAuthors.length}
                </span>
              </button>

              {hasMediaManagePermission && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('media');
                    setIsMobileSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                    activeTab === 'media'
                      ? 'bg-blue-50 text-blue-900 font-semibold'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <ImageIcon className="w-4 h-4" />
                    <span>Media Library</span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                    {mediaAssets.length}
                  </span>
                </button>
              )}
            </div>
          </div>

          {(hasMonetizationAccess || hasCommunityModeration || hasAnalyticsAccess) && (
          <div>
            <span className="px-3 text-[10px] font-mono uppercase tracking-wider text-stone-400 font-bold block mb-1.5">
              Monetization &amp; Telemetry
            </span>
            <div className="space-y-1">
              {hasMonetizationAccess && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('digital-products');
                      setIsMobileSidebarOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                      activeTab === 'digital-products'
                        ? 'bg-blue-50 text-blue-900 font-semibold'
                        : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Package className="w-4 h-4" />
                      <span>Digital Products</span>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                      Store
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('affiliates');
                      setIsMobileSidebarOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                      activeTab === 'affiliates'
                        ? 'bg-blue-50 text-blue-900 font-semibold'
                        : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <ShoppingBag className="w-4 h-4" />
                      <span>Affiliate Marketing</span>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                      Links
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('sponsorships');
                      setIsMobileSidebarOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                      activeTab === 'sponsorships'
                        ? 'bg-blue-50 text-blue-900 font-semibold'
                        : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Megaphone className="w-4 h-4" />
                      <span>Sponsorships</span>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                      Brands
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('ads');
                      setIsMobileSidebarOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                      activeTab === 'ads'
                        ? 'bg-blue-50 text-blue-900 font-semibold'
                        : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <DollarSign className="w-4 h-4" />
                      <span>Sponsor Placements</span>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                      {adSlots.filter(s => s.isEnabled).length} On
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('display-ads');
                      setIsMobileSidebarOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                      activeTab === 'display-ads'
                        ? 'bg-blue-50 text-blue-900 font-semibold'
                        : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <Monitor className="w-4 h-4" />
                      <span>Display Ads</span>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                      Phase 4
                    </span>
                  </button>
                </>
              )}

              {hasCommunityModeration && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('community');
                    setIsMobileSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                    activeTab === 'community'
                      ? 'bg-blue-50 text-blue-900 font-semibold'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <MessageSquare className="w-4 h-4" />
                    <span>Community &amp; Readers</span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                    Phase 5
                  </span>
                </button>
              )}

              {hasAnalyticsAccess && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('analytics');
                    setIsMobileSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                    activeTab === 'analytics'
                      ? 'bg-blue-50 text-blue-900 font-semibold'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <BarChart3 className="w-4 h-4" />
                    <span>Session Telemetry</span>
                  </div>
                  <span className="text-[10px] font-mono text-stone-700 font-bold tabular-nums">
                    {analytics.totalPageviews.toLocaleString()}
                  </span>
                </button>
              )}
            </div>
          </div>
          )}

          {hasTechnicalSeoAccess && (
          <div>
            <span className="px-3 text-[10px] font-mono uppercase tracking-wider text-stone-400 font-bold block mb-1.5">
              Static SEO &amp; Deploy
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveTab('technical');
                setIsMobileSidebarOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                activeTab === 'technical'
                  ? 'bg-blue-50 text-blue-900 font-semibold'
                  : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Globe className="w-4 h-4" />
                <span>Sitemaps &amp; IONOS Build</span>
              </div>
              <span className="text-[10px] font-mono text-stone-500">XML</span>
            </button>
          </div>
          )}

          {hasAdminManagement && (
            <div>
              <span className="px-3 text-[10px] font-mono uppercase tracking-wider text-stone-400 font-bold block mb-1.5">
                Security &amp; Team
              </span>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('admins');
                  setIsMobileSidebarOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg font-medium transition-colors cursor-pointer ${
                  activeTab === 'admins'
                    ? 'bg-blue-50 text-blue-900 font-semibold'
                    : 'text-stone-600 hover:text-stone-900 hover:bg-stone-50'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Admin Access</span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                  {adminEmails.length > 0 ? adminEmails.length + SUPER_ADMIN_EMAILS.length : 'Team'}
                </span>
              </button>
            </div>
          )}
        </nav>

        <div className="p-4 border-t border-stone-200 bg-stone-50 space-y-3">
          <div className="flex items-center gap-2 px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg text-[11px] text-stone-600 font-mono">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            <span className="truncate">Firestore: Sync Ready</span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-stone-900 text-white flex items-center justify-center font-bold text-xs uppercase shrink-0">
                {adminEmail ? adminEmail[0] : 'E'}
              </div>
              <div className="min-w-0">
                <span className="text-xs font-bold text-stone-900 block truncate">
                  {adminEmail || 'Editor-in-Chief'}
                </span>
                <span
                  className={`text-[10px] block ${
                    adminUser?.isSuperAdmin
                      ? 'text-emerald-700 font-semibold'
                      : 'text-stone-500'
                  }`}
                >
                  {adminUser?.role || 'Authorized Admin'}
                </span>
              </div>
            </div>
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                className="p-1.5 text-stone-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>

          <PWAInstallButton variant="sidebar" />

          <button
            type="button"
            onClick={onExitAdmin}
            className="w-full px-3 py-2 text-xs font-semibold text-stone-800 bg-white hover:bg-stone-100 border border-stone-200 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5 text-stone-500" />
            <span>View Reader Site</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        <header className="bg-white border-b border-stone-200 px-6 py-4 flex flex-wrap items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              className="md:hidden p-1.5 -ml-1 text-stone-600 hover:bg-stone-100 rounded-lg cursor-pointer"
              aria-label="Open sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <div className="flex items-center gap-2 text-xs text-stone-500 font-mono">
                <span>EIRVAN STUDIO</span>
                <ChevronRight className="w-3 h-3 text-stone-400" />
                <span className="text-stone-800 font-semibold capitalize">{activeTab}</span>
              </div>
              <h1 className="text-lg font-serif font-bold text-stone-900 mt-0.5">
                {activeTab === 'articles' && 'Editorial Workflow & Articles Directory'}
                {activeTab === 'editor' && (editingArticle ? `Editing: ${editingArticle.title}` : 'Article Composer & Quality Checks')}
                {activeTab === 'tools' && 'Interactive Tools Manager & Sandbox Previews'}
                {activeTab === 'categories' && 'Categories & Topic Clusters Management'}
                {activeTab === 'authors' && 'Authors & Editorial Masthead Management'}
                {activeTab === 'media' && 'Media Library — Uploaded Images & Videos'}
                {activeTab === 'digital-products' && 'Digital Products Storefront & Protected File Delivery'}
                {activeTab === 'affiliates' && 'Affiliate Products, Marketplaces, Click Analytics & Display Settings'}
                {activeTab === 'sponsorships' && 'Brand Partnerships, Sponsored Campaigns, Placements & Analytics'}
                {activeTab === 'display-ads' && 'Display Advertising Networks, Placements, Consent & Diagnostics'}
                {activeTab === 'community' && 'Reader Accounts, Comment Moderation, Reports & Newsletter'}
                {activeTab === 'ads' && 'Sponsor Placements & Protected Ad Metrics'}
                {activeTab === 'analytics' && 'Local Session Telemetry & External Analytics Status'}
                {activeTab === 'technical' && 'Static SEO Artifacts & IONOS Deployment Workflow'}
                {activeTab === 'admins' && 'Team Permissions & Email-Based Admin Access'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {notification && (
              <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-200">
                {notification}
              </span>
            )}
            <button
              type="button"
              onClick={onExitAdmin}
              className="hidden sm:flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 text-stone-500" />
              <span>Reader Site</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl w-full mx-auto">
          {/* Honest KPI Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl bg-white border border-stone-200">
              <span className="text-xs text-stone-500 uppercase tracking-wider font-mono block">Published</span>
              <div className="text-2xl font-serif font-bold text-stone-900 mt-1 tabular-nums">
                {articleStatusCounts.published}
              </div>
              <span className="text-[11px] text-stone-500 mt-1 block">
                {articleStatusCounts.unpublished} unpublished/archived
              </span>
            </div>

            <div className="p-5 rounded-xl bg-white border border-stone-200">
              <span className="text-xs text-stone-500 uppercase tracking-wider font-mono block">Article Visits</span>
              <div className="text-2xl font-serif font-bold text-stone-900 mt-1 tabular-nums">
                {totalArticleVisits.toLocaleString()}
              </div>
              <span className="text-[11px] text-stone-500 mt-1 block">
                Site Views: {analytics.totalPageviews.toLocaleString()} · Dwell {Math.floor(analytics.avgDwellSeconds / 60)}m {analytics.avgDwellSeconds % 60}s
              </span>
            </div>

            <div className="p-5 rounded-xl bg-white border border-stone-200">
              <span className="text-xs text-stone-500 uppercase tracking-wider font-mono block">SEO Checklist Avg</span>
              <div className="text-2xl font-serif font-bold text-blue-900 mt-1 tabular-nums">
                {catalogAverageScore} / 100
              </div>
              <span className="text-[11px] text-stone-500 mt-1 block">Rule-based structural checks</span>
            </div>

            <div className="p-5 rounded-xl bg-white border border-stone-200">
              <span className="text-xs text-stone-500 uppercase tracking-wider font-mono block">Analytics / GSC Env</span>
              <div className="text-lg font-serif font-bold text-stone-900 mt-1">
                {analyticsEnv.gaConfigured ? 'GA4 Active' : 'Static-Only'}
              </div>
              <span className="text-[11px] text-stone-500 mt-1 block">
                {analyticsEnv.gscConfigured ? 'GSC meta token set' : 'Set VITE_GSC_VERIFICATION_TOKEN'}
              </span>
            </div>
          </div>

          {/* TAB 1: ARTICLES DIRECTORY */}
          {activeTab === 'articles' && (
            <div className="bg-white rounded-2xl border border-stone-200 p-6 space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStatusFilter('all')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                      statusFilter === 'all'
                        ? 'bg-stone-900 text-white border-stone-900'
                        : 'bg-stone-50 text-stone-700 border-stone-200'
                    }`}
                  >
                    All ({articles.length})
                  </button>
                  {ALL_STATUSES.map(st => {
                    const count = articleStatusCounts[st] || 0;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border capitalize cursor-pointer ${
                          statusFilter === st
                            ? 'bg-blue-900 text-white border-blue-900'
                            : 'bg-stone-50 text-stone-700 border-stone-200'
                        }`}
                      >
                        {st.replace('_', ' ')} ({count})
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="px-3 py-1.5 bg-stone-50 border border-stone-200 rounded-lg text-[11px] font-mono text-stone-700 tabular-nums">
                    Total Visits: <span className="font-bold text-stone-900">{totalArticleVisits.toLocaleString()}</span>
                  </div>
                  <select
                    aria-label="Sort articles"
                    value={articleSort}
                    onChange={e => setArticleSort(e.target.value as 'latest' | 'views')}
                    className="px-2.5 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg text-stone-700 cursor-pointer"
                  >
                    <option value="latest">Sort: Latest</option>
                    <option value="views">Sort: Most Visited</option>
                  </select>
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      placeholder="Filter title, slug, desk..."
                      value={searchFilter}
                      onChange={e => setSearchFilter(e.target.value)}
                      className="pl-9 pr-4 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg w-56"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleStartNewArticle}
                    className="px-4 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-blue-900 rounded-lg flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>New Story</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500 uppercase font-mono tracking-wider">
                      <th className="py-3 px-4">Article &amp; Canonical Slug</th>
                      <th className="py-3 px-4">Desk</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Visits</th>
                      <th className="py-3 px-4">Checklist</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {paginatedArticles.map(art => {
                      const audit = paginatedArticleAudits.get(art.id) || auditArticleSEO(art, articles);
                      const viewCount = typeof art.views === 'number' && Number.isFinite(art.views) ? art.views : 0;
                      return (
                        <tr key={art.id} className="hover:bg-stone-50">
                          <td className="py-3.5 px-4 max-w-md">
                            <span className="font-semibold text-stone-900 block line-clamp-1">
                              {art.title}
                            </span>
                            <span className="text-[11px] font-mono text-stone-500 block truncate">
                              /articles/{art.slug} · {(art.sources || []).length} sources
                              {(art.tools || []).length > 0 && (
                                <span className="ml-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                                  {(art.tools || []).length} tool{(art.tools || []).length === 1 ? '' : 's'}
                                </span>
                              )}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-stone-700 font-medium">
                            {normalizeCategoryName(art.category)}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-block px-2 py-0.5 rounded border text-[10px] font-mono uppercase font-semibold ${
                                STATUS_BADGE_MAP[art.status] || STATUS_BADGE_MAP.draft
                              }`}
                            >
                              {art.status.replace('_', ' ')}
                            </span>
                            {art.aiAssisted && !art.humanReviewed && (
                              <span className="block text-[10px] text-rose-700 font-mono mt-0.5">
                                Needs human review
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-semibold text-stone-900 tabular-nums">
                            {viewCount.toLocaleString()}
                          </td>
                          <td className="py-3.5 px-4 font-mono font-medium text-stone-800">
                            {audit.score}/100 ({audit.grade})
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onPreviewSERP(art)}
                                className="p-1.5 text-stone-600 hover:text-blue-900 rounded hover:bg-stone-100 cursor-pointer"
                                title="Inspect SERP & JSON-LD"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEditArticle(art)}
                                className="p-1.5 text-stone-600 hover:text-blue-900 rounded hover:bg-stone-100 cursor-pointer"
                                title="Edit Article"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {canDeleteArticle(adminUser, art.status) && (
                                confirmDeleteId === art.id ? (
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteArticle(art.id)}
                                    className="px-2 py-1 text-[10px] font-bold bg-rose-700 text-white rounded cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(art.id)}
                                    className="p-1.5 text-stone-500 hover:text-rose-700 rounded hover:bg-rose-50 cursor-pointer"
                                    title="Delete Article"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {totalArticlePages > 1 && (
                <div className="flex items-center justify-between pt-3 border-t border-stone-200 text-xs text-stone-600">
                  <span>
                    Showing {(safeArticlesPage - 1) * ADMIN_ARTICLES_PAGE_SIZE + 1}–
                    {Math.min(safeArticlesPage * ADMIN_ARTICLES_PAGE_SIZE, filteredArticles.length)} of{' '}
                    {filteredArticles.length} articles
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safeArticlesPage <= 1}
                      onClick={() => setArticlesPage(p => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      Previous
                    </button>
                    <span className="font-mono font-semibold">
                      Page {safeArticlesPage} / {totalArticlePages}
                    </span>
                    <button
                      type="button"
                      disabled={safeArticlesPage >= totalArticlePages}
                      onClick={() => setArticlesPage(p => Math.min(totalArticlePages, p + 1))}
                      className="px-3 py-1.5 rounded border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: STORY COMPOSER */}
          {activeTab === 'editor' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200 p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-200">
                  <h2 className="font-serif font-bold text-lg text-stone-900">
                    {editingArticle ? 'Edit Article & Publishing Metadata' : 'Compose New Article'}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsJsonImportOpen(prev => !prev)}
                      className={`px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer flex items-center gap-1.5 border transition-colors ${
                        isJsonImportOpen
                          ? 'bg-blue-900 text-white border-blue-900'
                          : 'text-stone-700 bg-white border-stone-200 hover:border-blue-900 hover:text-blue-900'
                      }`}
                    >
                      <FileJson className="w-3.5 h-3.5" />
                      <span>Import JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyJsonGuide}
                      title="Copy full JSON_ARTICLE_IMPORT_GUIDE.md instructions and templates to clipboard"
                      className={`px-3 py-2 text-xs font-semibold rounded-lg cursor-pointer flex items-center gap-1.5 border transition-colors ${
                        isGuideCopied
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : 'text-stone-700 bg-white border-stone-200 hover:border-blue-900 hover:text-blue-900'
                      }`}
                    >
                      {isGuideCopied ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{isGuideCopied ? 'Guide Copied!' : 'Copy JSON Guide'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onPreviewSERP({
                          ...(editorForm as Article),
                          id: editorForm.id || 'preview',
                          slug: editorForm.slug || slugifyTitle(editorForm.title || 'preview'),
                          title: editorForm.title || 'Untitled Draft',
                          metaTitle: editorForm.metaTitle || editorForm.title || 'Untitled Draft',
                          metaDescription: editorForm.metaDescription || editorForm.summary || '',
                          canonicalUrl:
                            editorForm.canonicalUrl ||
                            `https://eirvan.com/articles/${editorForm.slug || 'preview'}`,
                          category: normalizeCategoryName(editorForm.category),
                          tags: editorForm.tags || [],
                          author: editorForm.author || {
                            name: (activeAuthors[0] || DEFAULT_AUTHORS[0]).name,
                            role: (activeAuthors[0] || DEFAULT_AUTHORS[0]).role
                          },
                          publishedAt: editorForm.publishedAt || new Date().toISOString(),
                          updatedAt: new Date().toISOString(),
                          readTimeMinutes: editorForm.readTimeMinutes || 5,
                          featuredImage: featuredImageValidation.valid
                            ? featuredImageValidation.normalized
                            : editorForm.featuredImage || '/images/editorial/about-library-1200.webp',
                          socialImage:
                            socialImageValidation.valid
                              ? socialImageValidation.normalized || undefined
                              : editorForm.socialImage || undefined,
                          imageAlt: editorForm.imageAlt || editorForm.title || 'Preview',
                          summary: editorForm.summary || '',
                          contentHtml: editorForm.contentHtml || '',
                          headings: editorForm.headings || [],
                          faqs: editorForm.faqs || [],
                          tools: editorForm.tools || [],
                          isFeatured: Boolean(editorForm.isFeatured),
                          isTrending: Boolean(editorForm.isTrending),
                          status: editorForm.status || 'draft',
                          targetKeywords: editorForm.targetKeywords || [],
                          views: editorForm.views || 0
                        })
                      }
                      className="px-3 py-2 text-xs font-semibold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg cursor-pointer flex items-center gap-1.5"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview SERP &amp; Schema</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveArticle}
                      disabled={isSavingArticle}
                      aria-busy={isSavingArticle}
                      className="px-4 py-2 text-xs font-semibold text-white bg-stone-900 hover:bg-blue-900 disabled:opacity-60 disabled:cursor-wait rounded-lg flex items-center gap-1.5 cursor-pointer"
                    >
                      {isSavingArticle ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Saving…</span>
                        </>
                      ) : (
                        <>
                          <Save className="w-3.5 h-3.5" />
                          <span>Save Story</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {validationError && (
                  <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                    <span>{validationError}</span>
                  </div>
                )}

                {isJsonImportOpen && (
                  <div className="p-4 rounded-xl bg-blue-50/60 border border-blue-200 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-bold text-stone-900">
                          <FileJson className="w-4 h-4 text-blue-900" />
                          <span>Import Story from JSON</span>
                        </div>
                        <p className="text-[11px] text-stone-600 mt-0.5">
                          Paste an article JSON payload (see <code className="font-mono text-blue-950">JSON_ARTICLE_IMPORT_GUIDE.md</code>).{' '}
                          {editingArticle
                            ? `Updating fields on existing article (${editingArticle.id}) while preserving live visits (${editingArticle.views ?? 0}).`
                            : 'Populates a new Story Composer draft.'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleCopyJsonPrompt}
                          title="Copy self-contained JSON Maker Prompt for ChatGPT, Gemini, or Claude"
                          className={`px-2.5 py-1 text-[11px] font-medium border rounded-md cursor-pointer inline-flex items-center gap-1 transition-colors ${
                            isPromptCopied
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                              : 'bg-blue-900 border-blue-900 hover:bg-blue-800 text-white'
                          }`}
                        >
                          {isPromptCopied ? (
                            <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{isPromptCopied ? 'Prompt Copied!' : 'Copy JSON Prompt'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyJsonGuide}
                          className={`px-2.5 py-1 text-[11px] font-medium border rounded-md cursor-pointer inline-flex items-center gap-1 transition-colors ${
                            isGuideCopied
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                              : 'bg-white border-stone-200 hover:border-blue-900 text-stone-700'
                          }`}
                        >
                          {isGuideCopied ? (
                            <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{isGuideCopied ? 'Copied Guide!' : 'Copy Full Guide'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadJsonGuide}
                          className="px-2.5 py-1 text-[11px] font-medium bg-white border border-stone-200 hover:border-blue-900 text-stone-700 rounded-md cursor-pointer inline-flex items-center gap-1"
                        >
                          <Download className="w-3 h-3" />
                          <span>Download .md</span>
                        </button>
                        <label className="px-2.5 py-1 text-[11px] font-medium bg-white border border-stone-200 hover:border-blue-900 text-stone-700 rounded-md cursor-pointer inline-flex items-center gap-1">
                          <Upload className="w-3 h-3" />
                          <span>Upload .json</span>
                          <input
                            type="file"
                            accept=".json,application/json"
                            onChange={handleJsonFileUpload}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setJsonImportText(SAMPLE_IMPORT_ARTICLE_JSON);
                            setJsonImportErrors([]);
                            setJsonImportWarnings([]);
                            setJsonImportSummary(null);
                          }}
                          className="px-2.5 py-1 text-[11px] font-medium bg-white border border-stone-200 hover:border-blue-900 text-stone-700 rounded-md cursor-pointer"
                        >
                          Load Sample
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setJsonImportText('');
                            setJsonImportErrors([]);
                            setJsonImportWarnings([]);
                            setJsonImportSummary(null);
                          }}
                          className="px-2.5 py-1 text-[11px] font-medium bg-white border border-stone-200 hover:border-stone-400 text-stone-600 rounded-md cursor-pointer"
                        >
                          Clear
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsJsonImportOpen(false)}
                          className="p-1 text-stone-500 hover:text-stone-900 cursor-pointer"
                          aria-label="Close JSON importer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={9}
                      value={jsonImportText}
                      onChange={e => setJsonImportText(e.target.value)}
                      placeholder={'{\n  "title": "Your Headline",\n  "category": "Technology",\n  "topicCluster": "Silicon Photonics",\n  "author": "Dr. Evelyn Vance",\n  "summary": "Concise briefing deck...",\n  "contentHtml": "<h2 id=\\"overview\\">Overview</h2><p>...</p>",\n  "sources": [{ "title": "...", "publisher": "...", "url": "https://..." }]\n}'}
                      className="w-full px-3 py-2.5 text-xs font-mono bg-white border border-stone-200 rounded-lg leading-relaxed"
                    />

                    {jsonImportErrors.length > 0 && (
                      <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900 space-y-1">
                        <div className="font-semibold flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-700 shrink-0" />
                          <span>Fix {jsonImportErrors.length} JSON validation issue(s):</span>
                        </div>
                        <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                          {jsonImportErrors.map((err, idx) => (
                            <li key={idx}>{err}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {jsonImportWarnings.length > 0 && (
                      <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1">
                        <div className="font-semibold">Import notices ({jsonImportWarnings.length}):</div>
                        <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                          {jsonImportWarnings.map((warn, idx) => (
                            <li key={idx}>{warn}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {jsonImportSummary && (
                      <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <span>{jsonImportSummary}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-[11px] text-stone-500">
                        Strict selector checks active: category, topicCluster, author, status, articleType, robotsDirective, searchIntent.
                      </span>
                      <button
                        type="button"
                        onClick={handleApplyJsonImport}
                        className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg cursor-pointer flex items-center gap-1.5"
                      >
                        <FileJson className="w-3.5 h-3.5" />
                        <span>Map JSON to Composer</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* AI Outline Assistant */}
                <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-stone-900">
                    <Wand2 className="w-4 h-4 text-blue-900" />
                    <span>Optional AI Outline Assistant (Drafts Require Human Editorial Review)</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                    <input
                      type="text"
                      value={aiTopic}
                      onChange={e => setAiTopic(e.target.value)}
                      placeholder="Topic or research focus..."
                      className="sm:col-span-5 px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                    />
                    <input
                      type="text"
                      value={aiKeywords}
                      onChange={e => setAiKeywords(e.target.value)}
                      placeholder="Secondary keywords..."
                      className="sm:col-span-4 px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={isGeneratingOutline}
                      onClick={handleGenerateOutline}
                      className="sm:col-span-3 py-2 px-3 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-800 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {isGeneratingOutline ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Working...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Outline</span>
                        </>
                      )}
                    </button>
                  </div>

                  {generatedOutline && (
                    <div className="pt-3 border-t border-stone-200 flex items-center justify-between text-xs">
                      <span className="font-medium text-stone-800">
                        Generated draft ready: &ldquo;{generatedOutline.title}&rdquo;
                      </span>
                      <button
                        type="button"
                        onClick={handleApplyOutline}
                        className="px-3 py-1 bg-emerald-700 text-white rounded-md font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <ListChecks className="w-3.5 h-3.5" />
                        <span>Apply as Draft</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Core Fields */}
                <div className="space-y-4 text-xs">
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">
                      Article Headline (H1)
                    </label>
                    <input
                      type="text"
                      value={editorForm.title || ''}
                      onChange={e => setEditorForm({ ...editorForm, title: e.target.value })}
                      className="w-full px-3.5 py-2 text-sm bg-stone-50 border border-stone-200 rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-stone-700">SEO Title Tag</label>
                        <span className="font-mono text-stone-400">
                          {(editorForm.metaTitle || editorForm.title || '').length} chars
                        </span>
                      </div>
                      <input
                        type="text"
                        value={editorForm.metaTitle || ''}
                        onChange={e => setEditorForm({ ...editorForm, metaTitle: e.target.value })}
                        placeholder="35–65 chars for Google SERP"
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-stone-700">Canonical URL Slug</label>
                        <button
                          type="button"
                          onClick={() => {
                            const s = slugifyTitle(editorForm.title || '');
                            setEditorForm(prev => ({
                              ...prev,
                              slug: s,
                              canonicalUrl: `https://eirvan.com/articles/${s}`
                            }));
                          }}
                          className="text-blue-900 hover:underline font-medium cursor-pointer"
                        >
                          Auto-suggest
                        </button>
                      </div>
                      <input
                        type="text"
                        value={editorForm.slug || ''}
                        onChange={e => {
                          const s = e.target.value;
                          setEditorForm({
                            ...editorForm,
                            slug: s,
                            canonicalUrl: `https://eirvan.com/articles/${s}`
                          });
                        }}
                        className="w-full px-3 py-2 font-mono bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Workflow Status
                      </label>
                      <select
                        value={editorForm.status || 'draft'}
                        onChange={e =>
                          setEditorForm({ ...editorForm, status: e.target.value as ArticleStatus })
                        }
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg capitalize"
                      >
                        {ALL_STATUSES.map(st => {
                          const publishLocked =
                            !hasPublishPermission &&
                            ['approved', 'scheduled', 'published'].includes(st);
                          return (
                            <option key={st} value={st} disabled={publishLocked}>
                              {st.replace('_', ' ')}
                              {publishLocked ? ' (Requires Publish Role)' : ''}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-stone-700">Category Hub</label>
                        <button
                          type="button"
                          onClick={() => setActiveTab('categories')}
                          className="text-[11px] font-semibold text-blue-900 hover:underline cursor-pointer"
                        >
                          Manage
                        </button>
                      </div>
                      <select
                        value={normalizeCategoryName(editorForm.category)}
                        onChange={e => {
                          const cat = normalizeCategoryName(e.target.value);
                          const hub =
                            activeCategories.find(c => c.name === cat) || getCategoryHubByName(cat);
                          setEditorForm({
                            ...editorForm,
                            category: cat,
                            topicCluster: hub.clusters[0] || 'General Coverage'
                          });
                        }}
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      >
                        {activeCategories.map(hub => (
                          <option key={hub.id} value={hub.name}>
                            {hub.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-stone-700">Topic Cluster</label>
                        <button
                          type="button"
                          onClick={() => setActiveTab('categories')}
                          className="text-[11px] font-semibold text-blue-900 hover:underline cursor-pointer"
                        >
                          Edit Clusters
                        </button>
                      </div>
                      <select
                        value={editorForm.topicCluster || ''}
                        onChange={e =>
                          setEditorForm({ ...editorForm, topicCluster: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      >
                        {(() => {
                          const currentNormCat = normalizeCategoryName(editorForm.category);
                          const currentHub =
                            activeCategories.find(c => c.name === currentNormCat) ||
                            getCategoryHubByName(editorForm.category);
                          const clusterOptions = [...currentHub.clusters];
                          if (
                            editorForm.topicCluster &&
                            !clusterOptions.includes(editorForm.topicCluster)
                          ) {
                            clusterOptions.push(editorForm.topicCluster);
                          }
                          return clusterOptions.map(cl => (
                            <option key={cl} value={cl}>
                              {cl}
                            </option>
                          ));
                        })()}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-stone-700">Author</label>
                        <button
                          type="button"
                          onClick={() => setActiveTab('authors')}
                          className="text-[11px] font-semibold text-blue-900 hover:underline cursor-pointer"
                        >
                          Edit Authors
                        </button>
                      </div>
                      <select
                        value={editorForm.author?.name || (activeAuthors[0] || DEFAULT_AUTHORS[0]).name}
                        onChange={e => {
                          const sel =
                            activeAuthors.find(a => a.name === e.target.value) ||
                            activeAuthors[0] ||
                            DEFAULT_AUTHORS[0];
                          setEditorForm({
                            ...editorForm,
                            author: {
                              name: sel.name,
                              role: sel.role,
                              avatar: sel.avatar,
                              slug: sel.slug,
                              bio: sel.shortBio,
                              verified: sel.verified
                            }
                          });
                        }}
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      >
                        {activeAuthors.map(a => (
                          <option key={a.id} value={a.name}>
                            {a.name}
                          </option>
                        ))}
                        {editorForm.author?.name &&
                          !activeAuthors.some(a => a.name === editorForm.author?.name) && (
                            <option value={editorForm.author.name}>
                              {editorForm.author.name} (Legacy)
                            </option>
                          )}
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Verified Revision Reviewer
                      </label>
                      <div className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg text-stone-700 truncate">
                        {approvalCheck.valid && editorForm.approval
                          ? `${editorForm.approval.reviewerName} (${editorForm.approval.reviewerEmail})`
                          : 'Unapproved — requires authorized admin sign-off'}
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Schema.org Type
                      </label>
                      <select
                        value={editorForm.articleType || 'Article'}
                        onChange={e =>
                          setEditorForm({
                            ...editorForm,
                            articleType: e.target.value as ArticleSchemaType
                          })
                        }
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      >
                        <option value="Article">Article</option>
                        <option value="BlogPosting">BlogPosting</option>
                        <option value="NewsArticle">NewsArticle</option>
                      </select>
                    </div>
                  </div>

                  {/* Governance & Search Directives */}
                  <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Robots Indexation Directive
                      </label>
                      <select
                        value={editorForm.robotsDirective || 'index, follow'}
                        onChange={e =>
                          setEditorForm({
                            ...editorForm,
                            robotsDirective: e.target.value as RobotsDirective
                          })
                        }
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg font-mono"
                      >
                        <option value="index, follow">index, follow</option>
                        <option value="noindex, follow">noindex, follow</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Search Intent
                      </label>
                      <select
                        value={editorForm.searchIntent || 'informational'}
                        onChange={e =>
                          setEditorForm({
                            ...editorForm,
                            searchIntent: e.target.value as SearchIntent
                          })
                        }
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg capitalize"
                      >
                        <option value="informational">Informational</option>
                        <option value="commercial">Commercial Investigation</option>
                        <option value="navigational">Navigational</option>
                        <option value="transactional">Transactional</option>
                      </select>
                    </div>

                    <div className="flex flex-col justify-between gap-2">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editorForm.aiAssisted)}
                          onChange={e =>
                            setEditorForm({ ...editorForm, aiAssisted: e.target.checked })
                          }
                          className="rounded border-stone-300"
                        />
                        <span className="font-medium text-stone-800">
                          AI-Assisted Outline / Draft (disclosed)
                        </span>
                      </label>
                      <span className="text-[11px] font-mono text-stone-500">
                        Revision SHA-256: {currentRevisionHash.slice(0, 12)}
                      </span>
                    </div>

                    <div className="flex flex-col justify-between gap-2">
                      <div className="text-xs">
                        {approvalCheck.valid && editorForm.approval ? (
                          <span className="font-semibold text-emerald-800 block">
                            Approved by {editorForm.approval.reviewerName} ·{' '}
                            {editorForm.approval.reviewedAt.split('T')[0]}
                          </span>
                        ) : (
                          <span className="font-semibold text-amber-800 block">
                            {approvalCheck.stale
                              ? 'Approval Invalidated — Content Edited'
                              : 'Pending Authorized Human Approval'}
                          </span>
                        )}
                        <span className="text-[11px] text-stone-500 block">
                          {adminUser?.email
                            ? `Signed in: ${adminUser.email}${adminUser.role ? ` (${adminUser.role})` : ''}`
                            : 'Sign in with an authorized reviewer account to approve.'}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={!hasPublishPermission}
                          onClick={handleApproveCurrentRevision}
                          title={
                            hasPublishPermission
                              ? 'Sign off current revision hash'
                              : 'Requires administrator or publishing-enabled editor permission'
                          }
                          className="px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-800 hover:bg-emerald-900 disabled:bg-stone-300 disabled:cursor-not-allowed text-white cursor-pointer"
                        >
                          Approve Current Revision
                        </button>
                        {editorForm.humanReviewed && (
                          <button
                            type="button"
                            onClick={handleRevokeApproval}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white border border-stone-300 text-stone-700 hover:border-rose-600 cursor-pointer"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Previous Slugs + Canonical */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Previous Slugs (for .htaccess 301 rules, comma-separated)
                      </label>
                      <input
                        type="text"
                        value={(editorForm.previousSlugs || []).join(', ')}
                        onChange={e =>
                          setEditorForm({
                            ...editorForm,
                            previousSlugs: e.target.value
                              .split(',')
                              .map(s => s.trim())
                              .filter(Boolean)
                          })
                        }
                        placeholder="old-article-slug"
                        className="w-full px-3 py-2 font-mono bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Focus Topic &amp; Target Keywords
                      </label>
                      <input
                        type="text"
                        value={(editorForm.targetKeywords || []).join(', ')}
                        onChange={e => {
                          const kws = e.target.value
                            .split(',')
                            .map(s => s.trim())
                            .filter(Boolean);
                          setEditorForm({
                            ...editorForm,
                            targetKeywords: kws,
                            focusTopic: kws[0] || ''
                          });
                        }}
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between mb-1">
                      <label className="font-semibold text-stone-700">Meta Description</label>
                      <span className="font-mono text-stone-400">
                        {(editorForm.metaDescription || '').length} / 160
                      </span>
                    </div>
                    <textarea
                      rows={2}
                      value={editorForm.metaDescription || ''}
                      onChange={e =>
                        setEditorForm({ ...editorForm, metaDescription: e.target.value })
                      }
                      className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">Summary Deck</label>
                    <textarea
                      rows={2}
                      value={editorForm.summary || ''}
                      onChange={e => setEditorForm({ ...editorForm, summary: e.target.value })}
                      className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                    />
                  </div>

                  <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label htmlFor="editor-featured-image" className="font-semibold text-stone-700">
                            Featured Image URL / Path
                          </label>
                          {(hasMediaUploadPermission || hasMediaManagePermission) && (
                            <div className="flex items-center gap-1.5">
                              {hasMediaUploadPermission && (
                                <label
                                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md flex items-center gap-1 cursor-pointer transition-colors ${
                                    isUploadingHeroImage
                                      ? 'bg-stone-200 text-stone-500 cursor-wait'
                                      : 'bg-blue-900 hover:bg-blue-800 text-white'
                                  }`}
                                >
                                  {isUploadingHeroImage ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Upload className="w-3 h-3" />
                                  )}
                                  <span>{isUploadingHeroImage ? 'Uploading...' : 'Upload Image'}</span>
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                                    disabled={isUploadingHeroImage}
                                    onChange={handleHeroImageFileUpload}
                                    className="hidden"
                                  />
                                </label>
                              )}
                              {hasMediaManagePermission && (
                                <button
                                  type="button"
                                  onClick={() => setIsMediaPickerOpen(prev => !prev)}
                                  className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 flex items-center gap-1 cursor-pointer"
                                >
                                  <FolderOpen className="w-3 h-3 text-blue-900" />
                                  <span>Media ({mediaImageAssets.length})</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                        <input
                          id="editor-featured-image"
                          type="text"
                          value={editorForm.featuredImage || ''}
                          placeholder="/images/articles/... or /uploads/media/... or https://eirvan.com/..."
                          onChange={e => {
                            setHeroImagePreviewBroken(false);
                            setEditorForm({ ...editorForm, featuredImage: e.target.value });
                          }}
                          className={`w-full px-3 py-2 font-mono bg-white border rounded-lg ${
                            editorForm.featuredImage && !featuredImageValidation.valid
                              ? 'border-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-200'
                              : 'border-stone-200'
                          }`}
                        />
                        {!featuredImageValidation.valid && (
                          <p className="text-[11px] text-rose-700 font-medium">
                            {featuredImageValidation.error}
                          </p>
                        )}
                        {heroUploadError && (
                          <p className="text-[11px] text-rose-700 font-medium">{heroUploadError}</p>
                        )}
                      </div>

                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label htmlFor="editor-social-image" className="font-semibold text-stone-700">
                            Social Image URL (og:image / Twitter)
                          </label>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={handleCopyFeaturedToSocial}
                              disabled={!featuredImageValidation.valid}
                              className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-white hover:bg-stone-100 disabled:opacity-50 disabled:cursor-not-allowed text-blue-900 border border-stone-200 flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Copy Featured Absolute URL</span>
                            </button>
                            {editorForm.socialImage && editorForm.socialImage.trim().length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSocialImagePreviewBroken(false);
                                  setEditorForm({ ...editorForm, socialImage: '' });
                                }}
                                className="px-2 py-1 text-[11px] font-semibold rounded-md bg-white hover:bg-stone-100 text-stone-600 border border-stone-200 cursor-pointer"
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>
                        <input
                          id="editor-social-image"
                          type="text"
                          value={editorForm.socialImage || ''}
                          placeholder="https://eirvan.com/images/articles/... (blank uses Featured Image)"
                          onChange={e => {
                            setSocialImagePreviewBroken(false);
                            setEditorForm({ ...editorForm, socialImage: e.target.value });
                          }}
                          className={`w-full px-3 py-2 font-mono bg-white border rounded-lg ${
                            editorForm.socialImage && !socialImageValidation.valid
                              ? 'border-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-200'
                              : 'border-stone-200'
                          }`}
                        />
                        {!socialImageValidation.valid ? (
                          <p className="text-[11px] text-rose-700 font-medium">
                            {socialImageValidation.error}
                          </p>
                        ) : (
                          <p className="text-[11px] text-stone-500">
                            Used for Open Graph (og:image), Twitter card, and JSON-LD schema. Changing Featured Image never silently overwrites this field.
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="editor-image-alt" className="block font-semibold text-stone-700">
                        Descriptive Alt Text
                      </label>
                      <input
                        id="editor-image-alt"
                        type="text"
                        value={editorForm.imageAlt || ''}
                        onChange={e => setEditorForm({ ...editorForm, imageAlt: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-stone-200 rounded-lg"
                      />
                    </div>

                    {imageSyncAnalysis.warningMessage && (
                      <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-start gap-2 min-w-0 flex-1">
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                          <div className="space-y-0.5">
                            <span className="font-semibold block">{imageSyncAnalysis.statusLabel}</span>
                            <p className="text-[11px] text-amber-900">{imageSyncAnalysis.warningMessage}</p>
                          </div>
                        </div>
                        {featuredImageValidation.valid && (
                          <button
                            type="button"
                            onClick={handleCopyFeaturedToSocial}
                            className="px-2.5 py-1.5 text-[11px] font-semibold bg-amber-900 hover:bg-amber-800 text-white rounded-md shrink-0 cursor-pointer"
                          >
                            Copy Featured Absolute URL
                          </button>
                        )}
                      </div>
                    )}

                    {/* Dual Live Hero & Social Image Metadata Preview */}
                    {(editorForm.featuredImage || editorForm.socialImage) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="flex items-center gap-3 p-2.5 bg-white rounded-lg border border-stone-200">
                          {featuredImageValidation.valid && !heroImagePreviewBroken ? (
                            <img
                              src={featuredImageValidation.normalized}
                              alt={editorForm.imageAlt || 'Article hero preview'}
                              onError={() => setHeroImagePreviewBroken(true)}
                              className="w-24 h-16 rounded-md object-cover bg-stone-100 shrink-0 border border-stone-200"
                            />
                          ) : (
                            <div className="w-24 h-16 rounded-md bg-stone-100 border border-stone-200 flex items-center justify-center text-[10px] font-mono text-stone-500 shrink-0 text-center px-1">
                              Preview N/A
                            </div>
                          )}
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <span className="text-[10px] font-mono uppercase text-stone-400 font-semibold block">
                              Active Hero Image
                            </span>
                            <p className="text-[11px] font-mono text-stone-700 truncate">
                              {editorForm.featuredImage || 'Not set'}
                            </p>
                            <p className="text-[11px] text-stone-500 truncate">
                              Alt: {editorForm.imageAlt || 'Not set'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 p-2.5 bg-white rounded-lg border border-stone-200">
                          {(() => {
                            const effectiveSocialPreviewSrc =
                              socialImageValidation.valid && socialImageValidation.normalized
                                ? socialImageValidation.normalized
                                : featuredImageValidation.valid
                                  ? featuredImageValidation.normalized
                                  : '';
                            const socialUsingExplicit = Boolean(editorForm.socialImage?.trim());
                            const isValidSocialPreview = socialUsingExplicit
                              ? socialImageValidation.valid
                              : featuredImageValidation.valid;

                            return (
                              <>
                                {isValidSocialPreview && effectiveSocialPreviewSrc && !socialImagePreviewBroken ? (
                                  <img
                                    src={effectiveSocialPreviewSrc}
                                    alt={editorForm.imageAlt || 'Social share image preview'}
                                    onError={() => setSocialImagePreviewBroken(true)}
                                    className="w-24 h-16 rounded-md object-cover bg-stone-100 shrink-0 border border-stone-200"
                                  />
                                ) : (
                                  <div className="w-24 h-16 rounded-md bg-stone-100 border border-stone-200 flex items-center justify-center text-[10px] font-mono text-stone-500 shrink-0 text-center px-1">
                                    Preview N/A
                                  </div>
                                )}
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="text-[10px] font-mono uppercase text-stone-400 font-semibold">
                                      Social / OG Image
                                    </span>
                                    <span
                                      className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded font-semibold ${
                                        imageSyncAnalysis.isDivergent
                                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                          : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                      }`}
                                    >
                                      {socialUsingExplicit
                                        ? imageSyncAnalysis.isDivergent
                                          ? 'Divergent'
                                          : 'Aligned'
                                        : 'Fallback'}
                                    </span>
                                  </div>
                                  <p className="text-[11px] font-mono text-stone-700 truncate">
                                    {editorForm.socialImage?.trim()
                                      ? toAbsoluteArticleImageUrl(editorForm.socialImage) || editorForm.socialImage
                                      : featuredImageValidation.valid
                                        ? `${featuredImageValidation.absoluteUrl} (fallback)`
                                        : 'Fallback unavailable'}
                                  </p>
                                  <p className="text-[11px] text-stone-500 truncate">
                                    Applies to og:image, twitter:image &amp; JSON-LD
                                  </p>
                                </div>
                              </>
                            );
                          })()}
                        </div>
                      </div>
                    )}

                    {/* Inline Media Library Picker */}
                    {isMediaPickerOpen && (
                      <div className="p-3 bg-white rounded-lg border border-blue-200 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-mono uppercase font-bold text-blue-900">
                            Select Uploaded Image from Media Library
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setIsMediaPickerOpen(false);
                                setActiveTab('media');
                              }}
                              className="text-[11px] font-semibold text-blue-900 hover:underline cursor-pointer"
                            >
                              Open Full Media Tab
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsMediaPickerOpen(false)}
                              className="text-stone-400 hover:text-stone-700 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {mediaImageAssets.length === 0 ? (
                          <p className="text-[11px] text-stone-500 py-2">
                            No uploaded images in Media Library yet. Click &ldquo;Upload Image&rdquo; above or upload images in the Media Library tab.
                          </p>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-56 overflow-y-auto pr-1">
                            {mediaImageAssets.map(img => {
                              const isSelected = editorForm.featuredImage === img.url;
                              return (
                                <button
                                  key={img.id}
                                  type="button"
                                  onClick={() => {
                                    setHeroImagePreviewBroken(false);
                                    setEditorForm(prev => ({
                                      ...prev,
                                      featuredImage: img.url,
                                      imageAlt: img.alt || prev.imageAlt
                                    }));
                                    setIsMediaPickerOpen(false);
                                    showNotification(`Selected "${img.name}" as article hero image.`);
                                  }}
                                  className={`group text-left rounded-lg border overflow-hidden cursor-pointer transition-all ${
                                    isSelected
                                      ? 'border-blue-900 ring-2 ring-blue-900/20'
                                      : 'border-stone-200 hover:border-blue-400'
                                  }`}
                                >
                                  <div className="aspect-video bg-stone-100 overflow-hidden">
                                    <img
                                      src={img.url}
                                      alt={img.alt || img.name}
                                      className="w-full h-full object-cover"
                                    />
                                  </div>
                                  <div className="px-2 py-1 text-[10px] font-mono text-stone-700 truncate bg-stone-50">
                                    {img.name}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <ArticleRichTextEditor
                    value={editorForm.contentHtml || ''}
                    onChange={(nextHtml, selectionRange, options) =>
                      applyBodyHtmlChange(nextHtml, selectionRange, options)
                    }
                    textareaRef={contentTextareaRef}
                    mode={editorViewMode}
                    onModeChange={setEditorViewMode}
                    canUndo={contentUndoStack.length > 0}
                    canRedo={contentRedoStack.length > 0}
                    onUndo={() => {
                      handleUndoBody();
                      setEditorSyncToken(prev => prev + 1);
                    }}
                    onRedo={() => {
                      handleRedoBody();
                      setEditorSyncToken(prev => prev + 1);
                    }}
                    showFindReplace={showFindReplace}
                    onToggleFindReplace={() => setShowFindReplace(v => !v)}
                    onCloseFindReplace={() => setShowFindReplace(false)}
                    onOpenFindReplace={() => setShowFindReplace(true)}
                    syncToken={editorSyncToken}
                  />

                  {/* Feature 2: Embedded Interactive Tools Builder */}
                  <InteractiveToolBuilder
                    tools={editorForm.tools || []}
                    headings={composerAvailableHeadings}
                    focusedToolId={focusedToolId}
                    onClearFocus={() => setFocusedToolId(null)}
                    onChangeTools={nextTools =>
                      setEditorForm(prev => ({ ...prev, tools: nextTools }))
                    }
                  />

                  {hasMonetizationAccess && (
                    <>
                      {/* Affiliate Product Showcases Builder */}
                      <ArticleAffiliateBuilder
                        sections={editorForm.affiliateSections || []}
                        headings={composerAvailableHeadings}
                        articleId={editorForm.id || editingArticle?.id}
                        onChangeSections={nextSections =>
                          setEditorForm(prev => ({ ...prev, affiliateSections: nextSections }))
                        }
                      />

                      {/* Sponsored Article Attribution Builder */}
                      <ArticleSponsorshipBuilder
                        sponsorship={editorForm.sponsorship}
                        onChangeSponsorship={nextSponsorship =>
                          setEditorForm(prev => ({ ...prev, sponsorship: nextSponsorship }))
                        }
                      />

                      {/* Per-Article Display Advertising Exclusions */}
                      <ArticleAdvertisingControls
                        advertising={editorForm.advertising}
                        onChange={nextAdvertising =>
                          setEditorForm(prev => ({ ...prev, advertising: nextAdvertising }))
                        }
                      />
                    </>
                  )}

                  {/* Primary Sources Builder */}
                  <div className="pt-4 border-t border-stone-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-stone-900 flex items-center gap-1.5">
                        <BookOpen className="w-4 h-4 text-blue-900" />
                        <span>Cited Primary Sources ({(editorForm.sources || []).length})</span>
                      </span>
                      <button
                        type="button"
                        onClick={handleAddSource}
                        className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 rounded-md font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Source</span>
                      </button>
                    </div>
                    {(editorForm.sources || []).map((src, i) => (
                      <div
                        key={i}
                        className="p-3 bg-stone-50 rounded-xl border border-stone-200 grid grid-cols-1 sm:grid-cols-12 gap-2"
                      >
                        <input
                          type="text"
                          placeholder="Source Title"
                          value={src.title}
                          onChange={e => handleUpdateSource(i, 'title', e.target.value)}
                          className="sm:col-span-5 px-2.5 py-1.5 bg-white border border-stone-200 rounded"
                        />
                        <input
                          type="text"
                          placeholder="Publisher"
                          value={src.publisher}
                          onChange={e => handleUpdateSource(i, 'publisher', e.target.value)}
                          className="sm:col-span-3 px-2.5 py-1.5 bg-white border border-stone-200 rounded"
                        />
                        <input
                          type="url"
                          placeholder="https://..."
                          value={src.url}
                          onChange={e => handleUpdateSource(i, 'url', e.target.value)}
                          className="sm:col-span-3 px-2.5 py-1.5 bg-white border border-stone-200 rounded font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveSource(i)}
                          className="sm:col-span-1 text-stone-500 hover:text-rose-700 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* FAQ Schema Builder */}
                  <div className="pt-4 border-t border-stone-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-stone-900">
                        Article FAQs &amp; Reader Q&amp;A ({(editorForm.faqs || []).length})
                      </span>
                      <button
                        type="button"
                        onClick={handleAddFAQ}
                        className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 rounded-md font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add FAQ</span>
                      </button>
                    </div>
                    {(editorForm.faqs || []).map((faq, i) => (
                      <div key={i} className="p-3 bg-stone-50 rounded-xl border border-stone-200 space-y-2">
                        <div className="flex justify-between">
                          <span className="font-mono text-stone-500">FAQ #{i + 1}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveFAQ(i)}
                            className="text-stone-400 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={faq.question}
                          onChange={e => handleUpdateFAQ(i, 'question', e.target.value)}
                          placeholder="Reader question..."
                          className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded"
                        />
                        <textarea
                          rows={2}
                          value={faq.answer}
                          onChange={e => handleUpdateFAQ(i, 'answer', e.target.value)}
                          placeholder="Direct answer..."
                          className="w-full px-2.5 py-1.5 bg-white border border-stone-200 rounded"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Admin-Only Private Editorial Notes (/articlePrivate) */}
                  <div className="pt-4 border-t border-stone-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-semibold text-stone-900 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-amber-800" />
                        <span>Private Editorial Notes (Admin-Only · /articlePrivate)</span>
                      </label>
                      <span className="text-[11px] font-mono text-stone-500">
                        {privateNotesStatus === 'loading'
                          ? 'Loading from /articlePrivate...'
                          : privateNotesStatus === 'loaded'
                            ? 'Synced from /articlePrivate'
                            : privateNotesStatus === 'error'
                              ? 'Load failed — existing remote notes preserved unless edited'
                              : 'Never published, indexed, or included in feeds'}
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      value={editorForm.editorialNotes || ''}
                      onChange={e => {
                        privateNotesDirtyRef.current = true;
                        const nextNotes = e.target.value;
                        setEditorForm(prev => ({ ...prev, editorialNotes: nextNotes }));
                      }}
                      placeholder="Internal source-check memos or review instructions (stored strictly in /articlePrivate/{id})..."
                      className="w-full px-3 py-2 bg-amber-50/40 border border-amber-200 rounded-lg text-xs text-stone-800"
                    />
                  </div>

                  {/* Changelog Entries */}
                  <div className="pt-4 border-t border-stone-200 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-stone-900 flex items-center gap-1.5">
                        <History className="w-4 h-4 text-stone-600" />
                        <span>Revision &amp; Correction Log</span>
                      </span>
                      <button
                        type="button"
                        onClick={handleAddChangelog}
                        className="px-2.5 py-1 bg-stone-100 hover:bg-stone-200 rounded-md font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Log Revision</span>
                      </button>
                    </div>
                    {(editorForm.changelog || []).map((entry, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={entry.date}
                          onChange={e => {
                            const next = [...(editorForm.changelog || [])];
                            next[idx] = { ...next[idx], date: e.target.value };
                            setEditorForm({ ...editorForm, changelog: next });
                          }}
                          className="w-28 px-2.5 py-1.5 font-mono bg-stone-50 border border-stone-200 rounded"
                        />
                        <input
                          type="text"
                          placeholder="Correction or update note..."
                          value={entry.note}
                          onChange={e => {
                            const next = [...(editorForm.changelog || [])];
                            next[idx] = { ...next[idx], note: e.target.value };
                            setEditorForm({ ...editorForm, changelog: next });
                          }}
                          className="flex-1 px-2.5 py-1.5 bg-stone-50 border border-stone-200 rounded"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Column: Live SEO Diagnostic, Internal Links & SERP Card */}
              <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-24">
                <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-mono uppercase tracking-wider text-stone-500 block">
                        Rule-Based Quality Check
                      </span>
                      <h3 className="text-base font-serif font-bold text-stone-900">
                        Editorial &amp; Technical SEO Checklist
                      </h3>
                    </div>
                    <div className="text-right">
                      <span className="text-3xl font-serif font-bold text-stone-900 tabular-nums">
                        {currentAudit.score}
                      </span>
                      <span className="text-xs text-stone-500">/100</span>
                      <div className="text-xs font-bold text-emerald-700">
                        Grade {currentAudit.grade}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5 pt-2 border-t border-stone-100">
                    {currentAudit.checks.map(chk => (
                      <div key={chk.id} className="text-xs flex items-start gap-2">
                        <div className="shrink-0 mt-0.5">
                          {chk.status === 'pass' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />}
                          {chk.status === 'warn' && <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />}
                          {chk.status === 'fail' && <AlertTriangle className="w-3.5 h-3.5 text-rose-700" />}
                        </div>
                        <div>
                          <span className="font-semibold text-stone-800 block">{chk.label}</span>
                          <p className="text-[11px] text-stone-500">{chk.description}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Contextual Internal Link Scanner */}
                <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-stone-500 font-semibold">
                    <Link2 className="w-3.5 h-3.5 text-blue-900" />
                    <span>Internal Link Scanner &amp; Quick Insert</span>
                  </div>
                  <p className="text-[11px] text-stone-500">
                    Link to relevant published dispatches to avoid orphan URLs:
                  </p>
                  <div className="space-y-2">
                    {internalLinkSuggestions.map(({ article: rel }) => {
                      const snippet = `<a href="/articles/${rel.slug}">${rel.title}</a>`;
                      const isRelated = (editorForm.relatedArticleIds || []).includes(rel.id);
                      return (
                        <div
                          key={rel.id}
                          className="p-2.5 rounded-lg bg-stone-50 border border-stone-200 text-xs space-y-1.5"
                        >
                          <div className="font-medium text-stone-900 line-clamp-1">{rel.title}</div>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono text-stone-500 truncate">
                              /articles/{rel.slug}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  const next = isRelated
                                    ? (editorForm.relatedArticleIds || []).filter(id => id !== rel.id)
                                    : [...(editorForm.relatedArticleIds || []), rel.id];
                                  setEditorForm({ ...editorForm, relatedArticleIds: next });
                                }}
                                className={`px-2 py-0.5 rounded border font-medium cursor-pointer ${
                                  isRelated
                                    ? 'bg-blue-900 text-white border-blue-900'
                                    : 'bg-white text-stone-700 border-stone-200'
                                }`}
                              >
                                {isRelated ? 'Linked' : 'Pin Related'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(snippet);
                                  showNotification('Copied HTML internal link snippet.');
                                }}
                                className="px-2 py-0.5 rounded bg-white border border-stone-200 text-stone-700 hover:border-blue-900 cursor-pointer"
                              >
                                Copy &lt;a&gt;
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Live SERP Preview */}
                <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3">
                  <span className="text-xs font-mono uppercase tracking-wider text-stone-500 block">
                    Google SERP Snippet Preview
                  </span>
                  <div className="p-4 bg-[#FAF9F6] rounded-xl border border-stone-200 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs text-stone-600">
                      <img
                        src="/images/brand/eirvan-icon-192.webp"
                        alt="EIRVAN"
                        width={16}
                        height={16}
                        className="w-4 h-4 rounded-full object-cover"
                      />
                      <span className="font-medium text-stone-900">EIRVAN</span>
                      <span className="text-[11px] text-stone-500 truncate">
                        › articles › {editorForm.slug || 'slug'}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-[#1a0dab] line-clamp-2 leading-snug">
                      {editorForm.metaTitle || editorForm.title || 'Article Headline'}
                    </div>
                    <p className="text-xs text-[#4d5156] line-clamp-2 leading-relaxed">
                      {editorForm.metaDescription || editorForm.summary || 'Meta description snippet...'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2B: DEDICATED INTERACTIVE TOOLS DIRECTORY */}
          {activeTab === 'tools' && (
            <div className="bg-white rounded-2xl border border-stone-200 p-6 space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-stone-200">
                <div>
                  <div className="flex items-center gap-2 text-xs text-emerald-800 font-mono uppercase font-bold">
                    <Wrench className="w-4 h-4" />
                    <span>Interactive Tools Directory</span>
                  </div>
                  <h2 className="text-xl font-serif font-bold text-stone-900 mt-1">
                    Embedded Article Tools ({allInteractiveToolEntries.length})
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Lists only articles that contain interactive HTML/CSS/JS tools. Edit code, preview isolated sandboxes, toggle visibility, or remove tools.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      value={toolSearchFilter}
                      onChange={e => {
                        setToolSearchFilter(e.target.value);
                        setToolPage(1);
                      }}
                      placeholder="Search tool or article..."
                      className="pl-9 pr-3 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg w-52"
                    />
                  </div>

                  <select
                    aria-label="Filter by article publication status"
                    value={toolArticleStatusFilter}
                    onChange={e => {
                      setToolArticleStatusFilter(e.target.value as ArticleStatus | 'all');
                      setToolPage(1);
                    }}
                    className="px-2.5 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg text-stone-700 cursor-pointer"
                  >
                    <option value="all">All Article Statuses</option>
                    {ALL_STATUSES.map(st => (
                      <option key={st} value={st}>
                        Article: {st.replace('_', ' ')}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by tool status"
                    value={toolEnabledFilter}
                    onChange={e => {
                      setToolEnabledFilter(e.target.value as 'all' | 'enabled' | 'disabled');
                      setToolPage(1);
                    }}
                    className="px-2.5 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg text-stone-700 cursor-pointer"
                  >
                    <option value="all">All Tool States</option>
                    <option value="enabled">Enabled Only</option>
                    <option value="disabled">Disabled Only</option>
                  </select>
                </div>
              </div>

              {toolActionError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium">
                    <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
                    {toolActionError}
                  </span>
                  <button
                    type="button"
                    onClick={() => setToolActionError(null)}
                    className="text-rose-700 hover:text-rose-950 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {filteredToolEntries.length === 0 ? (
                <div className="py-12 text-center space-y-3 bg-stone-50 rounded-xl border border-dashed border-stone-200">
                  <Wrench className="w-8 h-8 text-stone-400 mx-auto" />
                  <div className="text-sm font-semibold text-stone-800">
                    {allInteractiveToolEntries.length === 0
                      ? 'No interactive tools created yet'
                      : 'No interactive tools match your active filters'}
                  </div>
                  <p className="text-xs text-stone-500 max-w-md mx-auto">
                    {allInteractiveToolEntries.length === 0
                      ? 'Open any article in Story Composer and click "Add Interactive Tool" to embed calculators or interactive widgets.'
                      : 'Try clearing the search query or changing the article/tool status filters.'}
                  </p>
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-stone-200 text-stone-500 uppercase font-mono tracking-wider">
                          <th className="py-3 px-4">Interactive Tool</th>
                          <th className="py-3 px-4">Associated Article</th>
                          <th className="py-3 px-4">Tool Status</th>
                          <th className="py-3 px-4">Article Status</th>
                          <th className="py-3 px-4">Last Updated</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {paginatedToolEntries.map(({ key, article, tool }) => {
                          const isBusy = toolActionBusyKey === key;
                          const updatedLabel = (tool.updatedAt || article.updatedAt || '').slice(0, 10) || '—';
                          return (
                            <tr key={key} className="hover:bg-stone-50">
                              <td className="py-3.5 px-4 max-w-xs">
                                <span className="font-semibold text-stone-900 block line-clamp-1">
                                  {tool.title}
                                </span>
                                <span className="text-[11px] text-stone-500 block line-clamp-1">
                                  {TOOL_POSITION_LABELS[tool.position]}
                                  {tool.position === 'after-heading' && tool.headingId ? ` (#${tool.headingId})` : ''}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 max-w-xs">
                                <span className="font-medium text-stone-800 block line-clamp-1">
                                  {article.title}
                                </span>
                                <span className="text-[11px] font-mono text-stone-500 block truncate">
                                  /articles/{article.slug}
                                </span>
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-mono uppercase font-semibold ${
                                    tool.isEnabled
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : 'bg-stone-100 text-stone-600 border-stone-200'
                                  }`}
                                >
                                  {tool.isEnabled ? 'Enabled' : 'Disabled'}
                                </span>
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded border text-[10px] font-mono uppercase font-semibold ${
                                    STATUS_BADGE_MAP[article.status] || STATUS_BADGE_MAP.draft
                                  }`}
                                >
                                  {article.status.replace('_', ' ')}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 font-mono text-stone-600 tabular-nums">
                                {updatedLabel}
                              </td>
                              <td className="py-3.5 px-4 text-right">
                                <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleEditArticle(article, tool.id)}
                                    title="Edit tool inside Story Composer"
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-stone-800 text-white rounded hover:bg-stone-700 cursor-pointer disabled:opacity-40"
                                  >
                                    <Edit3 className="w-3 h-3" /> Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPreviewingToolEntry({
                                        articleTitle: article.title,
                                        articleSlug: article.slug,
                                        tool
                                      });
                                      setPreviewingToolNonce(n => n + 1);
                                    }}
                                    title="Preview isolated tool"
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-stone-200 bg-white text-stone-700 rounded hover:bg-stone-100 cursor-pointer"
                                  >
                                    <Eye className="w-3 h-3" /> Preview
                                  </button>
                                  {article.status === 'published' && (
                                    <a
                                      href={`/articles/${encodeURIComponent(article.slug)}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      title="View published article"
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-stone-200 bg-white text-blue-900 rounded hover:bg-blue-50"
                                    >
                                      <ExternalLink className="w-3 h-3" /> View
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleToggleToolInDirectory(article, tool.id)}
                                    title={tool.isEnabled ? 'Disable tool publicly' : 'Enable tool publicly'}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-stone-200 bg-white text-stone-700 rounded hover:bg-stone-100 cursor-pointer disabled:opacity-40"
                                  >
                                    <Power className="w-3 h-3" />
                                    {tool.isEnabled ? 'Disable' : 'Enable'}
                                  </button>
                                  {confirmRemoveToolKey === key ? (
                                    <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded px-1.5 py-0.5">
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleRemoveToolInDirectory(article, tool.id)}
                                        className="text-[11px] font-bold text-rose-700 hover:underline cursor-pointer"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmRemoveToolKey(null)}
                                        className="text-[11px] text-stone-500 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => setConfirmRemoveToolKey(key)}
                                      title="Remove interactive tool from article"
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-rose-700 border border-rose-200 rounded hover:bg-rose-50 cursor-pointer disabled:opacity-40"
                                    >
                                      <Trash2 className="w-3 h-3" /> Remove
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  {totalToolPages > 1 && (
                    <div className="flex items-center justify-between pt-3 border-t border-stone-200 text-xs text-stone-600">
                      <span>
                        Showing {(safeToolPage - 1) * TOOLS_PAGE_SIZE + 1}–
                        {Math.min(safeToolPage * TOOLS_PAGE_SIZE, filteredToolEntries.length)} of{' '}
                        {filteredToolEntries.length} tools
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={safeToolPage <= 1}
                          onClick={() => setToolPage(p => Math.max(1, p - 1))}
                          className="px-3 py-1.5 rounded border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                        >
                          Previous
                        </button>
                        <span className="font-mono font-semibold">
                          Page {safeToolPage} / {totalToolPages}
                        </span>
                        <button
                          type="button"
                          disabled={safeToolPage >= totalToolPages}
                          onClick={() => setToolPage(p => Math.min(totalToolPages, p + 1))}
                          className="px-3 py-1.5 rounded border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* Sandboxed Preview Modal */}
              {previewingToolEntry && (
                <div
                  className="fixed inset-0 z-50 bg-stone-950/70 p-4 sm:p-6 flex items-center justify-center overflow-y-auto"
                  role="dialog"
                  aria-modal="true"
                  aria-label={`Preview ${previewingToolEntry.tool.title}`}
                >
                  <div className="w-full max-w-3xl bg-white rounded-2xl border border-stone-200 shadow-2xl overflow-hidden my-auto">
                    <div className="px-5 py-3.5 bg-stone-50 border-b border-stone-200 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-mono text-stone-500 truncate">
                          Article: {previewingToolEntry.articleTitle} (/articles/{previewingToolEntry.articleSlug})
                        </div>
                        <div className="text-sm font-bold text-stone-900 truncate">
                          Sandboxed Preview — {previewingToolEntry.tool.title}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewingToolEntry(null)}
                        aria-label="Close tool preview"
                        className="p-1.5 text-stone-500 hover:text-stone-900 rounded-lg hover:bg-stone-200 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="p-5 max-h-[80vh] overflow-y-auto">
                      <InteractiveToolFrame
                        tool={previewingToolEntry.tool}
                        previewMode={true}
                        refreshNonce={previewingToolNonce}
                        onRefresh={() => setPreviewingToolNonce(n => n + 1)}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2A: CATEGORIES & TOPIC CLUSTERS */}
          {activeTab === 'categories' && (
            <div className="space-y-6">
              <div className="p-6 rounded-2xl bg-stone-900 text-white flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-blue-300 font-mono uppercase font-bold">
                    <Layers className="w-4 h-4" />
                    <span>Editorial Taxonomy · Firestore /categories</span>
                  </div>
                  <h2 className="text-xl font-serif font-bold">
                    Categories &amp; Topic Clusters ({activeCategories.length} Hubs)
                  </h2>
                  <p className="text-xs text-stone-300 max-w-2xl leading-relaxed">
                    Add, edit, or remove publication categories and their nested topic clusters. Changes sync immediately to Story Composer, site navigation, homepage cluster shelves, and static build routes.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleStartNewCategory}
                    className="px-4 py-2.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Category</span>
                  </button>

                  {canDeleteCatAuth && (
                    confirmResetCategories ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isSavingCategory}
                          onClick={() => void handleResetCategoriesToDefaults()}
                          className="px-3 py-2.5 text-xs font-semibold bg-rose-700 hover:bg-rose-600 text-white rounded-lg cursor-pointer"
                        >
                          Confirm Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmResetCategories(false)}
                          className="px-3 py-2.5 text-xs bg-white/10 text-white rounded-lg cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmResetCategories(true)}
                        className="px-3.5 py-2.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-lg flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restore Defaults</span>
                      </button>
                    )
                  )}
                </div>
              </div>

              {categoryError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                  <span className="flex-1">{categoryError}</span>
                  <button
                    type="button"
                    onClick={() => setCategoryError(null)}
                    className="text-rose-700 hover:text-rose-900 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Create / Edit Category Hub Form */}
              {isCategoryFormOpen && (
                <div className="bg-white rounded-2xl border border-blue-200 p-6 space-y-5 shadow-xs">
                  <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                    <div>
                      <span className="text-[11px] font-mono uppercase text-blue-900 font-bold block">
                        {editingCategoryId ? 'Edit Category Hub' : 'New Category Hub'}
                      </span>
                      <h3 className="text-lg font-serif font-bold text-stone-900">
                        {editingCategoryId
                          ? `Editing "${categoryForm.name || 'Category'}"`
                          : 'Create Category & Topic Clusters'}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCategoryFormOpen(false);
                        setEditingCategoryId(null);
                      }}
                      className="p-1.5 text-stone-400 hover:text-stone-700 rounded-lg cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Category Name *
                      </label>
                      <input
                        type="text"
                        value={categoryForm.name}
                        onChange={e => {
                          const nextName = e.target.value;
                          setCategoryForm(prev => ({
                            ...prev,
                            name: nextName,
                            slug: editingCategoryId ? prev.slug : slugifyCategorySlug(nextName),
                            shortLabel: prev.shortLabel || nextName
                          }));
                        }}
                        placeholder="e.g. Science"
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-stone-700">URL Slug *</label>
                        <button
                          type="button"
                          onClick={() =>
                            setCategoryForm(prev => ({
                              ...prev,
                              slug: slugifyCategorySlug(prev.name)
                            }))
                          }
                          className="text-[11px] text-blue-900 hover:underline font-medium cursor-pointer"
                        >
                          Auto-slug
                        </button>
                      </div>
                      <input
                        type="text"
                        value={categoryForm.slug}
                        onChange={e =>
                          setCategoryForm(prev => ({
                            ...prev,
                            slug: slugifyCategorySlug(e.target.value)
                          }))
                        }
                        placeholder="science"
                        className="w-full px-3 py-2 font-mono bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block font-semibold text-stone-700 mb-1">
                          Nav Label
                        </label>
                        <input
                          type="text"
                          value={categoryForm.shortLabel}
                          onChange={e =>
                            setCategoryForm(prev => ({ ...prev, shortLabel: e.target.value }))
                          }
                          placeholder="Science"
                          className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-stone-700 mb-1">
                          Order
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          value={categoryForm.order}
                          onChange={e =>
                            setCategoryForm(prev => ({
                              ...prev,
                              order: Number(e.target.value) || 0
                            }))
                          }
                          className="w-full px-3 py-2 font-mono bg-stone-50 border border-stone-200 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Section Kicker
                      </label>
                      <input
                        type="text"
                        value={categoryForm.kicker}
                        onChange={e =>
                          setCategoryForm(prev => ({ ...prev, kicker: e.target.value }))
                        }
                        placeholder="Physics · Climate · Discovery"
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Hub Headline
                      </label>
                      <input
                        type="text"
                        value={categoryForm.headline}
                        onChange={e =>
                          setCategoryForm(prev => ({ ...prev, headline: e.target.value }))
                        }
                        placeholder="Empirical Sciences & Lab Briefings"
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Pillar Topic
                      </label>
                      <input
                        type="text"
                        value={categoryForm.pillarTopic}
                        onChange={e =>
                          setCategoryForm(prev => ({ ...prev, pillarTopic: e.target.value }))
                        }
                        placeholder="Foundational Science"
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Hub Description
                      </label>
                      <textarea
                        rows={2}
                        value={categoryForm.description}
                        onChange={e =>
                          setCategoryForm(prev => ({ ...prev, description: e.target.value }))
                        }
                        placeholder="Concise editorial scope for the category landing page..."
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                    <div className="space-y-2">
                      <div>
                        <label className="block font-semibold text-stone-700 mb-1">
                          SEO Meta Title
                        </label>
                        <input
                          type="text"
                          value={categoryForm.metaTitle}
                          onChange={e =>
                            setCategoryForm(prev => ({ ...prev, metaTitle: e.target.value }))
                          }
                          placeholder="Leave blank to auto-derive from Name + Headline"
                          className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-stone-700 mb-1">
                          SEO Meta Description
                        </label>
                        <input
                          type="text"
                          value={categoryForm.metaDescription}
                          onChange={e =>
                            setCategoryForm(prev => ({
                              ...prev,
                              metaDescription: e.target.value
                            }))
                          }
                          placeholder="Leave blank to inherit Hub Description"
                          className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Form Topic Clusters */}
                  <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-stone-900 flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-blue-900" />
                        <span>Topic Clusters ({categoryForm.clusters.length} / 30)</span>
                      </span>
                      <span className="text-[11px] text-stone-500">
                        Minimum 1 cluster required per category hub
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {categoryForm.clusters.map(cl => (
                        <span
                          key={cl}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-stone-200 text-stone-800 font-medium"
                        >
                          <span>{cl}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveFormCluster(cl)}
                            title={
                              categoryForm.clusters.length <= 1
                                ? 'At least 1 cluster is required'
                                : `Remove ${cl}`
                            }
                            className="text-stone-400 hover:text-rose-700 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 max-w-md">
                      <input
                        type="text"
                        value={categoryFormClusterInput}
                        onChange={e => setCategoryFormClusterInput(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddFormCluster();
                          }
                        }}
                        placeholder="Add topic cluster name..."
                        className="flex-1 px-3 py-1.5 bg-white border border-stone-200 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={handleAddFormCluster}
                        className="px-3 py-1.5 bg-stone-900 hover:bg-blue-900 text-white font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Cluster</span>
                      </button>
                    </div>
                  </div>

                  {/* Category FAQs */}
                  <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-stone-900">
                        Category Hub FAQs ({categoryForm.faqs.length} / 20)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCategoryForm(prev => ({
                            ...prev,
                            faqs: [...prev.faqs, { question: '', answer: '' }]
                          }))
                        }
                        className="px-2.5 py-1 bg-white border border-stone-200 hover:bg-stone-100 rounded-md font-medium flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add FAQ</span>
                      </button>
                    </div>
                    {categoryForm.faqs.map((faq, idx) => (
                      <div key={idx} className="p-3 bg-white rounded-lg border border-stone-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-stone-400">FAQ #{idx + 1}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setCategoryForm(prev => ({
                                ...prev,
                                faqs: prev.faqs.filter((_, i) => i !== idx)
                              }))
                            }
                            className="text-stone-400 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={faq.question}
                          onChange={e =>
                            setCategoryForm(prev => ({
                              ...prev,
                              faqs: prev.faqs.map((item, i) =>
                                i === idx ? { ...item, question: e.target.value } : item
                              )
                            }))
                          }
                          placeholder="Question..."
                          className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-200 rounded"
                        />
                        <textarea
                          rows={2}
                          value={faq.answer}
                          onChange={e =>
                            setCategoryForm(prev => ({
                              ...prev,
                              faqs: prev.faqs.map((item, i) =>
                                i === idx ? { ...item, answer: e.target.value } : item
                              )
                            }))
                          }
                          placeholder="Answer..."
                          className="w-full px-2.5 py-1.5 bg-stone-50 border border-stone-200 rounded"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-stone-100">
                    <button
                      type="button"
                      onClick={() => {
                        setIsCategoryFormOpen(false);
                        setEditingCategoryId(null);
                      }}
                      className="px-4 py-2 text-xs font-medium bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isSavingCategory}
                      onClick={() => void handleSaveCategoryForm()}
                      className="px-5 py-2 text-xs font-semibold bg-blue-900 hover:bg-blue-800 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
                    >
                      {isSavingCategory ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>{editingCategoryId ? 'Save Category Changes' : 'Create Category'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Categories & Topic Clusters Directory */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {activeCategories.map((hub, idx) => {
                  const totalInCat = articles.filter(
                    a => normalizeCategoryName(a.category).toLowerCase() === hub.name.toLowerCase()
                  ).length;
                  const pubInCat = articles.filter(
                    a =>
                      a.status === 'published' &&
                      normalizeCategoryName(a.category).toLowerCase() === hub.name.toLowerCase()
                  ).length;
                  const isConfirmDelete = confirmDeleteCategoryId === hub.id;

                  return (
                    <div
                      key={hub.id}
                      className="bg-white rounded-2xl border border-stone-200 p-5 flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-[11px] font-mono text-stone-500">
                              <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                                #{(hub.order ?? idx) + 1}
                              </span>
                              <span className="truncate">/category/{hub.slug}</span>
                              <span>·</span>
                              <span>
                                {pubInCat} pub / {totalInCat} total
                              </span>
                            </div>
                            <h3 className="text-lg font-serif font-bold text-stone-900 mt-1">
                              {hub.name}
                            </h3>
                            <p className="text-[11px] font-mono text-blue-900 font-semibold">
                              {hub.kicker}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleEditCategory(hub)}
                              className="px-2.5 py-1.5 text-[11px] font-semibold bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Edit</span>
                            </button>

                            {canDeleteCatAuth && (
                              isConfirmDelete ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isSavingCategory}
                                    onClick={() => void handleDeleteCategory(hub)}
                                    className="px-2.5 py-1.5 text-[11px] font-semibold bg-rose-700 hover:bg-rose-600 text-white rounded-lg cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteCategoryId(null)}
                                    className="px-2 py-1.5 text-[11px] bg-stone-100 text-stone-700 rounded-lg cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={activeCategories.length <= 1}
                                  title={
                                    activeCategories.length <= 1
                                      ? 'At least 1 category must remain active'
                                      : `Delete ${hub.name}`
                                  }
                                  onClick={() => setConfirmDeleteCategoryId(hub.id)}
                                  className={`p-1.5 rounded-lg cursor-pointer ${
                                    activeCategories.length <= 1
                                      ? 'text-stone-300 cursor-not-allowed'
                                      : 'text-stone-400 hover:text-rose-700 hover:bg-rose-50'
                                  }`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )
                            )}
                          </div>
                        </div>

                        <p className="text-xs text-stone-600 leading-relaxed line-clamp-2">
                          {hub.description}
                        </p>

                        {/* Inline Topic Clusters Quick Manager */}
                        <div className="pt-3 border-t border-stone-100 space-y-2.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-mono uppercase font-bold text-stone-500 flex items-center gap-1">
                              <Tag className="w-3 h-3 text-blue-900" />
                              <span>Topic Clusters ({hub.clusters.length})</span>
                            </span>
                            <span className="text-stone-400 font-mono">
                              {hub.faqs.length} FAQs
                            </span>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            {hub.clusters.map(cl => (
                              <span
                                key={cl}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-stone-50 border border-stone-200 text-xs text-stone-800"
                              >
                                <span>{cl}</span>
                                <button
                                  type="button"
                                  disabled={isSavingCategory || hub.clusters.length <= 1}
                                  onClick={() => void handleQuickRemoveCluster(hub, cl)}
                                  title={
                                    hub.clusters.length <= 1
                                      ? 'Keep at least 1 topic cluster'
                                      : `Remove "${cl}"`
                                  }
                                  className={`ml-0.5 ${
                                    hub.clusters.length <= 1
                                      ? 'text-stone-300 cursor-not-allowed'
                                      : 'text-stone-400 hover:text-rose-700 cursor-pointer'
                                  }`}
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </span>
                            ))}
                          </div>

                          <div className="flex items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={newClusterInputs[hub.id] || ''}
                              onChange={e =>
                                setNewClusterInputs(prev => ({
                                  ...prev,
                                  [hub.id]: e.target.value
                                }))
                              }
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleQuickAddCluster(hub);
                                }
                              }}
                              placeholder={`New ${hub.shortLabel} cluster...`}
                              className="flex-1 px-2.5 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-lg"
                            />
                            <button
                              type="button"
                              disabled={isSavingCategory || !(newClusterInputs[hub.id] || '').trim()}
                              onClick={() => void handleQuickAddCluster(hub)}
                              className="px-3 py-1.5 text-xs font-semibold bg-stone-900 hover:bg-blue-900 disabled:bg-stone-200 disabled:text-stone-400 text-white rounded-lg flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Add Cluster</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2A-2: AUTHORS & EDITORIAL MASTHEAD */}
          {activeTab === 'authors' && (
            <div className="space-y-6">
              <div className="p-6 rounded-2xl bg-stone-900 text-white flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-blue-300 font-mono uppercase font-bold">
                    <Users className="w-4 h-4" />
                    <span>Editorial Masthead · Firestore /authors</span>
                  </div>
                  <h2 className="text-xl font-serif font-bold">
                    Authors &amp; Contributors ({activeAuthors.length} Profiles)
                  </h2>
                  <p className="text-xs text-stone-300 max-w-2xl leading-relaxed">
                    Add, edit, or remove publication authors and contributing analysts. Changes sync immediately to Story Composer, the About &amp; Masthead directory, public <code className="text-amber-300">/author/:slug</code> dossier pages, sitemaps, and static builds.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleStartNewAuthor}
                    className="px-4 py-2.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Author</span>
                  </button>

                  {canDeleteCatAuth && (
                    confirmResetAuthors ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isSavingAuthor}
                          onClick={() => void handleResetAuthorsToDefaults()}
                          className="px-3 py-2.5 text-xs font-semibold bg-rose-700 hover:bg-rose-600 text-white rounded-lg cursor-pointer"
                        >
                          Confirm Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmResetAuthors(false)}
                          className="px-3 py-2.5 text-xs bg-white/10 text-white rounded-lg cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmResetAuthors(true)}
                        className="px-3.5 py-2.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-lg flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restore Defaults</span>
                      </button>
                    )
                  )}
                </div>
              </div>

              {authorError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                  <span className="flex-1">{authorError}</span>
                  <button
                    type="button"
                    onClick={() => setAuthorError(null)}
                    className="text-rose-700 hover:text-rose-900 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Create / Edit Author Profile Form */}
              {isAuthorFormOpen && (
                <div className="bg-white rounded-2xl border border-blue-200 p-6 space-y-5 shadow-xs">
                  <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                    <div>
                      <span className="text-[11px] font-mono uppercase text-blue-900 font-bold block">
                        {editingAuthorId ? 'Edit Author Profile' : 'New Masthead Author'}
                      </span>
                      <h3 className="text-lg font-serif font-bold text-stone-900">
                        {editingAuthorId
                          ? `Editing "${authorForm.name || 'Author'}"`
                          : 'Create Editorial Author Profile'}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAuthorFormOpen(false);
                        setEditingAuthorId(null);
                        setIsAuthorMediaPickerOpen(false);
                      }}
                      className="p-1.5 text-stone-400 hover:text-stone-700 rounded-lg cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Full Name *
                      </label>
                      <input
                        type="text"
                        value={authorForm.name}
                        onChange={e => {
                          const nextName = e.target.value;
                          setAuthorForm(prev => ({
                            ...prev,
                            name: nextName,
                            slug: editingAuthorId ? prev.slug : slugifyAuthorSlug(nextName)
                          }));
                        }}
                        placeholder="e.g. Dr. Nadia Patel"
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-stone-700">URL Slug *</label>
                        <button
                          type="button"
                          onClick={() =>
                            setAuthorForm(prev => ({
                              ...prev,
                              slug: slugifyAuthorSlug(prev.name)
                            }))
                          }
                          className="text-[11px] text-blue-900 hover:underline font-medium cursor-pointer"
                        >
                          Auto-slug
                        </button>
                      </div>
                      <input
                        type="text"
                        value={authorForm.slug}
                        onChange={e =>
                          setAuthorForm(prev => ({
                            ...prev,
                            slug: slugifyAuthorSlug(e.target.value)
                          }))
                        }
                        placeholder="nadia-patel"
                        className="w-full px-3 py-2 font-mono bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Display Order
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={1000}
                        value={authorForm.order}
                        onChange={e =>
                          setAuthorForm(prev => ({
                            ...prev,
                            order: Number(e.target.value) || 0
                          }))
                        }
                        className="w-full px-3 py-2 font-mono bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Role / Title *
                      </label>
                      <input
                        type="text"
                        value={authorForm.role}
                        onChange={e =>
                          setAuthorForm(prev => ({ ...prev, role: e.target.value }))
                        }
                        placeholder="Senior Research Fellow"
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Department / Desk *
                      </label>
                      <input
                        type="text"
                        value={authorForm.department}
                        onChange={e =>
                          setAuthorForm(prev => ({ ...prev, department: e.target.value }))
                        }
                        placeholder="Technology Desk"
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Institution / Affiliation
                      </label>
                      <input
                        type="text"
                        value={authorForm.institution}
                        onChange={e =>
                          setAuthorForm(prev => ({ ...prev, institution: e.target.value }))
                        }
                        placeholder="EIRVAN Publication"
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Location
                      </label>
                      <input
                        type="text"
                        value={authorForm.location}
                        onChange={e =>
                          setAuthorForm(prev => ({ ...prev, location: e.target.value }))
                        }
                        placeholder="Zurich · London"
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Education / Credentials
                      </label>
                      <input
                        type="text"
                        value={authorForm.education}
                        onChange={e =>
                          setAuthorForm(prev => ({ ...prev, education: e.target.value }))
                        }
                        placeholder="Ph.D. in Applied Physics"
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Featured Article Slug (Optional)
                      </label>
                      <input
                        type="text"
                        value={authorForm.featuredArticleSlug}
                        onChange={e =>
                          setAuthorForm(prev => ({ ...prev, featuredArticleSlug: e.target.value }))
                        }
                        placeholder="photonic-interconnects-2026"
                        className="w-full px-3 py-2 font-mono bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                  </div>

                  {/* Author Avatar Upload + URL + Media Picker */}
                  <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-semibold text-stone-700">
                        Author Portrait URL / Upload
                      </label>
                      {(hasMediaUploadPermission || hasMediaManagePermission) && (
                        <div className="flex items-center gap-1.5">
                          {hasMediaUploadPermission && (
                            <label
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md flex items-center gap-1 cursor-pointer transition-colors ${
                                isUploadingAuthorAvatar
                                  ? 'bg-stone-200 text-stone-500 cursor-wait'
                                  : 'bg-blue-900 hover:bg-blue-800 text-white'
                              }`}
                            >
                              {isUploadingAuthorAvatar ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Upload className="w-3 h-3" />
                              )}
                              <span>{isUploadingAuthorAvatar ? 'Uploading...' : 'Upload Portrait'}</span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                                disabled={isUploadingAuthorAvatar}
                                onChange={handleAuthorAvatarFileUpload}
                                className="hidden"
                              />
                            </label>
                          )}
                          {hasMediaManagePermission && (
                            <button
                              type="button"
                              onClick={() => setIsAuthorMediaPickerOpen(prev => !prev)}
                              className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 flex items-center gap-1 cursor-pointer"
                            >
                              <FolderOpen className="w-3 h-3 text-blue-900" />
                              <span>Media ({mediaImageAssets.length})</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <img
                        src={authorForm.avatar || '/images/brand/eirvan-icon-192.webp'}
                        alt={authorForm.name || 'Author preview'}
                        className="w-12 h-12 rounded-full object-cover border border-stone-200 bg-white shrink-0"
                      />
                      <input
                        type="text"
                        value={authorForm.avatar}
                        onChange={e =>
                          setAuthorForm(prev => ({ ...prev, avatar: e.target.value }))
                        }
                        placeholder="/images/authors/... or /uploads/media/... or https://..."
                        className="flex-1 px-3 py-2 font-mono bg-white border border-stone-200 rounded-lg"
                      />
                    </div>

                    {isAuthorMediaPickerOpen && (
                      <div className="p-3 bg-white rounded-lg border border-blue-200 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-mono uppercase font-bold text-blue-900">
                            Select Author Portrait from Media Library
                          </span>
                          <button
                            type="button"
                            onClick={() => setIsAuthorMediaPickerOpen(false)}
                            className="text-stone-400 hover:text-stone-700 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {mediaImageAssets.length === 0 ? (
                          <p className="text-[11px] text-stone-500 py-2">
                            No uploaded images in Media Library yet. Click &ldquo;Upload Portrait&rdquo; above.
                          </p>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto pr-1">
                            {mediaImageAssets.map(img => (
                              <button
                                key={img.id}
                                type="button"
                                onClick={() => {
                                  setAuthorForm(prev => ({ ...prev, avatar: img.url }));
                                  setIsAuthorMediaPickerOpen(false);
                                  showNotification(`Selected "${img.name}" as author portrait.`);
                                }}
                                className={`text-left rounded-lg border overflow-hidden cursor-pointer transition-all ${
                                  authorForm.avatar === img.url
                                    ? 'border-blue-900 ring-2 ring-blue-900/20'
                                    : 'border-stone-200 hover:border-blue-400'
                                }`}
                              >
                                <div className="aspect-square bg-stone-100 overflow-hidden">
                                  <img
                                    src={img.url}
                                    alt={img.alt || img.name}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                                <div className="px-2 py-1 text-[10px] font-mono text-stone-700 truncate bg-stone-50">
                                  {img.name}
                                </div>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Bios */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Short Bio (1–2 sentences for Masthead &amp; Article Cards)
                      </label>
                      <textarea
                        rows={3}
                        value={authorForm.shortBio}
                        onChange={e =>
                          setAuthorForm(prev => ({ ...prev, shortBio: e.target.value }))
                        }
                        placeholder="Covers semiconductor fabrication, optical interconnects, and..."
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-stone-700 mb-1">
                        Full Dossier Biography
                      </label>
                      <textarea
                        rows={3}
                        value={authorForm.bio}
                        onChange={e =>
                          setAuthorForm(prev => ({ ...prev, bio: e.target.value }))
                        }
                        placeholder="Full background, research experience, and editorial focus..."
                        className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                      />
                    </div>
                  </div>

                  {/* Expertise Chips */}
                  <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-stone-900 flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-blue-900" />
                        <span>Expertise Topics ({authorForm.expertise.length} / 20)</span>
                      </span>
                      <span className="text-[11px] text-stone-500">
                        Minimum 1 expertise topic required
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {authorForm.expertise.map(topic => (
                        <span
                          key={topic}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-stone-200 text-stone-800 font-medium"
                        >
                          <span>{topic}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveAuthorExpertise(topic)}
                            className="text-stone-400 hover:text-rose-700 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 max-w-md">
                      <input
                        type="text"
                        value={authorExpertiseInput}
                        onChange={e => setAuthorExpertiseInput(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddAuthorExpertise();
                          }
                        }}
                        placeholder="Add expertise topic..."
                        className="flex-1 px-3 py-1.5 bg-white border border-stone-200 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={handleAddAuthorExpertise}
                        className="px-3 py-1.5 bg-stone-900 hover:bg-blue-900 text-white font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Topic</span>
                      </button>
                    </div>
                  </div>

                  {/* Social Links & Verified */}
                  <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-stone-900">
                        Author Social &amp; Academic Profiles (Optional)
                      </span>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={authorForm.verified}
                          onChange={e =>
                            setAuthorForm(prev => ({ ...prev, verified: e.target.checked }))
                          }
                          className="rounded border-stone-300"
                        />
                        <span className="font-semibold text-emerald-800 flex items-center gap-1">
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Verified Masthead Contributor</span>
                        </span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="url"
                        value={authorForm.socialLinks.twitter}
                        onChange={e =>
                          setAuthorForm(prev => ({
                            ...prev,
                            socialLinks: { ...prev.socialLinks, twitter: e.target.value }
                          }))
                        }
                        placeholder="X / Twitter URL"
                        className="px-3 py-1.5 bg-white border border-stone-200 rounded-lg font-mono"
                      />
                      <input
                        type="url"
                        value={authorForm.socialLinks.linkedin}
                        onChange={e =>
                          setAuthorForm(prev => ({
                            ...prev,
                            socialLinks: { ...prev.socialLinks, linkedin: e.target.value }
                          }))
                        }
                        placeholder="LinkedIn URL"
                        className="px-3 py-1.5 bg-white border border-stone-200 rounded-lg font-mono"
                      />
                      <input
                        type="url"
                        value={authorForm.socialLinks.website}
                        onChange={e =>
                          setAuthorForm(prev => ({
                            ...prev,
                            socialLinks: { ...prev.socialLinks, website: e.target.value }
                          }))
                        }
                        placeholder="Personal / Author Dossier URL"
                        className="px-3 py-1.5 bg-white border border-stone-200 rounded-lg font-mono"
                      />
                      <input
                        type="url"
                        value={authorForm.socialLinks.github}
                        onChange={e =>
                          setAuthorForm(prev => ({
                            ...prev,
                            socialLinks: { ...prev.socialLinks, github: e.target.value }
                          }))
                        }
                        placeholder="GitHub URL"
                        className="px-3 py-1.5 bg-white border border-stone-200 rounded-lg font-mono"
                      />
                      <input
                        type="url"
                        value={authorForm.socialLinks.scholar}
                        onChange={e =>
                          setAuthorForm(prev => ({
                            ...prev,
                            socialLinks: { ...prev.socialLinks, scholar: e.target.value }
                          }))
                        }
                        placeholder="Google Scholar URL"
                        className="px-3 py-1.5 bg-white border border-stone-200 rounded-lg font-mono"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-stone-100">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAuthorFormOpen(false);
                        setEditingAuthorId(null);
                        setIsAuthorMediaPickerOpen(false);
                      }}
                      className="px-4 py-2 text-xs font-medium bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isSavingAuthor}
                      onClick={() => void handleSaveAuthorForm()}
                      className="px-5 py-2 text-xs font-semibold bg-blue-900 hover:bg-blue-800 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
                    >
                      {isSavingAuthor ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>{editingAuthorId ? 'Save Author Changes' : 'Create Author'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Authors Directory Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {activeAuthors.map((author, idx) => {
                  const totalAuthored = articles.filter(
                    a =>
                      a.author?.slug === author.slug ||
                      (a.author?.name || '').toLowerCase() === author.name.toLowerCase()
                  ).length;
                  const pubAuthored = articles.filter(
                    a =>
                      a.status === 'published' &&
                      (a.author?.slug === author.slug ||
                        (a.author?.name || '').toLowerCase() === author.name.toLowerCase())
                  ).length;
                  const isConfirmDelete = confirmDeleteAuthorId === author.id;

                  return (
                    <div
                      key={author.id}
                      className="bg-white rounded-2xl border border-stone-200 p-5 flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3.5 min-w-0">
                            <img
                              src={author.avatar || '/images/brand/eirvan-icon-192.webp'}
                              alt={author.name}
                              className="w-14 h-14 rounded-full object-cover border border-stone-200 bg-stone-100 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-stone-500">
                                <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                                  #{(author.order ?? idx) + 1}
                                </span>
                                <span className="truncate">/author/{author.slug}</span>
                                {author.verified && (
                                  <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                                    <UserCheck className="w-3 h-3" />
                                    <span>Verified</span>
                                  </span>
                                )}
                              </div>
                              <h3 className="text-lg font-serif font-bold text-stone-900 mt-1 truncate">
                                {author.name}
                              </h3>
                              <p className="text-xs font-medium text-blue-900 truncate">
                                {author.role}
                              </p>
                              <p className="text-[11px] font-mono text-stone-500 truncate">
                                {author.department} · {pubAuthored} pub / {totalAuthored} total
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleEditAuthor(author)}
                              className="px-2.5 py-1.5 text-[11px] font-semibold bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>Edit</span>
                            </button>

                            {canDeleteCatAuth && (
                              isConfirmDelete ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isSavingAuthor}
                                    onClick={() => void handleDeleteAuthor(author)}
                                    className="px-2.5 py-1.5 text-[11px] font-semibold bg-rose-700 hover:bg-rose-600 text-white rounded-lg cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteAuthorId(null)}
                                    className="px-2 py-1.5 text-[11px] bg-stone-100 text-stone-700 rounded-lg cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={activeAuthors.length <= 1}
                                  title={
                                    activeAuthors.length <= 1
                                      ? 'At least 1 author must remain active'
                                      : `Delete ${author.name}`
                                  }
                                  onClick={() => setConfirmDeleteAuthorId(author.id)}
                                  className={`p-1.5 rounded-lg cursor-pointer ${
                                    activeAuthors.length <= 1
                                      ? 'text-stone-300 cursor-not-allowed'
                                      : 'text-stone-400 hover:text-rose-700 hover:bg-rose-50'
                                  }`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )
                            )}
                          </div>
                        </div>

                        <p className="text-xs text-stone-600 leading-relaxed line-clamp-2">
                          {author.shortBio}
                        </p>

                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-500">
                          {author.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-stone-400" />
                              <span>{author.location}</span>
                            </span>
                          )}
                          {author.institution && (
                            <span className="inline-flex items-center gap-1">
                              <Building className="w-3 h-3 text-stone-400" />
                              <span>{author.institution}</span>
                            </span>
                          )}
                          {author.education && (
                            <span className="inline-flex items-center gap-1 truncate max-w-xs">
                              <GraduationCap className="w-3 h-3 text-stone-400 shrink-0" />
                              <span className="truncate">{author.education}</span>
                            </span>
                          )}
                        </div>

                        <div className="pt-2 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap gap-1.5">
                            {author.expertise.slice(0, 4).map(topic => (
                              <span
                                key={topic}
                                className="px-2 py-0.5 rounded bg-stone-50 border border-stone-200 text-[11px] text-stone-700"
                              >
                                {topic}
                              </span>
                            ))}
                          </div>
                          <a
                            href={`/author/${author.slug}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-semibold text-blue-900 hover:underline inline-flex items-center gap-1 shrink-0"
                          >
                            <span>View Dossier</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2B: MEDIA LIBRARY (IMAGES & VIDEOS) */}
          {activeTab === 'media' && hasMediaManagePermission && (
            <div className="space-y-6">
              <div className="p-6 rounded-2xl bg-stone-900 text-white flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-blue-300 font-mono uppercase font-bold">
                    <ImageIcon className="w-4 h-4" />
                    <span>Editorial Assets · /uploads/media &amp; Firestore /media</span>
                  </div>
                  <h2 className="text-xl font-serif font-bold">
                    Media Library ({mediaAssets.length} Assets)
                  </h2>
                  <p className="text-xs text-stone-300 max-w-2xl leading-relaxed">
                    Upload article photography (JPG, PNG, WebP, AVIF, GIF up to 15 MB) and videos (MP4, WebM, MOV, OGG up to 50 MB). Uploaded files are persisted on disk for static builds and indexed in Firestore.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <label
                    className={`px-4 py-2.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isUploadingMedia
                        ? 'bg-stone-700 text-stone-300 cursor-wait'
                        : 'bg-blue-600 hover:bg-blue-500 text-white'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Images</span>
                    <input
                      type="file"
                      multiple
                      disabled={isUploadingMedia}
                      accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
                      onChange={e => {
                        if (e.target.files) void handleUploadMediaFiles(e.target.files);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>

                  <label
                    className={`px-4 py-2.5 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isUploadingMedia
                        ? 'bg-stone-700 text-stone-300 cursor-wait'
                        : 'bg-white text-stone-900 hover:bg-stone-100'
                    }`}
                  >
                    <Film className="w-3.5 h-3.5" />
                    <span>Upload Videos</span>
                    <input
                      type="file"
                      multiple
                      disabled={isUploadingMedia}
                      accept="video/mp4,video/webm,video/quicktime,video/ogg"
                      onChange={e => {
                        if (e.target.files) void handleUploadMediaFiles(e.target.files);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => setIsAddMediaUrlOpen(prev => !prev)}
                    className="px-3.5 py-2.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add by URL</span>
                  </button>

                  {FirebaseAdminService.canSyncDiskMedia() && (
                    <button
                      type="button"
                      disabled={isSyncingDiskMedia}
                      onClick={() => void handleSyncDiskMedia(false)}
                      className="px-3.5 py-2.5 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/20 rounded-lg flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isSyncingDiskMedia ? 'animate-spin' : ''}`} />
                      <span>Sync Disk</span>
                    </button>
                  )}
                </div>
              </div>

              {isAddMediaUrlOpen && (
                <form
                  onSubmit={e => void handleAddExternalMediaUrl(e)}
                  className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3 shadow-2xs"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-mono uppercase tracking-wider font-bold text-stone-800">
                      Register External HTTPS or Local Asset URL
                    </h3>
                    <button
                      type="button"
                      onClick={() => setIsAddMediaUrlOpen(false)}
                      className="text-stone-400 hover:text-stone-700 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                    <input
                      type="text"
                      required
                      value={externalMediaUrl}
                      onChange={e => setExternalMediaUrl(e.target.value)}
                      placeholder="https://... or /images/articles/..."
                      className="md:col-span-2 px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg font-mono"
                    />
                    <input
                      type="text"
                      value={externalMediaName}
                      onChange={e => setExternalMediaName(e.target.value)}
                      placeholder="Asset title (optional)"
                      className="px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                    />
                    <select
                      value={externalMediaType}
                      onChange={e => setExternalMediaType(e.target.value === 'video' ? 'video' : 'image')}
                      className="px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                    >
                      <option value="image">Image</option>
                      <option value="video">Video</option>
                    </select>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 text-xs">
                    <input
                      type="text"
                      value={externalMediaAlt}
                      onChange={e => setExternalMediaAlt(e.target.value)}
                      placeholder="Alt text / editorial caption (optional)"
                      className="flex-1 px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg"
                    />
                    <button
                      type="submit"
                      disabled={isSavingExternalMedia}
                      className="px-4 py-2 font-semibold bg-blue-900 hover:bg-blue-800 text-white rounded-lg cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      {isSavingExternalMedia ? 'Saving...' : 'Save to Media Library'}
                    </button>
                  </div>
                </form>
              )}

              {/* Drag-and-drop upload surface */}
              <div
                onDragOver={e => {
                  e.preventDefault();
                  setIsDraggingMedia(true);
                }}
                onDragLeave={() => setIsDraggingMedia(false)}
                onDrop={e => {
                  e.preventDefault();
                  setIsDraggingMedia(false);
                  if (e.dataTransfer.files?.length) {
                    void handleUploadMediaFiles(e.dataTransfer.files);
                  }
                }}
                className={`p-5 rounded-2xl border-2 border-dashed transition-colors text-center space-y-2 ${
                  isDraggingMedia
                    ? 'border-blue-600 bg-blue-50'
                    : 'border-stone-300 bg-white hover:border-stone-400'
                }`}
              >
                {isUploadingMedia ? (
                  <div className="flex items-center justify-center gap-2 text-xs font-semibold text-blue-900">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{mediaUploadStatus || 'Uploading media...'}</span>
                  </div>
                ) : (
                  <>
                    <div className="text-xs font-semibold text-stone-800">
                      Drag &amp; drop images or videos here to upload directly to EIRVAN Media Library
                    </div>
                    <div className="text-[11px] text-stone-500 font-mono">
                      Images: JPG, PNG, WebP, AVIF, GIF (max 15 MB) · Videos: MP4, WebM, MOV, OGG (max 50 MB)
                    </div>
                  </>
                )}
              </div>

              {mediaError && (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
                  <span className="flex-1">{mediaError}</span>
                  <button
                    type="button"
                    onClick={() => setMediaError(null)}
                    className="text-rose-700 hover:text-rose-900 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Filter & Search Bar */}
              <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: `All (${mediaAssets.length})` },
                        {
                          id: 'image',
                          label: `Images (${mediaAssets.filter(m => m.mediaType === 'image').length})`
                        },
                        {
                          id: 'video',
                          label: `Videos (${mediaAssets.filter(m => m.mediaType === 'video').length})`
                        }
                      ] as const
                    ).map(tab => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setMediaFilter(tab.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                          mediaFilter === tab.id
                            ? 'bg-stone-900 text-white border-stone-900'
                            : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      placeholder="Filter filename, alt text, URL..."
                      value={mediaSearch}
                      onChange={e => setMediaSearch(e.target.value)}
                      className="pl-9 pr-4 py-2 text-xs bg-stone-50 border border-stone-200 rounded-lg w-full sm:w-64"
                    />
                  </div>
                </div>

                {filteredMedia.length === 0 ? (
                  <div className="py-12 text-center space-y-2 border border-dashed border-stone-200 rounded-xl bg-stone-50/50">
                    <ImageIcon className="w-8 h-8 text-stone-300 mx-auto" />
                    <p className="text-sm font-serif font-semibold text-stone-700">
                      {mediaAssets.length === 0
                        ? 'No uploaded images or videos yet'
                        : 'No media items match your current filter'}
                    </p>
                    <p className="text-xs text-stone-500 max-w-md mx-auto">
                      {mediaAssets.length === 0
                        ? 'Upload images or videos using the buttons above, or upload an image directly inside Story Composer.'
                        : 'Clear your search query or switch between All, Images, and Videos.'}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                    {filteredMedia.map(asset => {
                      const isVideo = asset.mediaType === 'video';
                      const isCopied = copiedMediaId === asset.id;
                      const isEditingAlt = editingMediaAltId === asset.id;
                      const isConfirmDelete = confirmDeleteMediaId === asset.id;

                      return (
                        <div
                          key={asset.id}
                          className="rounded-xl border border-stone-200 bg-white overflow-hidden flex flex-col justify-between shadow-2xs"
                        >
                          <div className="relative aspect-video bg-stone-100 border-b border-stone-200 overflow-hidden">
                            {brokenMediaIds[asset.id] ? (
                              <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-stone-100 text-stone-500 gap-1.5">
                                <AlertTriangle className="w-6 h-6 text-amber-600" />
                                <span className="text-[11px] font-semibold text-stone-700">
                                  Media file missing on current host
                                </span>
                                <span className="text-[10px] font-mono text-stone-500 break-all line-clamp-2">
                                  {asset.url}
                                </span>
                              </div>
                            ) : isVideo ? (
                              <video
                                src={asset.url}
                                controls
                                preload="metadata"
                                onError={() =>
                                  setBrokenMediaIds(prev => (prev[asset.id] ? prev : { ...prev, [asset.id]: true }))
                                }
                                className="w-full h-full object-contain bg-stone-950"
                              />
                            ) : (
                              <img
                                src={asset.url}
                                alt={asset.alt || asset.name}
                                loading="lazy"
                                onError={() =>
                                  setBrokenMediaIds(prev => (prev[asset.id] ? prev : { ...prev, [asset.id]: true }))
                                }
                                className="w-full h-full object-cover"
                              />
                            )}
                            <span
                              className={`absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold ${
                                isVideo
                                  ? 'bg-indigo-900/90 text-white'
                                  : 'bg-stone-900/85 text-white'
                              }`}
                            >
                              {isVideo ? 'VIDEO' : 'IMAGE'}
                            </span>
                            {asset.width && asset.height && (
                              <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono">
                                {asset.width}×{asset.height}
                              </span>
                            )}
                          </div>

                          <div className="p-4 space-y-3 flex-1 flex flex-col justify-between text-xs">
                            <div className="space-y-1.5">
                              <h3 className="font-semibold text-stone-900 truncate" title={asset.name}>
                                {asset.name}
                              </h3>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-stone-500">
                                <span>{asset.mimeType}</span>
                                <span>{formatMediaBytes(asset.sizeBytes)}</span>
                                <span>{new Date(asset.createdAt).toLocaleDateString()}</span>
                              </div>
                              <div className="text-[11px] font-mono text-stone-500 bg-stone-50 px-2 py-1 rounded border border-stone-200 truncate">
                                {asset.url}
                              </div>

                              {isEditingAlt ? (
                                <div className="flex items-center gap-1.5 pt-1">
                                  <input
                                    type="text"
                                    value={editingMediaAltValue}
                                    onChange={e => setEditingMediaAltValue(e.target.value)}
                                    placeholder="Alt text / caption..."
                                    className="flex-1 px-2 py-1 text-[11px] bg-white border border-blue-300 rounded"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveMediaAlt(asset)}
                                    className="px-2 py-1 text-[11px] font-semibold bg-blue-900 text-white rounded cursor-pointer"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingMediaAltId(null)}
                                    className="px-2 py-1 text-[11px] bg-stone-100 text-stone-700 rounded cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between gap-2 pt-0.5">
                                  <span className="text-[11px] text-stone-600 truncate">
                                    Alt: {asset.alt || <em className="text-stone-400">none</em>}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMediaAltId(asset.id);
                                      setEditingMediaAltValue(asset.alt || '');
                                    }}
                                    className="text-[11px] font-medium text-blue-900 hover:underline cursor-pointer shrink-0"
                                  >
                                    Edit Alt
                                  </button>
                                </div>
                              )}
                            </div>

                            <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleCopyMediaUrl(asset)}
                                  className="px-2.5 py-1.5 text-[11px] font-semibold bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-md flex items-center gap-1 cursor-pointer"
                                >
                                  {isCopied ? (
                                    <Check className="w-3 h-3 text-emerald-700" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  <span>{isCopied ? 'Copied' : 'Copy URL'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleUseMediaInStory(asset)}
                                  className="px-2.5 py-1.5 text-[11px] font-semibold bg-blue-900 hover:bg-blue-800 text-white rounded-md cursor-pointer"
                                >
                                  {isVideo ? 'Insert Video' : 'Use in Story'}
                                </button>
                              </div>

                              {hasMediaDeletePermission && (
                                isConfirmDelete ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteMedia(asset)}
                                      className="px-2 py-1 text-[11px] font-semibold bg-rose-700 hover:bg-rose-600 text-white rounded cursor-pointer"
                                    >
                                      Confirm
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteMediaId(null)}
                                      className="px-2 py-1 text-[11px] bg-stone-100 text-stone-700 rounded cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteMediaId(asset.id)}
                                    title="Delete media asset"
                                    className="p-1.5 text-stone-400 hover:text-rose-700 hover:bg-rose-50 rounded cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: SPONSOR PLACEMENTS & PROTECTED AD METRICS */}
          {activeTab === 'ads' && hasMonetizationAccess && (
            <div className="space-y-6">
              <div className="p-6 rounded-2xl bg-stone-900 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-amber-300 font-mono uppercase font-bold">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Public /adSlots &amp; Protected /adMetrics Governance</span>
                  </div>
                  <h2 className="text-xl font-serif font-bold">
                    {adSlots.some(s => s.isEnabled)
                      ? 'Sponsor Containers Active'
                      : 'Sponsor Containers Paused'}
                  </h2>
                  <p className="text-xs text-stone-300 max-w-xl leading-relaxed">
                    Toggle fixed-height static sponsor placements. Creative updates merge safely without altering any legacy metric fields.
                  </p>
                </div>

                <div className="shrink-0">
                  {adSlots.some(s => s.isEnabled) ? (
                    <button
                      type="button"
                      onClick={() => handleToggleAllAds(true)}
                      className="px-5 py-2.5 bg-rose-700 hover:bg-rose-600 text-white font-semibold text-xs rounded-lg cursor-pointer"
                    >
                      Pause All Slots
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleToggleAllAds(false)}
                      className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-600 text-white font-semibold text-xs rounded-lg cursor-pointer"
                    >
                      Enable All Slots
                    </button>
                  )}
                </div>
              </div>

              {(adMetricsStatus === 'permission-denied' ||
                adMetricsStatus === 'unavailable' ||
                adMetricsStatus === 'loading') && (
                <div className="p-4 rounded-2xl border border-amber-300 bg-amber-50 text-amber-950 flex items-start gap-3 text-xs">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold uppercase tracking-wider font-mono text-[11px]">
                      {adMetricsStatus === 'permission-denied'
                        ? 'Ad Metrics Unavailable — Firestore Rules Rollout Pending'
                        : adMetricsStatus === 'unavailable'
                          ? 'Ad Metrics Temporarily Unavailable'
                          : 'Connecting to Protected /adMetrics Collection...'}
                    </div>
                    <p className="text-amber-900 leading-relaxed">
                      {adMetricsStatus === 'permission-denied'
                        ? 'Reads to /adMetrics were denied by active Firestore security rules. Numeric counters are suppressed rather than displaying false zeros.'
                        : adMetricsStatus === 'unavailable'
                          ? 'Unable to retrieve protected /adMetrics documents right now. Counters are marked unavailable rather than displaying zero.'
                          : 'Fetching private advertising counters from Firestore...'}
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {adSlots.map(slot => {
                  const slotStatus =
                    slot.metricsStatus ??
                    (adMetricsStatus === 'ready'
                      ? slot.impressions !== undefined || slot.clicks !== undefined
                        ? 'available'
                        : 'missing'
                      : adMetricsStatus);
                  const isMigratedAvailable = slotStatus === 'available';
                  const hasImpressions = isMigratedAvailable && typeof slot.impressions === 'number';
                  const hasClicks = isMigratedAvailable && typeof slot.clicks === 'number';
                  const hasActualRevenue = isMigratedAvailable && typeof slot.revenue === 'number';
                  const hasEstimatedRevenue =
                    isMigratedAvailable &&
                    !hasActualRevenue &&
                    slot.revenueEstimateStatus === 'estimated' &&
                    typeof slot.estimatedRevenue === 'number';
                  const unavailableLabel =
                    slotStatus === 'permission-denied'
                      ? 'Unavailable (Denied)'
                      : slotStatus === 'unavailable'
                        ? 'Unavailable'
                        : slotStatus === 'loading'
                          ? 'Loading...'
                          : 'Not Migrated';

                  return (
                    <div
                      key={slot.id}
                      className="p-5 rounded-2xl bg-white border border-stone-200 flex flex-col justify-between space-y-4"
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[10px] font-mono uppercase tracking-wider text-stone-500 font-semibold">
                            {slot.type} ({slot.dimensions})
                          </span>
                          <button
                            type="button"
                            onClick={() => handleToggleAdSlot(slot.id)}
                            title="Toggle slot active status"
                            className={`text-xs px-2 py-0.5 rounded font-mono uppercase cursor-pointer ${
                              slot.isEnabled
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-stone-200 text-stone-600'
                            }`}
                          >
                            {slot.isEnabled ? 'Active' : 'Disabled'}
                          </button>
                        </div>

                        <h3 className="text-base font-semibold text-stone-900">{slot.name}</h3>
                        <p className="text-xs text-stone-500 mt-1">{slot.headline}</p>

                        <div className="mt-4 pt-3 border-t border-stone-100 grid grid-cols-3 gap-2 text-xs font-mono">
                          <div>
                            <span className="text-[10px] text-stone-400 block uppercase">
                              Impressions
                            </span>
                            {!isMigratedAvailable ? (
                              <span className="font-medium text-amber-700 text-[11px]">
                                {unavailableLabel}
                              </span>
                            ) : hasImpressions ? (
                              <span className="font-semibold text-stone-900 tabular-nums">
                                {(slot.impressions as number).toLocaleString()}
                              </span>
                            ) : (
                              <span className="font-medium text-stone-400 text-[11px]">Missing</span>
                            )}
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-400 block uppercase">Clicks</span>
                            {!isMigratedAvailable ? (
                              <span className="font-medium text-amber-700 text-[11px]">
                                {unavailableLabel}
                              </span>
                            ) : hasClicks ? (
                              <span className="font-semibold text-stone-900 tabular-nums">
                                {(slot.clicks as number).toLocaleString()}
                              </span>
                            ) : (
                              <span className="font-medium text-stone-400 text-[11px]">Missing</span>
                            )}
                          </div>
                          <div>
                            <span className="text-[10px] text-stone-400 block uppercase">
                              Revenue
                            </span>
                            {!isMigratedAvailable ? (
                              <span className="font-medium text-amber-700 text-[11px]">
                                {unavailableLabel}
                              </span>
                            ) : hasActualRevenue ? (
                              <span className="font-semibold text-emerald-700 tabular-nums">
                                ${(slot.revenue as number).toFixed(2)} (Actual)
                              </span>
                            ) : hasEstimatedRevenue ? (
                              <span className="font-medium text-blue-800 tabular-nums">
                                ~${(slot.estimatedRevenue as number).toFixed(2)} (Est.)
                              </span>
                            ) : (
                              <span className="font-medium text-stone-400 text-[11px]">Missing</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="text-[11px] text-stone-500 font-mono">
                        {!isMigratedAvailable
                          ? `Metrics Status: ${unavailableLabel}`
                          : hasImpressions && hasClicks
                            ? `CTR: ${(slot.impressions as number) > 0 ? (((slot.clicks as number) / (slot.impressions as number)) * 100).toFixed(2) : '0.00'}%`
                            : 'CTR: Missing Counter Data'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB: DIGITAL PRODUCTS SYSTEM */}
          {activeTab === 'digital-products' && hasMonetizationAccess && (
            <DigitalProductsManager
              currentAdminEmail={adminEmail}
              categories={activeCategories}
              mediaAssets={mediaAssets}
              onMediaUploaded={asset => appendOrReplaceMediaInState([asset])}
              onNotify={showNotification}
            />
          )}

          {/* TAB: AFFILIATE MARKETING SYSTEM */}
          {activeTab === 'affiliates' && hasMonetizationAccess && (
            <AffiliateManager
              articles={articles}
              categories={activeCategories}
              mediaAssets={mediaAssets}
              onMediaUploaded={asset => appendOrReplaceMediaInState([asset])}
              onNotify={showNotification}
            />
          )}

          {/* TAB: SPONSORSHIPS & PAID PROMOTIONS SYSTEM */}
          {activeTab === 'sponsorships' && hasMonetizationAccess && (
            <SponsorshipManager
              articles={articles}
              categories={activeCategories}
              mediaAssets={mediaAssets}
              onMediaUploaded={asset => appendOrReplaceMediaInState([asset])}
              onNotify={showNotification}
            />
          )}

          {/* TAB: DISPLAY ADVERTISING SYSTEM (PHASE 4) */}
          {activeTab === 'display-ads' && hasMonetizationAccess && (
            <AdvertisingManager
              articles={articles}
              categories={activeCategories}
              onNotify={showNotification}
            />
          )}

          {/* TAB: COMMUNITY & READERS (PHASE 5) */}
          {activeTab === 'community' && hasCommunityModeration && adminUser && (
            <CommunityManager adminUser={adminUser} onNotify={showNotification} />
          )}

          {/* TAB 4: LOCAL SESSION TELEMETRY */}
          {activeTab === 'analytics' && hasAnalyticsAccess && (
            <div className="space-y-6">
              <div className="p-6 rounded-2xl bg-stone-900 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="text-xs font-mono uppercase text-stone-300 font-semibold block">
                    Transparent Measurement Scope
                  </span>
                  <h2 className="text-xl font-serif font-bold">
                    Local Session Telemetry &amp; Optional GA4 / GSC Configuration
                  </h2>
                  <p className="text-xs text-stone-300 max-w-2xl leading-relaxed">
                    Counters below track browser reading activity in this workspace only. Production search impressions and clicks require Google Search Console verification, and global visitor analytics activate only when <code className="text-amber-300">VITE_GA_MEASUREMENT_ID</code> is configured at build time.
                  </p>
                </div>

                {confirmResetTelemetry ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        StorageService.resetTelemetryToZero();
                        setConfirmResetTelemetry(false);
                        onRefreshData();
                        showNotification('Local session telemetry cleared to zero.');
                      }}
                      className="px-4 py-2 bg-rose-700 hover:bg-rose-600 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Confirm Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetTelemetry(false)}
                      className="px-3 py-2 bg-white/10 text-white text-xs rounded-lg cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmResetTelemetry(true)}
                    className="px-4 py-2.5 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-lg border border-white/20 flex items-center gap-2 cursor-pointer shrink-0"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Clear Session Counters</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="p-6 rounded-2xl bg-white border border-stone-200 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-serif font-bold text-base text-stone-900">
                      External Search Console &amp; GA4 Setup
                    </h3>
                    <span className="text-xs font-mono text-stone-500">Build Env Status</span>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    <div className="p-3 bg-stone-50 rounded-xl border border-stone-200 flex items-center justify-between">
                      <span className="font-semibold text-stone-800">Google Analytics 4 (VITE_GA_MEASUREMENT_ID)</span>
                      <span className={`font-mono font-bold ${analyticsEnv.gaConfigured ? 'text-emerald-700' : 'text-stone-500'}`}>
                        {analyticsEnv.gaConfigured ? analyticsEnv.gaMeasurementId : 'Not configured'}
                      </span>
                    </div>
                    <div className="p-3 bg-stone-50 rounded-xl border border-stone-200 flex items-center justify-between">
                      <span className="font-semibold text-stone-800">Search Console Tag (VITE_GSC_VERIFICATION_TOKEN)</span>
                      <span className={`font-mono font-bold ${analyticsEnv.gscConfigured ? 'text-emerald-700' : 'text-stone-500'}`}>
                        {analyticsEnv.gscConfigured ? 'Configured in HTML / build' : 'Not configured'}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-stone-500 leading-relaxed">
                    Add both variables to your build environment before running <code className="font-mono">npm run build</code> to inject GA4 pageview tracking and the Search Console ownership meta tag across every prerendered static HTML page.
                  </p>
                </div>

                <div className="p-6 rounded-2xl bg-white border border-stone-200 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-serif font-bold text-base text-stone-900">
                      Local Reader Scroll Depth Funnel
                    </h3>
                    <span className="text-xs font-mono text-stone-500">Local Telemetry</span>
                  </div>

                  <div className="space-y-3 text-xs">
                    {[
                      { label: 'Reached 25%', val: analytics.scrollMilestones.milestone25 },
                      { label: 'Reached 50%', val: analytics.scrollMilestones.milestone50 },
                      { label: 'Reached 75%', val: analytics.scrollMilestones.milestone75 },
                      { label: 'Reached 100%', val: analytics.scrollMilestones.milestone100 }
                    ].map(row => (
                      <div key={row.label}>
                        <div className="flex justify-between mb-1">
                          <span className="text-stone-600">{row.label}</span>
                          <span className="font-mono font-semibold">{row.val}%</span>
                        </div>
                        <div className="w-full bg-stone-100 h-2 rounded-full overflow-hidden">
                          <div className="bg-blue-900 h-full" style={{ width: `${row.val}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: STATIC SEO ARTIFACTS & IONOS WORKFLOW */}
          {activeTab === 'technical' && hasTechnicalSeoAccess && (
            <div className="space-y-6">
              {/* Static Rebuild & IONOS Runbook */}
              <div className="p-6 rounded-2xl bg-white border border-stone-200 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-stone-100 pb-4">
                  <div>
                    <span className="text-xs font-mono uppercase tracking-wider text-blue-900 font-bold block">
                      Static-First IONOS Hosting Architecture
                    </span>
                    <h2 className="font-serif font-bold text-lg text-stone-900 mt-0.5">
                      Static Rebuild &amp; IONOS Deployment Workflow
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextFile(
                        `eirvan_backup_${Date.now()}.json`,
                        JSON.stringify(articles, null, 2),
                        'application/json'
                      )
                    }
                    className="px-3.5 py-2 text-xs font-semibold bg-stone-100 hover:bg-stone-200 rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Articles JSON</span>
                  </button>
                </div>

                <ol className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <li className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-1.5">
                    <span className="font-mono font-bold text-blue-900 block">STEP 1 · EDIT IN FIREBASE</span>
                    <p className="text-stone-600 leading-relaxed">
                      Author, peer-review, and publish articles here in Studio. Only stories with status <strong>published</strong> enter public HTML, feeds, and sitemaps.
                    </p>
                  </li>
                  <li className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-1.5">
                    <span className="font-mono font-bold text-blue-900 block">STEP 2 · RUN STATIC BUILD</span>
                    <p className="text-stone-600 leading-relaxed">
                      Execute <code className="font-mono bg-white px-1 py-0.5 rounded border border-stone-200">npm run build:seo:affected</code> after editorial updates (or <code className="font-mono bg-white px-1 py-0.5 rounded border border-stone-200">npm run build</code> for full bundle + HTML builds). Dynamic <code className="font-mono">/sitemap.xml</code>, <code className="font-mono">/rss.xml</code>, <code className="font-mono">/tools</code>, and <code className="font-mono">/store</code> query Firestore live via PHP, while prebuilt static <code className="font-mono">articles/&lt;slug&gt;/index.html</code> takes precedence on Apache until re-uploaded.
                    </p>
                  </li>
                  <li className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-1.5">
                    <span className="font-mono font-bold text-blue-900 block">STEP 3 · UPLOAD DIST/ TO IONOS</span>
                    <p className="text-stone-600 leading-relaxed">
                      Verify <code className="font-mono">npm run verify:seo</code> &amp; <code className="font-mono">npm run validate:release</code> pass, then upload updated <code className="font-mono">dist/</code> contents (preserving <code className="font-mono">uploads/</code>, <code className="font-mono">protected-products/</code>, and live <code className="font-mono">api/firebase-public-config.json</code>) to IONOS Web Hosting Plus via SFTP.
                    </p>
                  </li>
                </ol>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Rss className="w-4 h-4 text-amber-700" />
                      <div>
                        <h3 className="text-xs font-bold text-stone-900">Generated RSS 2.0 Feed</h3>
                        <p className="text-[11px] text-stone-500">
                          {articles.filter(a => isPublicIndexableArticle(a)).length} indexable published items
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => downloadTextFile('rss.xml', generatedRssPreview, 'application/rss+xml')}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-stone-100 hover:bg-stone-200 rounded cursor-pointer"
                      >
                        Download XML
                      </button>
                      <a
                        href="/rss.xml"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 text-[11px] font-semibold bg-stone-900 text-white rounded flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Open</span>
                      </a>
                    </div>
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Globe className="w-4 h-4 text-blue-900" />
                      <div>
                        <h3 className="text-xs font-bold text-stone-900">Generated XML Sitemap</h3>
                        <p className="text-[11px] text-stone-500">
                          Excludes drafts, archived, noindex &amp; /admin paths
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => downloadTextFile('sitemap.xml', generatedSitemapPreview, 'application/xml')}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-stone-100 hover:bg-stone-200 rounded cursor-pointer"
                      >
                        Download XML
                      </button>
                      <a
                        href="/sitemap.xml"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 text-[11px] font-semibold bg-stone-900 text-white rounded flex items-center gap-1"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Open</span>
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-white border border-stone-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-800">
                    Live sitemap.xml Preview (from current catalog)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(generatedSitemapPreview);
                      showNotification('Copied sitemap.xml content.');
                    }}
                    className="text-xs font-semibold text-blue-900 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy XML</span>
                  </button>
                </div>
                <pre className="p-4 bg-stone-900 text-stone-200 rounded-xl text-xs font-mono overflow-x-auto max-h-64 leading-relaxed">
                  {generatedSitemapPreview}
                </pre>
              </div>

              <div className="pt-4 border-t border-stone-200 flex justify-between items-center text-xs">
                <span className="text-stone-500">Reset local browser catalog cache (clears cached articles to public defaults):</span>
                {confirmResetSeeds ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        StorageService.resetToDefault();
                        setConfirmResetSeeds(false);
                        onRefreshData();
                        showNotification('Local browser catalog cache reset to public defaults.');
                      }}
                      className="px-3 py-1.5 bg-rose-700 text-white rounded-lg font-semibold cursor-pointer"
                    >
                      Confirm Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetSeeds(false)}
                      className="px-3 py-1.5 bg-stone-100 text-stone-700 rounded-lg cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmResetSeeds(true)}
                    className="px-3 py-1.5 text-rose-700 hover:bg-rose-50 rounded-lg flex items-center gap-1 cursor-pointer font-medium"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Local Catalog Cache</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 10: ADMIN ACCESS MANAGEMENT (SUPER ADMIN ONLY) */}
          {activeTab === 'admins' && hasAdminManagement && (
            <div className="space-y-6">
              <div className="p-6 rounded-2xl bg-white border border-stone-200 space-y-5">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-stone-100 pb-4">
                  <div>
                    <h2 className="text-base font-serif font-bold text-stone-900 flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-blue-900" />
                      <span>Admin Access &amp; Team Whitelist</span>
                    </h2>
                    <p className="text-xs text-stone-500 mt-1">
                      Grant, revoke, or audit Publisher Studio login access by verified email and immutable Firebase UID binding.
                    </p>
                  </div>
                  <div className="text-[11px] font-mono px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold shrink-0">
                    Super Admin Protected
                  </div>
                </div>

                {/* Permanent Super Admin Account */}
                <div className="space-y-2">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 font-bold block">
                    Primary Super Administrator (Permanent)
                  </span>
                  <div className="grid gap-2">
                    {SUPER_ADMIN_EMAILS.map(superEmail => (
                      <div
                        key={superEmail}
                        className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-stone-50 border border-stone-200"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-stone-900 text-white flex items-center justify-center text-xs font-bold uppercase shrink-0">
                            {superEmail[0]}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-stone-900 truncate flex items-center gap-2">
                              <span>{superEmail}</span>
                              <span className="px-2 py-0.5 text-[10px] font-mono rounded bg-emerald-100 text-emerald-800 border border-emerald-200">
                                super_admin
                              </span>
                            </div>
                            <p className="text-[11px] text-stone-500 mt-0.5">
                              Full system ownership, Firestore rules enforcement, and team access management.
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-[11px] font-medium text-stone-600">
                          <Lock className="w-3 h-3 text-stone-400" />
                          <span>Cannot be removed</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Add New Admin Form */}
                <form
                  onSubmit={handleGrantAdminAccess}
                  className="p-5 rounded-xl bg-stone-50 border border-stone-200 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-stone-900 flex items-center gap-1.5 uppercase tracking-wider font-mono">
                      <UserPlus className="w-4 h-4 text-blue-900" />
                      <span>Add Staff Member by Verified Email</span>
                    </h3>
                  </div>

                  {adminAccessError && (
                    <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                      <span>{adminAccessError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="lg:col-span-2">
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                        Email Address <span className="text-rose-600">*</span>
                      </label>
                      <div className="relative">
                        <Mail className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          value={newAdminEmail}
                          onChange={(e) => setNewAdminEmail(e.target.value)}
                          placeholder="editor@gmail.com"
                          className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                        Access Role
                      </label>
                      <select
                        value={newAdminRole}
                        onChange={(e) => {
                          const next: AdminAccessRole =
                            e.target.value === 'editor'
                              ? 'editor'
                              : e.target.value === 'admin_editor'
                                ? 'admin_editor'
                                : 'admin';
                          setNewAdminRole(next);
                          setNewAdminCanPublish(next !== 'editor');
                          setNewAdminCanManageMedia(next !== 'editor');
                        }}
                        className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                      >
                        <option value="admin">Admin (Full Editorial + Monetization + Analytics + SEO)</option>
                        <option value="admin_editor">Admin Editor (Publish Stories + Media + Categories + Authors Only)</option>
                        <option value="editor">Editor (Drafts Only by Default; Optional Publish / Media)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                        Display Name (Optional)
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={newAdminName}
                        onChange={(e) => setNewAdminName(e.target.value)}
                        placeholder="e.g. Sarah Chen"
                        className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                      />
                    </div>
                  </div>

                  {newAdminRole === 'editor' && (
                    <div className="space-y-2">
                      <label className="flex items-center gap-2 text-xs text-stone-700 bg-white border border-stone-200 rounded-lg px-3 py-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newAdminCanPublish}
                          onChange={(e) => setNewAdminCanPublish(e.target.checked)}
                          className="rounded border-stone-300"
                        />
                        <span>
                          Allow this Editor to approve and publish articles (otherwise restricted to Draft &amp; In Review)
                        </span>
                      </label>
                      <label className="flex items-center gap-2 text-xs text-stone-700 bg-white border border-stone-200 rounded-lg px-3 py-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newAdminCanManageMedia}
                          onChange={(e) => setNewAdminCanManageMedia(e.target.checked)}
                          className="rounded border-stone-300"
                        />
                        <span>
                          Allow this Editor to list and upload media assets (canManageMedia; delete stays Admin-only)
                        </span>
                      </label>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                    <div className="flex-1">
                      <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                        Internal Note (Optional)
                      </label>
                      <input
                        type="text"
                        maxLength={200}
                        value={newAdminNote}
                        onChange={(e) => setNewAdminNote(e.target.value)}
                        placeholder="e.g. Finance & Tech senior contributor"
                        className="w-full px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-900"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={isSavingAdminEmail}
                      className="px-4 py-2 bg-stone-900 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {isSavingAdminEmail ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Saving Access...</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Staff Email</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>

                {/* Invited Team Emails List */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-mono uppercase tracking-wider text-stone-500 font-bold">
                      Authorized &amp; Invited Staff ({adminEmails.length})
                    </span>
                    {adminAccessStatus === 'loading' && (
                      <span className="text-[11px] text-stone-500 flex items-center gap-1.5">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Syncing roster...</span>
                      </span>
                    )}
                  </div>

                  {adminEmails.length === 0 ? (
                    <div className="p-6 rounded-xl border border-dashed border-stone-200 text-center text-xs text-stone-500">
                      No additional staff emails have been added yet. Use the form above to grant someone access.
                    </div>
                  ) : (
                    <div className="divide-y divide-stone-100 border border-stone-200 rounded-xl overflow-hidden bg-white">
                      {adminEmails.map(entry => {
                        const isConfirming = confirmRemoveAdminEmail === entry.email;
                        const isBusyRemoving = removingAdminEmail === entry.email;
                        const isBusyStatus = statusToggleAdminEmail === entry.email;
                        const entryStatus = entry.status || (entry.uid ? 'active' : 'invited');
                        return (
                          <div
                            key={entry.email}
                            className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-stone-50/70 transition-colors"
                          >
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="w-9 h-9 rounded-full bg-blue-50 text-blue-900 border border-blue-200 flex items-center justify-center text-xs font-bold uppercase shrink-0">
                                {(entry.name || entry.email)[0]}
                              </div>
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-bold text-stone-900 truncate">
                                    {entry.email}
                                  </span>
                                  {entry.name && (
                                    <span className="text-[11px] text-stone-600 font-medium">
                                      ({entry.name})
                                    </span>
                                  )}
                                  <span
                                    className={`px-2 py-0.5 text-[10px] font-mono rounded border ${
                                      entry.role === 'editor'
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : entry.role === 'admin_editor'
                                          ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                          : 'bg-blue-50 text-blue-800 border-blue-200'
                                    }`}
                                  >
                                    {entry.role === 'editor'
                                      ? 'editor'
                                      : entry.role === 'admin_editor'
                                        ? 'admin_editor'
                                        : 'admin'}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 text-[10px] font-mono rounded border ${
                                      entryStatus === 'revoked'
                                        ? 'bg-rose-50 text-rose-800 border-rose-200'
                                        : entryStatus === 'invited'
                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    }`}
                                  >
                                    {entryStatus}
                                  </span>
                                  {entry.uid && (
                                    <span
                                      title={`Bound Firebase UID: ${entry.uid}`}
                                      className="px-2 py-0.5 text-[10px] font-mono rounded bg-stone-100 text-stone-700 border border-stone-200"
                                    >
                                      UID: {entry.uid.slice(0, 8)}...
                                    </span>
                                  )}
                                </div>
                                {entry.note && (
                                  <p className="text-[11px] text-stone-600">{entry.note}</p>
                                )}
                                <p className="text-[10px] font-mono text-stone-400">
                                  Added {entry.createdAt ? new Date(entry.createdAt).toLocaleDateString() : 'recently'}
                                  {entry.addedByEmail ? ` by ${entry.addedByEmail}` : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <select
                                aria-label={`Role for ${entry.email}`}
                                value={entry.role}
                                onChange={(e) => {
                                  const nextRole: AdminAccessRole =
                                    e.target.value === 'editor'
                                      ? 'editor'
                                      : e.target.value === 'admin_editor'
                                        ? 'admin_editor'
                                        : 'admin';
                                  handleUpdateAdminEmailRole(entry, nextRole);
                                }}
                                className="px-2.5 py-1.5 text-[11px] font-medium bg-white border border-stone-200 rounded-lg text-stone-700 cursor-pointer"
                              >
                                <option value="admin">Admin</option>
                                <option value="admin_editor">Admin Editor</option>
                                <option value="editor">Editor</option>
                              </select>

                              {entry.role === 'editor' && (
                                <>
                                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium bg-white border border-stone-200 rounded-lg text-stone-700 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(entry.canPublish)}
                                      onChange={(e) =>
                                        handleUpdateAdminEmailRole(entry, 'editor', e.target.checked, undefined)
                                      }
                                      className="rounded border-stone-300"
                                    />
                                    <span>Can Publish</span>
                                  </label>
                                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium bg-white border border-stone-200 rounded-lg text-stone-700 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(entry.canManageMedia || entry.canUploadMedia)}
                                      onChange={(e) =>
                                        handleUpdateAdminEmailRole(entry, 'editor', undefined, e.target.checked)
                                      }
                                      className="rounded border-stone-300"
                                    />
                                    <span>Can Manage Media</span>
                                  </label>
                                </>
                              )}

                              <button
                                type="button"
                                disabled={isBusyStatus}
                                onClick={() => handleToggleAdminStatus(entry)}
                                className={`px-2.5 py-1.5 text-[11px] font-semibold border rounded-lg flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                  entryStatus === 'revoked'
                                    ? 'text-emerald-700 hover:bg-emerald-50 border-emerald-200'
                                    : 'text-amber-800 hover:bg-amber-50 border-amber-200'
                                }`}
                              >
                                <Power className="w-3.5 h-3.5" />
                                <span>{entryStatus === 'revoked' ? 'Restore' : 'Revoke'}</span>
                              </button>

                              {isConfirming ? (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isBusyRemoving}
                                    onClick={() => handleRemoveAdminAccess(entry.email)}
                                    className="px-2.5 py-1.5 bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                                  >
                                    {isBusyRemoving ? 'Removing...' : 'Confirm Remove'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmRemoveAdminEmail(null)}
                                    className="px-2.5 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-medium rounded-lg cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmRemoveAdminEmail(entry.email)}
                                  className="px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 border border-rose-200 rounded-lg flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Remove</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Sign-in Instructions for Invited Admins */}
                <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-blue-950 space-y-1.5">
                  <span className="font-bold flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-blue-800" />
                    <span>UID-Bound Authentication &amp; Instant Revocation</span>
                  </span>
                  <p className="text-[11px] text-blue-900 leading-relaxed">
                    When an invited staff email signs in with a verified Google or Firebase account at <span className="font-mono font-semibold">/admin</span>, their Firebase UID binds permanently to their <span className="font-mono font-semibold">/adminUsers/{'{uid}'}</span> record. Revoking or removing an entry immediately blocks Studio UI, Firestore rules, and protected server APIs.
                  </p>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default AdminDashboard;
