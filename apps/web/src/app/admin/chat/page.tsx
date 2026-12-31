"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  MessageSquare,
  Send,
  Users,
  Hash,
  User,
  RefreshCw,
  Search,
  Sparkles,
  Paperclip,
  CheckCheck,
  Check,
  Image as ImageIcon,
  Smile,
  Pin,
  Reply,
  Mic,
  MicOff,
  Play,
  Pause,
  X,
  Plus,
  FileText,
  Download,
  Maximize2,
  CheckCircle2,
  ShieldCheck,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Phone,
  Clock,
  Sparkle,
  History,
  Loader2,
  Pencil,
  Trash2,
  LogOut,
  Slash,
  AtSign,
  Briefcase,
  FolderKanban,
  Package,
  ExternalLink,
  MessageCircle,
  Filter,
  Terminal,
  Camera,
  Bookmark,
  Bell,
  BellOff,
  WifiOff,
  RotateCcw,
  AlertCircle,
} from "lucide-react";

import {
  getChannelMessages,
  getDirectMessages,
  sendInternalMessage,
  getStaffOptions,
  getChatUnreadSummary,
  markChannelAsRead,
  markDirectAsRead,
  uploadChatAttachment,
  getChatAttachmentBlobUrl,
  downloadChatAttachment,
  isProtectedChatAttachmentUrl,
  listDefaultChatChannels,
  updateDefaultChatChannel,
  listChatGroups,
  createChatGroup,
  updateChatGroup,
  deleteChatGroup,
  leaveChatGroup,
  searchChatReferences,
  toggleMessageReaction,
  toggleMessagePin,
  listPinnedMessages,
  toggleMessageBookmark,
  listBookmarkedMessages,
  searchChatMessages,
  updateConversationMute,
  uploadMyAvatar,
  deleteMyAvatar,
  type ChatGroupRow,
  type ChatReactionSummary,
  type ChatReferenceItem,
} from "@/lib/api";
import {
  buildConversationKey,
  canSendOutboxItemForOperator,
  clearChatDraft,
  createClientMessageId,
  drainChatOutboxForOperator,
  enqueueChatOutboxItem,
  filterChatOutboxForOperator,
  isRetryableChatSendError,
  loadChatDraft,
  loadChatOutbox,
  removeChatOutboxItem,
  saveChatDraft,
  updateChatOutboxItemStatus,
  type ChatOutboxItem,
} from "@/lib/chat-offline-store";
import { useKioskOperatorStore } from "@/lib/kiosk-operator-store";
import { useFallbackPoll } from "@/lib/use-live-events";
import { ProfileAvatar, ProfileAvatarDialog } from "@/components/profile-avatar";
import {
  detectComposerTrigger,
  filterSlashCommands,
  formatReferenceInsertToken,
  messageMatchesReference,
  referenceKey,
  replaceTriggerRange,
  splitMessageTokens,
  type SlashCommandItem,
} from "./chat-composer-helpers";
import { ChatReferenceCard, getReferenceEntityMeta } from "./chat-reference-card";
import { ProjectGroupInfoPanel } from "./project-group-info-panel";
import { EditMessageDialog, type EditTarget } from "./edit-message-dialog";
import { useAuthStore } from "@/lib/auth-store";
import { faTime, faDate, toFa, ROLE_LABELS } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const CHAT_SIDEBAR_COLLAPSED_KEY = "kardo:chat-sidebar-collapsed";
const CHAT_SIDEBAR_WIDTH_KEY = "kardo:chat-sidebar-width";
const CHAT_SIDEBAR_COLLAPSED_WIDTH = 72;
const CHAT_SIDEBAR_MIN_WIDTH = 260;
const CHAT_SIDEBAR_DEFAULT_WIDTH = 320;
const CHAT_SIDEBAR_MAX_WIDTH = 440;

function clampChatSidebarWidth(value: number, maxWidth = CHAT_SIDEBAR_MAX_WIDTH): number {
  return Math.round(Math.min(maxWidth, Math.max(CHAT_SIDEBAR_MIN_WIDTH, value)));
}

// کانال‌های پیش‌فرض و استاندارد سازمانی کاردو
const DEFAULT_CHANNELS = [
  { id: "general", name: "عمومی و اعلانات کاردو", icon: "📢", isDefault: true },
  { id: "workshop", name: "کارگاه، CNC و تولید چوب", icon: "🔨", isDefault: true },
  { id: "sales", name: "فروش، بازرگانی و CRM", icon: "💼", isDefault: true },
  { id: "warehouse", name: "انبار متریال و پرتی‌ها", icon: "📦", isDefault: true },
  { id: "installers", name: "نصاب‌ها و تحویل در محل", icon: "📐", isDefault: true },
  { id: "design", name: "آتلیه طراحی و رندر ۳D", icon: "🎨", isDefault: true },
];

interface ChannelItem {
  id: string;
  name: string;
  desc?: string;
  icon: string;
  isDefault: boolean;
  group?: ChatGroupRow;
}

const QUICK_EMOJIS = ["👍", "❤️", "🔥", "✅", "👏", "🙏", "👌", "💯", "😊", "🎉"];

function formatVoiceDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
}

function useAttachmentBlobUrl(url?: string | null) {
  const [blobUrl, setBlobUrl] = React.useState<string | null>(() => {
    if (!url || url.startsWith("#")) return null;
    return isProtectedChatAttachmentUrl(url) ? null : url;
  });
  const [loading, setLoading] = React.useState<boolean>(() => !!url && isProtectedChatAttachmentUrl(url));
  const [error, setError] = React.useState(false);

  React.useEffect(() => {
    if (!url || url.startsWith("#")) {
      setBlobUrl(null);
      setLoading(false);
      setError(false);
      return;
    }
    if (!isProtectedChatAttachmentUrl(url)) {
      setBlobUrl(url);
      setLoading(false);
      setError(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(false);
    getChatAttachmentBlobUrl(url)
      .then((resolved) => {
        if (!cancelled) {
          setBlobUrl(resolved);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBlobUrl(null);
          setError(true);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return { blobUrl, loading, error };
}

function AuthChatImage({
  url,
  alt,
  className,
}: {
  url?: string | null;
  alt: string;
  className?: string;
}) {
  const { blobUrl, loading, error } = useAttachmentBlobUrl(url);
  if (loading) {
    return (
      <div className={cn("flex items-center justify-center bg-muted/60 text-muted-foreground min-h-20 min-w-28", className)}>
        <Loader2 className="size-4 animate-spin" />
      </div>
    );
  }
  if (error || !blobUrl) {
    return (
      <div className={cn("flex items-center justify-center bg-muted/60 text-muted-foreground text-[10px] p-3 min-h-16", className)}>
        تصویر در دسترس نیست
      </div>
    );
  }
  return <img src={blobUrl} alt={alt} className={className} />;
}

function AuthChatAudio({
  url,
  duration,
}: {
  url?: string | null;
  duration?: string;
}) {
  const { blobUrl, loading, error } = useAttachmentBlobUrl(url);

  if (!url || url.startsWith("#") || error) {
    return (
      <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-muted/40 border border-border/60 text-foreground w-64 text-[11px]">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <MicOff className="size-3.5" />
          فایل صوتی در دسترس نیست
        </span>
        {duration && <span className="font-mono text-[10px] text-muted-foreground">{duration}</span>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5 p-2.5 rounded-xl bg-muted/40 border border-border/60 text-foreground w-68 max-w-full">
      <div className="flex items-center justify-between text-[10px] text-muted-foreground font-mono">
        <span className="flex items-center gap-1">
          <Mic className="size-3 text-primary" />
          صوت کارگاهی
        </span>
        {duration && <span>{duration}</span>}
      </div>
      {loading || !blobUrl ? (
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground py-1">
          <Loader2 className="size-3.5 animate-spin text-primary" />
          <span>در حال بارگذاری صوت...</span>
        </div>
      ) : (
        <audio controls preload="metadata" src={blobUrl} className="h-8 w-full" />
      )}
    </div>
  );
}

function ChatPageContent() {
  const currentUser = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const channelParam = searchParams.get("channel");
  const directParam = searchParams.get("direct");
  const messageParam = searchParams.get("message");
  const messagesPollMs = useFallbackPoll(4000);
  const summaryPollMs = useFallbackPoll(20_000);

  // ناوبری و حالت‌های نمایش
  const [conversationFilter, setConversationFilter] = React.useState<"DIRECT" | "GENERAL" | "PROJECTS">(
    () => (directParam ? "DIRECT" : "GENERAL"),
  );
  const [activeTab, setActiveTab] = React.useState<"channel" | "direct">(() =>
    directParam ? "direct" : "channel"
  );
  const [selectedChannel, setSelectedChannel] = React.useState(() => channelParam || "general");
  const [selectedUser, setSelectedUser] = React.useState<any | null>(null);

  // حالت واکنش‌گرا و بستن/تغییر عرض سایدبار گفتگوها
  const [mobileShowChat, setMobileShowChat] = React.useState(() => !!(channelParam || directParam));
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [sidebarWidth, setSidebarWidth] = React.useState<number>(CHAT_SIDEBAR_DEFAULT_WIDTH);
  const [isResizing, setIsResizing] = React.useState(false);
  const sidebarWidthRef = React.useRef(sidebarWidth);
  const resizeCleanupRef = React.useRef<(() => void) | null>(null);

  React.useEffect(() => {
    sidebarWidthRef.current = sidebarWidth;
  }, [sidebarWidth]);

  React.useEffect(() => {
    return () => {
      resizeCleanupRef.current?.();
    };
  }, []);

  React.useEffect(() => {
    try {
      if (typeof window !== "undefined" && window.innerWidth >= 768) {
        const savedCollapsed = window.localStorage.getItem(CHAT_SIDEBAR_COLLAPSED_KEY);
        if (savedCollapsed === "true" || savedCollapsed === "false") {
          setSidebarCollapsed(savedCollapsed === "true");
        }
      }
      const savedWidth = window.localStorage.getItem(CHAT_SIDEBAR_WIDTH_KEY);
      if (savedWidth !== null) {
        const parsed = Number(savedWidth);
        if (Number.isFinite(parsed)) {
          const clamped = clampChatSidebarWidth(parsed);
          sidebarWidthRef.current = clamped;
          setSidebarWidth(clamped);
        }
      }
    } catch {
      /* نادیده گرفتن خطای ذخیره‌سازی */
    }
  }, []);

  const toggleSidebarCollapsed = React.useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(CHAT_SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        /* نادیده گرفتن خطای ذخیره‌سازی */
      }
      return next;
    });
  }, []);

  const persistSidebarWidth = React.useCallback((next: number) => {
    const clamped = clampChatSidebarWidth(next);
    sidebarWidthRef.current = clamped;
    setSidebarWidth(clamped);
    try {
      window.localStorage.setItem(CHAT_SIDEBAR_WIDTH_KEY, String(clamped));
    } catch {
      /* نادیده گرفتن خطای ذخیره‌سازی */
    }
  }, []);

  const handleResizePointerDown = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      resizeCleanupRef.current?.();

      const startX = e.clientX;
      const startWidth = sidebarWidthRef.current;
      const viewportCap =
        typeof window !== "undefined" && window.innerWidth > 0
          ? Math.floor(window.innerWidth * 0.45)
          : CHAT_SIDEBAR_MAX_WIDTH;
      const effectiveMax = Math.max(
        CHAT_SIDEBAR_MIN_WIDTH,
        Math.min(CHAT_SIDEBAR_MAX_WIDTH, viewportCap),
      );

      setIsResizing(true);
      const prevCursor = document.body.style.cursor;
      const prevUserSelect = document.body.style.userSelect;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";

      const handlePointerMove = (moveEvent: PointerEvent) => {
        // در چیدمان راست‌به‌چپ، با کشیدن به چپ عرض افزایش می‌یابد
        const delta = startX - moveEvent.clientX;
        const next = clampChatSidebarWidth(startWidth + delta, effectiveMax);
        sidebarWidthRef.current = next;
        setSidebarWidth(next);
      };

      const cleanup = () => {
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerEnd);
        window.removeEventListener("pointercancel", handlePointerEnd);
        document.body.style.cursor = prevCursor;
        document.body.style.userSelect = prevUserSelect;
        setIsResizing(false);
        resizeCleanupRef.current = null;
      };

      const handlePointerEnd = () => {
        cleanup();
        try {
          window.localStorage.setItem(
            CHAT_SIDEBAR_WIDTH_KEY,
            String(sidebarWidthRef.current),
          );
        } catch {
          /* نادیده گرفتن خطای ذخیره‌سازی */
        }
      };

      resizeCleanupRef.current = cleanup;
      window.addEventListener("pointermove", handlePointerMove);
      window.addEventListener("pointerup", handlePointerEnd);
      window.addEventListener("pointercancel", handlePointerEnd);
    },
    [],
  );

  const handleResizeDoubleClick = React.useCallback(() => {
    persistSidebarWidth(CHAT_SIDEBAR_DEFAULT_WIDTH);
  }, [persistSidebarWidth]);

  const handleResizeKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 32 : 16;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        persistSidebarWidth(sidebarWidthRef.current + step);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        persistSidebarWidth(sidebarWidthRef.current - step);
      } else if (e.key === "Home") {
        e.preventDefault();
        persistSidebarWidth(CHAT_SIDEBAR_MIN_WIDTH);
      } else if (e.key === "End") {
        e.preventDefault();
        persistSidebarWidth(CHAT_SIDEBAR_MAX_WIDTH);
      }
    },
    [persistSidebarWidth],
  );

  // پیام، جستجو، ارجاعات (#/@) و دستورات سریع (/)
  const [messageText, setMessageText] = React.useState("");
  const [cursorPos, setCursorPos] = React.useState<number | null>(null);
  const [dismissedTriggerKey, setDismissedTriggerKey] = React.useState<string | null>(null);
  const [activeItemIndex, setActiveItemIndex] = React.useState(0);
  const [pickerScope, setPickerScope] = React.useState<
    "all" | "orders" | "cases" | "inventory" | "workshop" | "hr" | "staff"
  >("all");
  const [attachedReferences, setAttachedReferences] = React.useState<ChatReferenceItem[]>([]);
  const [activeTopic, setActiveTopic] = React.useState<ChatReferenceItem | null>(null);
  const [filterByActiveTopic, setFilterByActiveTopic] = React.useState(false);

  const [userSearch, setUserSearch] = React.useState("");
  const [channelSearch, setChannelSearch] = React.useState("");
  const [showChannelSearch, setShowChannelSearch] = React.useState(false);
  const channelSearchInputRef = React.useRef<HTMLInputElement>(null);
  const [inChatSearch, setInChatSearch] = React.useState("");
  const [showInChatSearch, setShowInChatSearch] = React.useState(false);
  const [searchAllConversations, setSearchAllConversations] = React.useState(false);
  const [debouncedInChatSearch, setDebouncedInChatSearch] = React.useState("");
  const [showBookmarksPanel, setShowBookmarksPanel] = React.useState(false);
  const [highlightedMessageId, setHighlightedMessageId] = React.useState<string | null>(
    () => messageParam || null,
  );
  const [isOnline, setIsOnline] = React.useState<boolean>(() =>
    typeof navigator === "undefined" ? true : navigator.onLine !== false,
  );
  const [showEmojiPicker, setShowEmojiPicker] = React.useState(false);
  const [isUploadingAttachment, setIsUploadingAttachment] = React.useState(false);
  const [editingMessage, setEditingMessage] = React.useState<EditTarget | null>(null);
  const [draggingFiles, setDraggingFiles] = React.useState(false);
  const fileDragDepth = React.useRef(0);
  const activeUpload = React.useRef<symbol | null>(null);
  const [pendingAttachments, setPendingAttachments] = React.useState<
    Array<{
      type: "image" | "file" | "audio";
      url: string;
      name: string;
      size?: string;
      duration?: string;
    }>
  >([]);

  // ریپلای ساختاری و صف ارسال آفلاین مجزا برای هر کاربر
  const [replyingTo, setReplyingTo] = React.useState<any | null>(null);
  const [outboxItems, setOutboxItems] = React.useState<ChatOutboxItem[]>([]);
  const drainingOutboxRef = React.useRef(false);
  const lastDraftKeyRef = React.useRef<string>("");

  // اشتراک واکنشی به وضعیت اپراتور کیوسک جهت جداسازی صف آفلاین پیام‌رسان (STAB-28)
  const kioskStoreOperator = useKioskOperatorStore((s) => s.operator);
  const kioskStoreExpiredOperator = useKioskOperatorStore((s) => s.expiredOperator);
  const kioskStoreStationUserId = useKioskOperatorStore((s) => s.stationUserId);
  const activeKioskOperatorId = React.useMemo(() => {
    void kioskStoreOperator;
    void kioskStoreExpiredOperator;
    void kioskStoreStationUserId;
    return useKioskOperatorStore.getState().getValidOperator(currentUser?.id)?.employeeId ?? null;
  }, [currentUser?.id, kioskStoreOperator, kioskStoreExpiredOperator, kioskStoreStationUserId]);
  const isKioskSessionExpired = React.useMemo(() => {
    void kioskStoreOperator;
    void kioskStoreExpiredOperator;
    void kioskStoreStationUserId;
    return useKioskOperatorStore.getState().isSessionExpired(currentUser?.id);
  }, [currentUser?.id, kioskStoreOperator, kioskStoreExpiredOperator, kioskStoreStationUserId]);

  // مدال ساخت / ویرایش گروه کاری
  const [newGroupModalOpen, setNewGroupModalOpen] = React.useState(false);
  const [editingGroupId, setEditingGroupId] = React.useState<string | null>(null);
  const [editingDefaultChannelId, setEditingDefaultChannelId] = React.useState<string | null>(null);
  const [isProjectInfoExpanded, setIsProjectInfoExpanded] = React.useState(false);
  const isCurrentUserManager = ["ADMIN", "MANAGER"].includes(String(currentUser?.role || ""));
  const [newGroupForm, setNewGroupForm] = React.useState({
    name: "",
    desc: "",
    icon: "🔨",
    selectedUserIds: [] as string[],
  });

  // لایت‌باکس عکس (بزرگ‌نمایی تصویر)
  const [lightboxImage, setLightboxImage] = React.useState<{ url: string; title: string } | null>(null);
  const [isMyAvatarDialogOpen, setIsMyAvatarDialogOpen] = React.useState(false);

  // ویس رکوردر (پیام صوتی کارگاهی)
  const [isRecordingVoice, setIsRecordingVoice] = React.useState(false);
  const [recordingSeconds, setRecordingSeconds] = React.useState(0);
  const [isUploadingVoice, setIsUploadingVoice] = React.useState(false);
  const mediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const mediaStreamRef = React.useRef<MediaStream | null>(null);
  const voiceChunksRef = React.useRef<BlobPart[]>([]);
  const recordingSecondsRef = React.useRef(0);
  const voiceCancelRef = React.useRef(false);

  // پیام‌های قدیمی‌ترِ بارگذاری‌شده به‌ازای هر گفتگو (کلید: channel:<id> یا direct:<userId>)
  // نگه‌داشتن در یک map باعث می‌شود با جابه‌جایی بین گفتگوها و برگشت، پیام‌های
  // بارگذاری‌شده حفظ شوند و نیازی به reset در effect نباشد.
  const [olderStore, setOlderStore] = React.useState<
    Record<string, { messages: any[]; hasMore: boolean }>
  >({});
  const [olderLoading, setOlderLoading] = React.useState(false);

  // رفرنس به کانتینر اسکرول پیام‌ها (اسکرول کاملاً داخلی و بدون پرش صفحه)
  const scrollContainerRef = React.useRef<HTMLDivElement>(null);
  // ارتفاع قبل از افزودن پیام‌های قدیمی‌تر — برای حفظ موقعیت اسکرول
  const prevScrollHeightRef = React.useRef<number | null>(null);
  // آخرین پیامی که در همین گفتگو خوانده‌شده علامت خورد
  const lastMarkedMessageRef = React.useRef<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const textInputRef = React.useRef<HTMLInputElement>(null);

  const activeServerConversationKey = React.useMemo(
    () =>
      buildConversationKey(
        currentUser?.id,
        activeTab === "channel" ? selectedChannel : null,
        activeTab === "direct" ? selectedUser?.id ?? null : null,
      ),
    [currentUser?.id, activeTab, selectedChannel, selectedUser?.id],
  );

  // پایش وضعیت آنلاین/آفلاین شبکه
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // بازیابی صف ارسال آفلاین به‌تفکیک کاربر جاری
  React.useEffect(() => {
    setOutboxItems(loadChatOutbox(currentUser?.id));
  }, [currentUser?.id]);

  // بازیابی پیش‌نویس گفتگوی فعال به‌تفکیک کاربر جاری
  React.useEffect(() => {
    const scopeKey = `${currentUser?.id || ""}:${activeServerConversationKey}`;
    if (lastDraftKeyRef.current === scopeKey) return;
    lastDraftKeyRef.current = scopeKey;
    const draft = loadChatDraft(currentUser?.id, activeServerConversationKey);
    setMessageText(draft);
    setCursorPos(draft.length);
  }, [currentUser?.id, activeServerConversationKey]);

  // ذخیره خودکار پیش‌نویس در مرورگر برای کاربر جاری
  React.useEffect(() => {
    const scopeKey = `${currentUser?.id || ""}:${activeServerConversationKey}`;
    if (!currentUser?.id || lastDraftKeyRef.current !== scopeKey) return;
    saveChatDraft(currentUser.id, activeServerConversationKey, messageText);
  }, [currentUser?.id, activeServerConversationKey, messageText]);

  React.useEffect(() => {
    const timer = setTimeout(() => setDebouncedInChatSearch(inChatSearch.trim()), 250);
    return () => clearTimeout(timer);
  }, [inChatSearch]);

  React.useEffect(() => {
    if (messageParam) {
      setHighlightedMessageId(messageParam);
    }
  }, [messageParam]);

  // تایمر ضبط ویس و پاک‌سازی هنگام خروج از صفحه
  React.useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    if (isRecordingVoice) {
      recordingSecondsRef.current = 0;
      interval = setInterval(() => {
        setRecordingSeconds((s) => {
          const next = s + 1;
          recordingSecondsRef.current = next;
          return next;
        });
      }, 1000);
    } else {
      setRecordingSeconds(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isRecordingVoice]);

  React.useEffect(() => {
    return () => {
      voiceCancelRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // فهرست کاربران و همکاران — از دفترچهٔ سبک پرسنل (برای همهٔ نقش‌ها مجاز است)
  const usersQ = useQuery({
    queryKey: ["staff-options"],
    queryFn: getStaffOptions,
  });

  const otherUsers = (usersQ.data || []).filter((u) => u.id !== currentUser?.id);
  const usersById = React.useMemo(
    () => new Map((usersQ.data || []).map((u) => [u.id, u])),
    [usersQ.data],
  );
  const currentStaffEntry = currentUser?.id ? usersById.get(currentUser.id) : undefined;
  const myAvatarAssetId = currentStaffEntry?.avatarAssetId ?? currentUser?.avatarAssetId ?? null;
  const activeDirectUser = (selectedUser && usersById.get(selectedUser.id)) ?? selectedUser;

  React.useEffect(() => {
    if (!currentStaffEntry || !currentUser) return;
    const serverAvatar = currentStaffEntry.avatarAssetId ?? null;
    if ((currentUser.avatarAssetId ?? null) !== serverAvatar) {
      updateUser?.({ avatarAssetId: serverAvatar });
    }
  }, [currentStaffEntry, currentUser, updateUser]);

  const syncMyAvatarCaches = React.useCallback(
    (avatarAssetId: string | null) => {
      updateUser?.({ avatarAssetId });
      queryClient.invalidateQueries({ queryKey: ["staff-options"] });
      queryClient.invalidateQueries({ queryKey: ["channel-messages"] });
      queryClient.invalidateQueries({ queryKey: ["direct-messages"] });
      queryClient.invalidateQueries({ queryKey: ["my-profile"] });
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      queryClient.invalidateQueries({ queryKey: ["employee"] });
    },
    [queryClient, updateUser],
  );

  const uploadAvatarMut = useMutation({
    mutationFn: (file: File) => uploadMyAvatar(file),
    onSuccess: (res) => {
      syncMyAvatarCaches(res.avatarAssetId);
      toast({ title: "عکس پروفایل شما ثبت شد" });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت عکس پروفایل",
        description: err?.message || "آپلود عکس انجام نشد.",
        variant: "destructive",
      });
    },
  });

  const deleteAvatarMut = useMutation({
    mutationFn: () => deleteMyAvatar(),
    onSuccess: () => {
      syncMyAvatarCaches(null);
      toast({ title: "عکس پروفایل شما حذف شد" });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در حذف عکس پروفایل",
        description: err?.message || "حذف عکس انجام نشد.",
        variant: "destructive",
      });
    },
  });

  // گروه‌های کاری سفارشی از سرور (/notifications/groups)
  const chatGroupsQ = useQuery({
    queryKey: ["chat-groups", currentUser?.id],
    queryFn: listChatGroups,
  });

  // گروه‌های عمومی پیش‌فرض (با امکان ویرایش نام، شرح و آیکون در سرور)
  const defaultChannelsQ = useQuery({
    queryKey: ["chat-default-channels", currentUser?.id],
    queryFn: () =>
      typeof listDefaultChatChannels === "function"
        ? listDefaultChatChannels()
        : Promise.resolve([]),
    retry: false,
  });

  // همگام‌سازی query params (?channel= و ?direct=) برای دیپ‌لینک از زنگوله پیام‌رسان
  React.useEffect(() => {
    if (channelParam) {
      setSelectedChannel(channelParam);
      setActiveTab("channel");
      setMobileShowChat(true);
      const matchedGroup = (chatGroupsQ.data ?? []).find((g) => g.channelId === channelParam);
      setConversationFilter(matchedGroup?.productionOrderId ? "PROJECTS" : "GENERAL");
    }
  }, [channelParam, chatGroupsQ.data]);

  React.useEffect(() => {
    if (!directParam || !usersQ.data) return;
    const match = usersQ.data.find((u) => u.id === directParam && u.id !== currentUser?.id);
    if (match) {
      setSelectedUser(match);
      setActiveTab("direct");
      setMobileShowChat(true);
      setConversationFilter("DIRECT");
    }
  }, [directParam, usersQ.data, currentUser?.id]);

  // ترکیب کانال‌های پیش‌فرض و گروه‌های دیتابیسی سرور
  const resolvedDefaultChannels: ChannelItem[] = React.useMemo(() => {
    const overrideMap = new Map((defaultChannelsQ.data ?? []).map((c) => [c.id, c]));
    return DEFAULT_CHANNELS.map((c) => {
      const ov = overrideMap.get(c.id);
      return {
        id: c.id,
        name: ov?.name || c.name,
        desc: ov?.description || undefined,
        icon: ov?.icon || c.icon,
        isDefault: true,
      };
    });
  }, [defaultChannelsQ.data]);

  const allChannels: ChannelItem[] = React.useMemo(
    () => [
      ...resolvedDefaultChannels,
      ...(chatGroupsQ.data ?? []).map((g) => ({
        id: g.channelId,
        name: g.name,
        desc: g.description || undefined,
        icon: g.icon || "👥",
        isDefault: false,
        group: g,
      })),
    ],
    [resolvedDefaultChannels, chatGroupsQ.data],
  );

  const generalChannels = React.useMemo(
    () => allChannels.filter((ch) => !ch.group?.productionOrderId),
    [allChannels],
  );
  const projectChannels = React.useMemo(
    () => allChannels.filter((ch) => Boolean(ch.group?.productionOrderId)),
    [allChannels],
  );

  // پیام‌های کانال جاری (فقط هنگام قطع WebSocket به polling بازمی‌گردد)
  const channelMessagesQ = useQuery({
    queryKey: ["channel-messages", currentUser?.id, selectedChannel],
    queryFn: () => getChannelMessages(selectedChannel),
    enabled: activeTab === "channel",
    refetchInterval: messagesPollMs,
  });

  // پیام‌های گفتگوی مستقیم جاری
  const directMessagesQ = useQuery({
    queryKey: ["direct-messages", currentUser?.id, selectedUser?.id],
    queryFn: () => getDirectMessages(selectedUser.id),
    enabled: activeTab === "direct" && !!selectedUser?.id,
    refetchInterval: messagesPollMs,
  });

  // پیام‌های سنجاق‌شدهٔ سرورمحور گفتگوی فعال
  const pinnedMessagesQ = useQuery({
    queryKey: ["chat-pins", currentUser?.id, activeServerConversationKey],
    queryFn: () =>
      typeof listPinnedMessages === "function"
        ? listPinnedMessages(activeServerConversationKey)
        : Promise.resolve([]),
    enabled:
      Boolean(currentUser?.id) &&
      (activeTab === "channel" || Boolean(selectedUser?.id)),
    retry: false,
  });

  // پیام‌های ذخیره‌شدهٔ کاربر (سرورمحور با بازبررسی عضویت گروه‌ها)
  const bookmarksQ = useQuery({
    queryKey: ["chat-bookmarks", currentUser?.id],
    queryFn: () =>
      typeof listBookmarkedMessages === "function"
        ? listBookmarkedMessages()
        : Promise.resolve([]),
    enabled: Boolean(currentUser?.id) && showBookmarksPanel,
    retry: false,
  });

  // جستجوی سرورمحور در کل تاریخچهٔ گفتگوی فعال یا همه گفتگوهای مجاز کاربر
  const serverSearchQ = useQuery({
    queryKey: [
      "chat-server-search",
      currentUser?.id,
      debouncedInChatSearch,
      searchAllConversations ? "ALL" : activeServerConversationKey,
    ],
    queryFn: () =>
      typeof searchChatMessages === "function"
        ? searchChatMessages({
            q: debouncedInChatSearch,
            ...(searchAllConversations
              ? {}
              : activeTab === "channel"
                ? { channelId: selectedChannel }
                : selectedUser?.id
                  ? { otherUserId: selectedUser.id }
                  : {}),
            limit: 30,
          })
        : Promise.resolve({ query: debouncedInChatSearch, total: 0, items: [] }),
    enabled:
      Boolean(currentUser?.id) &&
      showInChatSearch &&
      debouncedInChatSearch.length >= 2,
    retry: false,
  });

  // پیام‌های گروه/کانال/مستقیم + جستجوی ارجاعات (# و @)
  const detectedTrigger = React.useMemo(
    () => detectComposerTrigger(messageText, cursorPos),
    [messageText, cursorPos],
  );

  const triggerSignature = detectedTrigger
    ? `${detectedTrigger.trigger}:${detectedTrigger.start}:${detectedTrigger.query}`
    : null;

  const activeTrigger =
    detectedTrigger && triggerSignature !== dismissedTriggerKey ? detectedTrigger : null;

  const [debouncedTriggerQuery, setDebouncedTriggerQuery] = React.useState("");
  React.useEffect(() => {
    const q = activeTrigger?.query ?? "";
    const timer = setTimeout(() => setDebouncedTriggerQuery(q), 120);
    return () => clearTimeout(timer);
  }, [activeTrigger?.query]);

  // بازنشانی حالت فیلتر موضوع، پاسخ انتخاب‌شده و شاخص منو هنگام جابه‌جایی بین گفتگوها (STAB-56)
  React.useEffect(() => {
    setActiveTopic(null);
    setFilterByActiveTopic(false);
    setIsProjectInfoExpanded(false);
    setReplyingTo(null);
    setEditingMessage(null);
    setPendingAttachments([]);
    setAttachedReferences([]);
    activeUpload.current = null;
    setIsUploadingAttachment(false);
    fileDragDepth.current = 0;
    setDraggingFiles(false);
  }, [activeServerConversationKey, currentUser?.id, activeKioskOperatorId]);

  React.useEffect(() => {
    setActiveItemIndex(0);
  }, [activeTrigger?.trigger, activeTrigger?.query, pickerScope]);

  const refQueryScope: "all" | "orders" | "cases" | "inventory" | "workshop" | "hr" =
    pickerScope === "staff" ? "all" : pickerScope;

  const referencesQ = useQuery({
    queryKey: ["chat-references", activeTrigger?.trigger, refQueryScope, debouncedTriggerQuery],
    queryFn: () =>
      searchChatReferences({
        q: debouncedTriggerQuery || undefined,
        scope: refQueryScope,
        limit: 16,
      }),
    enabled: activeTrigger?.trigger === "#" || activeTrigger?.trigger === "@",
    staleTime: 15_000,
  });

  // خوانده‌نشده‌های واقعی کانال‌ها و پیام‌های مستقیم (نشانگر زنگوله و کنار فهرست)
  const unreadSummaryQ = useQuery({
    queryKey: ["chat-unread-summary", currentUser?.id],
    queryFn: getChatUnreadSummary,
    refetchInterval: summaryPollMs,
    retry: false,
  });

  const unreadChannels = React.useMemo(
    () => new Map((unreadSummaryQ.data?.channels ?? []).map((c) => [c.channelId, c.unread])),
    [unreadSummaryQ.data],
  );
  const unreadDirect = React.useMemo(
    () => new Map((unreadSummaryQ.data?.direct ?? []).map((d) => [d.userId, d.unread])),
    [unreadSummaryQ.data],
  );
  const generalUnreadCount = React.useMemo(
    () => generalChannels.reduce((sum, ch) => sum + (unreadChannels.get(ch.id) ?? 0), 0),
    [generalChannels, unreadChannels],
  );
  const projectUnreadCount = React.useMemo(
    () => projectChannels.reduce((sum, ch) => sum + (unreadChannels.get(ch.id) ?? 0), 0),
    [projectChannels, unreadChannels],
  );
  const directUnreadCount = React.useMemo(
    () => otherUsers.reduce((sum, u) => sum + (unreadDirect.get(u.id) ?? 0), 0),
    [otherUsers, unreadDirect],
  );
  const mutedConversationSet = React.useMemo(() => {
    const set = new Set<string>();
    for (const c of unreadSummaryQ.data?.channels ?? []) {
      if (c.isMuted) set.add(c.channelId);
    }
    for (const m of unreadSummaryQ.data?.mutedConversations ?? []) {
      if (m.conversationKey) set.add(m.conversationKey);
    }
    return set;
  }, [unreadSummaryQ.data]);
  const isCurrentConversationMuted = mutedConversationSet.has(activeServerConversationKey);

  const markChannelMut = useMutation({
    mutationFn: markChannelAsRead,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["chat-unread-summary"] });
      queryClient.invalidateQueries({ queryKey: ["sidebar-notifications"] });
    },
  });

  const markDirectMut = useMutation({
    mutationFn: markDirectAsRead,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["chat-unread-summary"] });
      queryClient.invalidateQueries({ queryKey: ["sidebar-notifications"] });
    },
  });

  const invalidateActiveMessages = React.useCallback(() => {
    if (activeTab === "channel") {
      queryClient.invalidateQueries({ queryKey: ["channel-messages", currentUser?.id, selectedChannel] });
      if (selectedChannel.startsWith("group:")) {
        queryClient.invalidateQueries({ queryKey: ["project-group-info"] });
      }
    } else if (selectedUser?.id) {
      queryClient.invalidateQueries({ queryKey: ["direct-messages", currentUser?.id, selectedUser.id] });
    }
    queryClient.invalidateQueries({ queryKey: ["chat-unread-summary"] });
  }, [activeTab, currentUser?.id, queryClient, selectedChannel, selectedUser?.id]);

  const sendMut = useMutation({
    mutationFn: async (payload: {
      content: string;
      attachments?: any;
      clientMessageId: string;
      replyToId?: string;
      replyPreview?: { id: string; senderName: string; content: string } | null;
      targetChannelId?: string;
      targetRecipientId?: string;
      targetConversationKey: string;
    }) => {
      const kioskState = useKioskOperatorStore.getState();
      if (kioskState.isSessionExpired(currentUser?.id)) {
        throw new Error(
          "اعتبار پین اپراتور به پایان رسیده است؛ برای ارسال پیام ابتدا پین خود را مجدد وارد کنید.",
        );
      }
      const snapshotOperatorId =
        kioskState.getValidOperator(currentUser?.id)?.employeeId ?? null;

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        if (currentUser?.id) {
          const next = enqueueChatOutboxItem(currentUser.id, {
            clientMessageId: payload.clientMessageId,
            operatorEmployeeId: snapshotOperatorId,
            conversationKey: payload.targetConversationKey,
            channelId: payload.targetChannelId,
            recipientId: payload.targetRecipientId,
            content: payload.content,
            replyToId: payload.replyToId,
            replyPreview: payload.replyPreview ?? null,
            attachments: payload.attachments,
            status: "PENDING",
          });
          setOutboxItems(next);
        }
        return { queuedOffline: true };
      }

      try {
        return await sendInternalMessage({
          content: payload.content,
          channelId: payload.targetChannelId,
          recipientId: payload.targetRecipientId,
          attachments: payload.attachments,
          clientMessageId: payload.clientMessageId,
          ...(payload.replyToId ? { replyToId: payload.replyToId } : {}),
        });
      } catch (err: any) {
        if (currentUser?.id && isRetryableChatSendError(err)) {
          const next = enqueueChatOutboxItem(currentUser.id, {
            clientMessageId: payload.clientMessageId,
            operatorEmployeeId: snapshotOperatorId,
            conversationKey: payload.targetConversationKey,
            channelId: payload.targetChannelId,
            recipientId: payload.targetRecipientId,
            content: payload.content,
            replyToId: payload.replyToId,
            replyPreview: payload.replyPreview ?? null,
            attachments: payload.attachments,
            status: "PENDING",
            error: err?.message || "در انتظار برقراری ارتباط با سرور",
          });
          setOutboxItems(next);
          return { queuedOffline: true };
        }
        throw err;
      }
    },
    onSuccess: (res, variables) => {
      setMessageText("");
      setCursorPos(0);
      setDismissedTriggerKey(null);
      setPendingAttachments([]);
      setAttachedReferences([]);
      setReplyingTo(null);
      clearChatDraft(currentUser?.id, variables.targetConversationKey);
      if (res?.queuedOffline) {
        toast({
          title: "پیام در صف ارسال آفلاین ثبت شد",
          description: "تا تأیید سرور به عنوان «در صف ارسال» نمایش داده می‌شود و پس از وصل شبکه خودکار ارسال خواهد شد.",
        });
        setTimeout(() => scrollToBottom(true), 80);
        return;
      }
      invalidateActiveMessages();
      setTimeout(() => scrollToBottom(true), 100);
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ارسال پیام",
        description: err?.message || "پیام ارسال نشد.",
        variant: "destructive",
      });
    },
  });

  const toastRef = React.useRef(toast);
  toastRef.current = toast;
  const invalidateActiveMessagesRef = React.useRef(invalidateActiveMessages);
  invalidateActiveMessagesRef.current = invalidateActiveMessages;
  const currentUserIdRef = React.useRef<string | null>(null);
  currentUserIdRef.current = currentUser?.id ?? null;

  // ارسال خودکار صف آفلاین هنگام برقراری شبکه با همان clientMessageId یکتا و جداسازی اپراتور کیوسک (STAB-28)
  const drainOutbox = React.useCallback(async () => {
    if (!currentUser?.id || drainingOutboxRef.current) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;

    const kioskState = useKioskOperatorStore.getState();
    const expired = kioskState.isSessionExpired(currentUser.id);
    const currentOpId = kioskState.getValidOperator(currentUser.id)?.employeeId ?? null;
    if (expired) return;

    const pending = loadChatOutbox(currentUser.id).filter((i) => i.status === "PENDING");
    const eligible = filterChatOutboxForOperator(pending, currentOpId, expired);
    if (!eligible.length) return;

    drainingOutboxRef.current = true;
    try {
      const drainUid = currentUser.id;
      const { sentCount } = await drainChatOutboxForOperator({
        userId: drainUid,
        activeOperatorEmployeeId: currentOpId,
        isOperatorSessionExpired: expired,
        resolveOperatorContext: () => {
          const liveKiosk = useKioskOperatorStore.getState();
          const liveExpired = liveKiosk.isSessionExpired(drainUid);
          const liveOpId = liveKiosk.getValidOperator(drainUid)?.employeeId ?? null;
          const liveUserId =
            typeof (useAuthStore as any)?.getState === "function"
              ? ((useAuthStore as any).getState().user?.id ?? null)
              : currentUserIdRef.current;
          return {
            activeUserId: liveUserId,
            activeOperatorEmployeeId: liveOpId,
            isOperatorSessionExpired: liveExpired,
          };
        },
        isOnline: typeof navigator === "undefined" ? true : navigator.onLine !== false,
        onItemsChange: setOutboxItems,
        send: (item) =>
          sendInternalMessage({
            content: item.content,
            channelId: item.channelId,
            recipientId: item.recipientId,
            attachments: item.attachments,
            clientMessageId: item.clientMessageId,
            ...(item.replyToId ? { replyToId: item.replyToId } : {}),
          }),
      });
      if (sentCount > 0) {
        invalidateActiveMessagesRef.current();
        toastRef.current({
          title: `${toFa(sentCount)} پیام صف آفلاین توسط سرور تأیید شد`,
        });
      }
    } finally {
      drainingOutboxRef.current = false;
    }
  }, [currentUser?.id]);

  // تخلیه خودکار صف هنگام بارگذاری، بازگشت شبکه، یا تغییر/بازگشت اپراتور کیوسک
  React.useEffect(() => {
    if (isOnline && currentUser?.id && !isKioskSessionExpired) {
      void drainOutbox();
    }
  }, [isOnline, currentUser?.id, activeKioskOperatorId, isKioskSessionExpired, drainOutbox]);

  const handleRetryOutboxItem = React.useCallback(
    async (item: ChatOutboxItem) => {
      if (!currentUser?.id) return;
      const kioskState = useKioskOperatorStore.getState();
      const expired = kioskState.isSessionExpired(currentUser.id);
      const currentOpId = kioskState.getValidOperator(currentUser.id)?.employeeId ?? null;
      if (!canSendOutboxItemForOperator(item, currentOpId, expired)) {
        toastRef.current({
          title: "امکان ارسال این پیام در نوبت فعلی وجود ندارد",
          description: expired
            ? "اعتبار پین اپراتور به پایان رسیده است؛ ابتدا پین خود را مجدد وارد کنید."
            : "این پیام در صف اپراتور دیگری ثبت شده است و فقط با پین همان اپراتور ارسال می‌شود.",
          variant: "destructive",
        });
        return;
      }
      const marked = updateChatOutboxItemStatus(currentUser.id, item.clientMessageId, "PENDING", null);
      setOutboxItems(marked);
      await drainOutbox();
    },
    [currentUser?.id, drainOutbox],
  );

  const handleDiscardOutboxItem = React.useCallback(
    (clientMessageId: string) => {
      if (!currentUser?.id) return;
      const next = removeChatOutboxItem(currentUser.id, clientMessageId);
      setOutboxItems(next);
    },
    [currentUser?.id],
  );

  const reactionMut = useMutation({
    mutationFn: ({ messageId, emoji }: { messageId: string; emoji: string }) =>
      toggleMessageReaction(messageId, emoji),
    onSuccess: () => {
      invalidateActiveMessages();
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ثبت واکنش",
        description: err?.message || "واکنش ثبت نشد.",
        variant: "destructive",
      });
    },
  });

  const pinMut = useMutation({
    mutationFn: (messageId: string) => toggleMessagePin(messageId),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["chat-pins", currentUser?.id] });
      invalidateActiveMessages();
      toast({
        title: res.isPinned ? "پیام در بالای گفتگو سنجاق شد" : "سنجاق پیام برداشته شد",
      });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در تغییر سنجاق پیام",
        description: err?.message || "عملیات سنجاق انجام نشد.",
        variant: "destructive",
      });
    },
  });

  const bookmarkMut = useMutation({
    mutationFn: (messageId: string) => toggleMessageBookmark(messageId),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["chat-bookmarks", currentUser?.id] });
      invalidateActiveMessages();
      toast({
        title: res.isBookmarked ? "پیام ذخیره شد" : "پیام از ذخیره‌شده‌ها حذف شد",
      });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ذخیره پیام",
        description: err?.message || "عملیات ذخیره انجام نشد.",
        variant: "destructive",
      });
    },
  });

  const muteMut = useMutation({
    mutationFn: (muted: boolean) =>
      updateConversationMute({
        conversationKey: activeServerConversationKey,
        muted,
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["chat-unread-summary"] });
      toast({
        title: res.isMuted ? "این گفتگو بی‌صدا شد" : "صدای اعلان این گفتگو فعال شد",
      });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در تغییر وضعیت بی‌صدا",
        description: err?.message || "تنظیم بی‌صدا ذخیره نشد.",
        variant: "destructive",
      });
    },
  });

  // صفحهٔ اول = جدیدترین پیام‌ها؛ صفحه‌های قدیمی‌تر جداگانه بارگذاری می‌شوند
  const latestMessages: any[] =
    activeTab === "channel" ? (channelMessagesQ.data || []) : (directMessagesQ.data || []);

  const conversationKey =
    activeTab === "channel" ? `channel:${selectedChannel}` : `direct:${selectedUser?.id ?? ""}`;
  const older = olderStore[conversationKey] ?? { messages: [], hasMore: true };

  const rawMessages = React.useMemo(() => {
    if (!older.messages.length) return latestMessages;
    const byId = new Map<string, any>();
    for (const m of [...older.messages, ...latestMessages]) {
      if (m?.id) byId.set(m.id, m);
    }
    return [...byId.values()];
  }, [older.messages, latestMessages]);

  const canLoadOlder =
    older.hasMore && (older.messages.length > 0 || latestMessages.length >= 100);

  // پیام‌های قدیمی‌تر بر اساس زمانِ قدیمی‌ترین پیام فعلی گرفته می‌شوند
  const loadOlderMessages = async () => {
    const oldest = rawMessages[0];
    const peerId = selectedUser?.id as string | undefined;
    if (!oldest || olderLoading || (activeTab === "direct" && !peerId)) return;
    setOlderLoading(true);
    try {
      const page: any[] =
        activeTab === "channel"
          ? await getChannelMessages(selectedChannel, { before: oldest.createdAt, limit: 50 })
          : await getDirectMessages(peerId as string, { before: oldest.createdAt, limit: 50 });

      if (!page.length) {
        setOlderStore((s) => ({ ...s, [conversationKey]: { ...older, hasMore: false } }));
        return;
      }

      const known = new Set(rawMessages.map((m) => m.id));
      const fresh = page.filter((m) => m?.id && !known.has(m.id));
      if (!fresh.length) {
        setOlderStore((s) => ({ ...s, [conversationKey]: { ...older, hasMore: false } }));
        return;
      }

      // ارتفاع قبل از افزودن را نگه می‌داریم تا بعد از رندر، جای اسکرول نپرد
      prevScrollHeightRef.current = scrollContainerRef.current?.scrollHeight ?? null;
      setOlderStore((s) => {
        const cur = s[conversationKey] ?? { messages: [], hasMore: true };
        const seen = new Set(cur.messages.map((m: any) => m.id));
        return {
          ...s,
          [conversationKey]: {
            messages: [...fresh.filter((m) => !seen.has(m.id)), ...cur.messages],
            hasMore: page.length >= 50,
          },
        };
      });
    } catch (err: any) {
      toast({
        title: "بارگذاری پیام‌های قدیمی‌تر ناموفق بود",
        description: err?.message,
        variant: "destructive",
      });
    } finally {
      setOlderLoading(false);
    }
  };

  const activeTopicMessageCount = React.useMemo(() => {
    if (!activeTopic) return 0;
    return rawMessages.filter((m: any) => messageMatchesReference(m, activeTopic)).length;
  }, [rawMessages, activeTopic]);

  // فیلتر موضوع فعال + جستجوی درون چت
  const messages = React.useMemo(() => {
    let list = rawMessages;
    if (filterByActiveTopic && activeTopic) {
      list = list.filter((m: any) => messageMatchesReference(m, activeTopic));
    }
    if (inChatSearch.trim()) {
      const q = inChatSearch.toLowerCase();
      list = list.filter(
        (m: any) =>
          (m.content || "").toLowerCase().includes(q) ||
          (m.sender?.fullName || "").toLowerCase().includes(q),
      );
    }
    return list;
  }, [rawMessages, filterByActiveTopic, activeTopic, inChatSearch]);

  // اسکرول کاملاً درونی کانتینر به پایین (جلوگیری قطعی از پرش پنجره یا جابجایی صفحه)
  const scrollToBottom = (smooth = true) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (smooth) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    } else {
      el.scrollTop = el.scrollHeight;
    }
  };

  // با تغییر گفتگو یا کانال، اسکرول سریع به پایین انجام شود
  React.useEffect(() => {
    scrollToBottom(false);
  }, [selectedChannel, selectedUser?.id, activeTab]);

  // وقتی پیام جدیدی اضافه شد اسکرول نرم انجام شود
  const prevCountRef = React.useRef(messages.length);
  React.useEffect(() => {
    if (prevScrollHeightRef.current != null) {
      // پیام‌های قدیمی‌تر در حال افزودن هستند؛ اسکرول را layout effect حفظ می‌کند
      prevCountRef.current = messages.length;
      return;
    }
    if (messages.length > prevCountRef.current) {
      scrollToBottom(true);
    }
    prevCountRef.current = messages.length;
  }, [messages.length]);

  // بعد از افزودن پیام‌های قدیمی‌تر، همان نقطهٔ دید کاربر حفظ می‌شود
  React.useLayoutEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || prevScrollHeightRef.current == null) return;
    el.scrollTop += el.scrollHeight - prevScrollHeightRef.current;
    prevScrollHeightRef.current = null;
  }, [older.messages]);

  // خوانده‌شدن گفتگوی باز — فقط پیام‌های صفحه (نه کل تاریخچه) را علامت می‌زند.
  // در موبایل (< 768px مطابق کلاس md:) تا وقتی کاربر وارد نمای گفتگو نشده، خوانده‌شده حساب نمی‌شود.
  const lastVisibleMessageId = rawMessages.length ? rawMessages[rawMessages.length - 1].id : null;
  React.useEffect(() => {
    if (!lastVisibleMessageId) return;
    if (lastMarkedMessageRef.current === lastVisibleMessageId) return;
    if (typeof window !== "undefined" && window.innerWidth < 768 && !mobileShowChat) return;
    lastMarkedMessageRef.current = lastVisibleMessageId;
    if (activeTab === "channel") {
      markChannelMut.mutate(selectedChannel);
    } else if (selectedUser?.id) {
      markDirectMut.mutate(selectedUser.id);
    }
  }, [lastVisibleMessageId, activeTab, selectedChannel, selectedUser?.id, mobileShowChat]);

  const attachReference = React.useCallback((ref: ChatReferenceItem) => {
    setAttachedReferences((prev) => {
      const key = referenceKey(ref);
      if (prev.some((item) => referenceKey(item) === key)) return prev;
      if (prev.length >= 4) return prev;
      return [...prev, ref];
    });
  }, []);

  const removeAttachedReference = React.useCallback((ref: ChatReferenceItem) => {
    const key = referenceKey(ref);
    setAttachedReferences((prev) => prev.filter((item) => referenceKey(item) !== key));
  }, []);

  const focusInputWithCursor = React.useCallback((nextText: string, nextCursor: number) => {
    setMessageText(nextText);
    setCursorPos(nextCursor);
    setDismissedTriggerKey(null);
    requestAnimationFrame(() => {
      const el = textInputRef.current;
      if (!el) return;
      el.focus();
      try {
        el.setSelectionRange(nextCursor, nextCursor);
      } catch {}
    });
  }, []);

  const openQuickTrigger = React.useCallback(
    (
      trigger: "/" | "#" | "@",
      scope: "all" | "orders" | "cases" | "inventory" | "workshop" | "hr" | "staff" = "all",
    ) => {
      setPickerScope(scope);
      setShowEmojiPicker(false);
      const current = messageText;
      const needsSpace = current.length > 0 && !/\s$/.test(current);
      const insertion = `${needsSpace ? " " : ""}${trigger}`;
      const nextText = `${current}${insertion}`;
      focusInputWithCursor(nextText, nextText.length);
    },
    [messageText, focusInputWithCursor],
  );

  type PopoverEntry =
    | { kind: "command"; key: string; command: SlashCommandItem }
    | { kind: "staff"; key: string; user: any }
    | { kind: "reference"; key: string; reference: ChatReferenceItem };

  const isActiveProjectGroup = React.useMemo(
    () =>
      activeTab === "channel" &&
      Boolean(allChannels.find((c) => c.id === selectedChannel)?.group?.productionOrderId),
    [activeTab, allChannels, selectedChannel],
  );

  const popoverItems: PopoverEntry[] = React.useMemo(() => {
    if (!activeTrigger) return [];
    if (activeTrigger.trigger === "/") {
      return filterSlashCommands(activeTrigger.query).map((command) => ({
        kind: "command",
        key: `cmd:${command.id}`,
        command,
      }));
    }

    const blockedInProjectGroup = new Set(["sale_invoice", "customer", "crm_lead", "online_order"]);
    const refItems = (referencesQ.data ?? [])
      .filter((reference) => !isActiveProjectGroup || !blockedInProjectGroup.has(reference.entityType))
      .map((reference) => ({
        kind: "reference" as const,
        key: `ref:${referenceKey(reference)}`,
        reference,
      }));

    if (activeTrigger.trigger === "#") {
      return refItems;
    }

    // برای @ همکاران + پرونده‌ها و سفارش‌ها را هم‌زمان نشان می‌دهیم
    const q = activeTrigger.query.trim().toLowerCase();
    const matchingStaff =
      pickerScope === "orders" || pickerScope === "cases"
        ? []
        : otherUsers
            .filter(
              (u) =>
                !q ||
                u.fullName.toLowerCase().includes(q) ||
                u.username.toLowerCase().includes(q),
            )
            .slice(0, 6)
            .map((user) => ({
              kind: "staff" as const,
              key: `staff:${user.id}`,
              user,
            }));

    const matchingRefs = pickerScope === "staff" ? [] : refItems;
    return [...matchingStaff, ...matchingRefs];
  }, [activeTrigger, referencesQ.data, otherUsers, pickerScope, isActiveProjectGroup]);

  const handleSelectSlashCommand = React.useCallback(
    (cmd: SlashCommandItem) => {
      const range = activeTrigger ?? { start: messageText.length, end: messageText.length };
      switch (cmd.id) {
        case "order": {
          setPickerScope("orders");
          const { nextText, nextCursor } = replaceTriggerRange(messageText, range, "#");
          focusInputWithCursor(nextText, nextCursor);
          break;
        }
        case "case": {
          setPickerScope("cases");
          const { nextText, nextCursor } = replaceTriggerRange(messageText, range, "#");
          focusInputWithCursor(nextText, nextCursor);
          break;
        }
        case "mention": {
          setPickerScope("all");
          const { nextText, nextCursor } = replaceTriggerRange(messageText, range, "@");
          focusInputWithCursor(nextText, nextCursor);
          break;
        }
        case "task": {
          const { nextText, nextCursor } = replaceTriggerRange(messageText, range, "📋 پیگیری: ");
          focusInputWithCursor(nextText, nextCursor);
          break;
        }
        case "urgent": {
          const { nextText, nextCursor } = replaceTriggerRange(messageText, range, "🚨 فوری: ");
          focusInputWithCursor(nextText, nextCursor);
          break;
        }
        case "approve": {
          const { nextText, nextCursor } = replaceTriggerRange(messageText, range, "✅ تأیید شد: ");
          focusInputWithCursor(nextText, nextCursor);
          break;
        }
        case "group": {
          const { nextText, nextCursor } = replaceTriggerRange(messageText, range, "");
          setMessageText(nextText);
          setCursorPos(nextCursor);
          openCreateGroupModal();
          break;
        }
        case "file": {
          const { nextText, nextCursor } = replaceTriggerRange(messageText, range, "");
          setMessageText(nextText);
          setCursorPos(nextCursor);
          fileInputRef.current?.click();
          break;
        }
        case "search": {
          const { nextText, nextCursor } = replaceTriggerRange(messageText, range, "");
          setMessageText(nextText);
          setCursorPos(nextCursor);
          setShowInChatSearch(true);
          break;
        }
      }
    },
    [activeTrigger, messageText, focusInputWithCursor],
  );

  const handleSelectReference = React.useCallback(
    (ref: ChatReferenceItem, options?: { startTopic?: boolean }) => {
      attachReference(ref);
      if (options?.startTopic) {
        setActiveTopic(ref);
      }
      const range = activeTrigger ?? { start: messageText.length, end: messageText.length };
      const token = formatReferenceInsertToken(ref);
      const { nextText, nextCursor } = replaceTriggerRange(messageText, range, token);
      setPickerScope("all");
      focusInputWithCursor(nextText, nextCursor);
    },
    [activeTrigger, messageText, attachReference, focusInputWithCursor],
  );

  const handleSelectColleague = React.useCallback(
    (user: any) => {
      const range = activeTrigger ?? { start: messageText.length, end: messageText.length };
      const { nextText, nextCursor } = replaceTriggerRange(messageText, range, `@${user.fullName} `);
      setPickerScope("all");
      focusInputWithCursor(nextText, nextCursor);
    },
    [activeTrigger, messageText, focusInputWithCursor],
  );

  const handleSelectPopoverEntry = React.useCallback(
    (entry: PopoverEntry) => {
      if (entry.kind === "command") {
        handleSelectSlashCommand(entry.command);
      } else if (entry.kind === "staff") {
        handleSelectColleague(entry.user);
      } else {
        handleSelectReference(entry.reference);
      }
    },
    [handleSelectSlashCommand, handleSelectColleague, handleSelectReference],
  );

  // ارسال پیام (با idempotency، پاسخ ساختاری replyToId و چند پیوست هم‌زمان)
  const handleSendMessage = () => {
    if (isUploadingAttachment || isUploadingVoice || sendMut.isPending) return;

    const combinedRefs: ChatReferenceItem[] = [...attachedReferences];
    if (
      activeTopic &&
      !combinedRefs.some((r) => referenceKey(r) === referenceKey(activeTopic))
    ) {
      combinedRefs.unshift(activeTopic);
    }

    if (pendingAttachments.length + combinedRefs.length > 5) {
      toast({ title: "حداکثر ۵ پیوست یا ارجاع مجاز است. یک مورد را حذف کنید.", variant: "destructive" });
      return;
    }
    const attachmentsToSend: any[] = [];
    for (const mediaAtt of pendingAttachments) {
      attachmentsToSend.push(mediaAtt);
    }
    for (const ref of combinedRefs) {
      attachmentsToSend.push({
        type: "reference",
        entityType: ref.entityType,
        entityId: ref.entityId,
        code: ref.code,
        name: ref.name,
        ...(ref.subtitle ? { subtitle: ref.subtitle } : {}),
        ...(ref.status ? { status: ref.status } : {}),
        ...(ref.meta ? { meta: ref.meta } : {}),
        url: ref.url,
      });
    }

    if (!messageText.trim() && attachmentsToSend.length === 0) return;

    const finalContent = messageText.trim();
    const firstMedia = pendingAttachments[0];
    const fallbackContent =
      pendingAttachments.length > 1
        ? `[ارسال ${toFa(pendingAttachments.length)} پیوست]`
        : firstMedia?.type === "audio"
          ? `🎤 یادداشت صوتی کارگاه${firstMedia.duration ? ` (${firstMedia.duration})` : ""}`
          : firstMedia?.name
            ? `[ارسال فایل: ${firstMedia.name}]`
            : combinedRefs[0]
              ? `ارجاع به ${combinedRefs[0].name} (${combinedRefs[0].code})`
              : "[تصویر پیوست]";

    sendMut.mutate({
      content: finalContent || fallbackContent,
      attachments: attachmentsToSend.length ? attachmentsToSend : undefined,
      clientMessageId: createClientMessageId(),
      replyToId: replyingTo?.id,
      replyPreview: replyingTo
        ? {
            id: replyingTo.id,
            senderName: replyingTo.sender?.fullName || "همکار",
            content: String(replyingTo.content || "").slice(0, 80),
          }
        : null,
      targetChannelId: activeTab === "channel" ? selectedChannel : undefined,
      targetRecipientId: activeTab === "direct" ? selectedUser?.id : undefined,
      targetConversationKey: activeServerConversationKey,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (activeTrigger) {
      if (e.key === "Escape") {
        e.preventDefault();
        setDismissedTriggerKey(triggerSignature);
        return;
      }
      if (popoverItems.length > 0) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setActiveItemIndex((i) => (i + 1) % popoverItems.length);
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          setActiveItemIndex((i) => (i - 1 + popoverItems.length) % popoverItems.length);
          return;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          e.preventDefault();
          const chosen = popoverItems[activeItemIndex] ?? popoverItems[0];
          if (chosen) handleSelectPopoverEntry(chosen);
          return;
        }
      }
    }

    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // آپلود یک یا چند تصویر/فایل به سرور (تا سقف ۵ پیوست در هر پیام)
  const fileUploadBusy = isUploadingAttachment || isRecordingVoice || isUploadingVoice || sendMut.isPending;
  const addFiles = async (files: File[]) => {
    if (!files.length || activeUpload.current || fileUploadBusy) return;
    const refs = new Set(attachedReferences.map(referenceKey));
    if (activeTopic) refs.add(referenceKey(activeTopic));
    const remainingSlots = Math.max(0, 5 - pendingAttachments.length - refs.size);
    if (files.length > remainingSlots) {
      toast({
        title: "حداکثر ۵ پیوست در هر پیام مجاز است",
        description: remainingSlots ? `تا ${toFa(remainingSlots)} فایل دیگر انتخاب کنید.` : "ابتدا یک پیوست یا ارجاع را حذف کنید.",
        variant: "destructive",
      });
      return;
    }

    const upload = Symbol();
    activeUpload.current = upload;
    setIsUploadingAttachment(true);
    const failures: string[] = [];
    try {
      for (const file of files) {
        if (activeUpload.current !== upload) return;
        if (!file.size || file.size > 10 * 1024 * 1024) {
          failures.push(`${file.name} — ${file.size ? "بیشتر از ۱۰ مگابایت" : "فایل خالی است"}`);
          continue;
        }
        try {
          const uploaded = await uploadChatAttachment(file);
          if (activeUpload.current !== upload) return;
          setPendingAttachments((prev) => [...prev, {
            type: uploaded.type,
            url: uploaded.url,
            name: uploaded.name || file.name,
            size: uploaded.size || `${(file.size / 1024).toFixed(1)} KB`,
          }]);
        } catch (err) {
          failures.push(`${file.name} — ${err instanceof Error ? err.message : "بارگذاری ناموفق بود"}`);
        }
      }
      if (activeUpload.current === upload && failures.length) {
        toast({ title: "این فایل‌ها پیوست نشدند", description: failures.join("، "), variant: "destructive" });
      }
    } finally {
      if (activeUpload.current === upload) {
        activeUpload.current = null;
        setIsUploadingAttachment(false);
      }
    }
  };

  // دانلود احرازشدهٔ پیوست
  const handleDownloadAttachment = async (url?: string | null, fileName?: string) => {
    if (!url || url.startsWith("#")) return;
    try {
      if (isProtectedChatAttachmentUrl(url)) {
        await downloadChatAttachment(url, fileName || "attachment");
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName || "attachment";
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    } catch (err: any) {
      toast({
        title: "خطا در دانلود پیوست",
        description: err?.message || "فایل قابل دریافت نیست.",
        variant: "destructive",
      });
    }
  };

  // ساخت / ویرایش / حذف / خروج از گروه کاری در سرور
  const createGroupMut = useMutation({
    mutationFn: createChatGroup,
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["chat-groups"] });
      queryClient.invalidateQueries({ queryKey: ["chat-unread-summary"] });
      setNewGroupModalOpen(false);
      setEditingGroupId(null);
      setNewGroupForm({ name: "", desc: "", icon: "🔨", selectedUserIds: [] });
      setSelectedChannel(created.channelId);
      setActiveTab("channel");
      setMobileShowChat(true);
      setConversationFilter(created.productionOrderId ? "PROJECTS" : "GENERAL");
      toast({
        title: "گروه کاری ایجاد شد",
        description: `گروه «${created.name}» با موفقیت ذخیره شد.`,
      });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ساخت گروه",
        description: err?.message || "گروه ایجاد نشد.",
        variant: "destructive",
      });
    },
  });

  const updateGroupMut = useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: Parameters<typeof updateChatGroup>[1] }) =>
      updateChatGroup(id, dto),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["chat-groups"] });
      queryClient.invalidateQueries({ queryKey: ["chat-unread-summary"] });
      queryClient.invalidateQueries({ queryKey: ["project-group-info"] });
      setNewGroupModalOpen(false);
      setEditingGroupId(null);
      setNewGroupForm({ name: "", desc: "", icon: "🔨", selectedUserIds: [] });
      toast({
        title: "گروه کاری ویرایش شد",
        description: `تغییرات گروه «${updated.name}» ثبت شد.`,
      });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ویرایش گروه",
        description: err?.message || "ویرایش گروه انجام نشد.",
        variant: "destructive",
      });
    },
  });

  const updateDefaultChannelMut = useMutation({
    mutationFn: ({
      channelId,
      dto,
    }: {
      channelId: string;
      dto: Parameters<typeof updateDefaultChatChannel>[1];
    }) => updateDefaultChatChannel(channelId, dto),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["chat-default-channels"] });
      queryClient.invalidateQueries({ queryKey: ["chat-unread-summary"] });
      setNewGroupModalOpen(false);
      setEditingDefaultChannelId(null);
      setNewGroupForm({ name: "", desc: "", icon: "🔨", selectedUserIds: [] });
      toast({
        title: "گروه عمومی ویرایش شد",
        description: `تغییرات گروه «${updated.name}» ثبت شد.`,
      });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در ویرایش گروه عمومی",
        description: err?.message || "ویرایش گروه عمومی انجام نشد.",
        variant: "destructive",
      });
    },
  });

  const deleteGroupMut = useMutation({
    mutationFn: deleteChatGroup,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["chat-groups"] });
      queryClient.invalidateQueries({ queryKey: ["chat-unread-summary"] });
      setSelectedChannel("general");
      toast({ title: "گروه کاری حذف شد" });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در حذف گروه",
        description: err?.message || "گروه حذف نشد.",
        variant: "destructive",
      });
    },
  });

  const leaveGroupMut = useMutation({
    mutationFn: leaveChatGroup,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["chat-groups"] });
      queryClient.invalidateQueries({ queryKey: ["chat-unread-summary"] });
      setSelectedChannel("general");
      toast({ title: "از گروه کاری خارج شدید" });
    },
    onError: (err: any) => {
      toast({
        title: "خطا در خروج از گروه",
        description: err?.message || "خروج انجام نشد.",
        variant: "destructive",
      });
    },
  });

  const openCreateGroupModal = () => {
    setEditingGroupId(null);
    setEditingDefaultChannelId(null);
    setNewGroupForm({ name: "", desc: "", icon: "🔨", selectedUserIds: [] });
    setNewGroupModalOpen(true);
  };

  const openEditGroupModal = (group: ChatGroupRow) => {
    setEditingDefaultChannelId(null);
    setEditingGroupId(group.id);
    setNewGroupForm({
      name: group.name,
      desc: group.description || "",
      icon: group.icon || "👥",
      selectedUserIds: group.members.map((m) => m.id).filter((id) => id !== currentUser?.id),
    });
    setNewGroupModalOpen(true);
  };

  const openEditDefaultChannelModal = (ch: ChannelItem) => {
    setEditingGroupId(null);
    setEditingDefaultChannelId(ch.id);
    setNewGroupForm({
      name: ch.name,
      desc: ch.desc || "",
      icon: ch.icon || "📢",
      selectedUserIds: [],
    });
    setNewGroupModalOpen(true);
  };

  const handleSaveGroup = () => {
    if (!newGroupForm.name.trim()) {
      toast({ title: "نام گروه را وارد کنید", variant: "destructive" });
      return;
    }
    if (editingDefaultChannelId) {
      updateDefaultChannelMut.mutate({
        channelId: editingDefaultChannelId,
        dto: {
          name: newGroupForm.name.trim(),
          description: newGroupForm.desc.trim(),
          icon: newGroupForm.icon,
        },
      });
      return;
    }
    const payload = {
      name: newGroupForm.name.trim(),
      description: newGroupForm.desc.trim() || undefined,
      icon: newGroupForm.icon,
      memberIds: newGroupForm.selectedUserIds,
    };
    if (editingGroupId) {
      updateGroupMut.mutate({ id: editingGroupId, dto: payload });
    } else {
      createGroupMut.mutate(payload);
    }
  };

  // سنجاق سرورمحور پیام
  const togglePinMessage = (msg: any) => {
    if (!msg?.id) return;
    pinMut.mutate(msg.id);
  };

  // واکنش سرورمحور
  const handleAddReaction = (msgId: string, emoji: string) => {
    reactionMut.mutate({ messageId: msgId, emoji });
  };

  // ذخیره سرورمحور پیام
  const handleToggleBookmark = (msgId: string) => {
    bookmarkMut.mutate(msgId);
  };

  // پرش و برجسته‌سازی یک پیام در گفتگوی فعلی (یا باز کردن گفتگوی آن)
  const jumpToMessage = React.useCallback(
    (msg: { id: string; channelId?: string | null; senderId?: string; recipientId?: string | null }) => {
      if (msg.channelId) {
        setSelectedChannel(msg.channelId);
        setActiveTab("channel");
        setMobileShowChat(true);
      } else if (msg.recipientId && currentUser?.id) {
        const peerId = msg.senderId === currentUser.id ? msg.recipientId : msg.senderId;
        const peer = peerId ? usersById.get(peerId) : null;
        if (peer) {
          setSelectedUser(peer);
          setActiveTab("direct");
          setMobileShowChat(true);
        }
      }
      setHighlightedMessageId(msg.id);
      setShowBookmarksPanel(false);
    },
    [currentUser?.id, usersById],
  );

  // ضبط و آپلود واقعی پیام صوتی با MediaRecorder
  const stopVoiceStream = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  };

  const handleCancelVoiceRecording = () => {
    voiceCancelRef.current = true;
    setIsRecordingVoice(false);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    } else {
      stopVoiceStream();
    }
  };

  const handleSendVoiceMessage = async () => {
    if (isUploadingVoice) return;

    if (!isRecordingVoice) {
      if (
        typeof window === "undefined" ||
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === "undefined"
      ) {
        toast({
          title: "ضبط صوت در این مرورگر پشتیبانی نمی‌شود",
          description: "دسترسی به میکروفون یا MediaRecorder در دسترس نیست.",
          variant: "destructive",
        });
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;
        voiceChunksRef.current = [];
        voiceCancelRef.current = false;

        const candidateMimes = [
          "audio/webm;codecs=opus",
          "audio/webm",
          "audio/ogg;codecs=opus",
          "audio/ogg",
          "audio/mp4",
        ];
        const supportedMime =
          typeof MediaRecorder.isTypeSupported === "function"
            ? candidateMimes.find((m) => MediaRecorder.isTypeSupported(m))
            : undefined;

        const recorder = supportedMime
          ? new MediaRecorder(stream, { mimeType: supportedMime })
          : new MediaRecorder(stream);

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            voiceChunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = async () => {
          stopVoiceStream();
          const wasCanceled = voiceCancelRef.current;
          voiceCancelRef.current = false;
          mediaRecorderRef.current = null;

          if (wasCanceled) {
            voiceChunksRef.current = [];
            return;
          }

          const mime = recorder.mimeType || supportedMime || "audio/webm";
          const blob = new Blob(voiceChunksRef.current, { type: mime });
          voiceChunksRef.current = [];
          if (!blob.size) {
            toast({
              title: "صدایی ضبط نشد",
              description: "لطفاً دوباره امتحان کنید.",
              variant: "destructive",
            });
            return;
          }

          const durationSec = Math.max(1, recordingSecondsRef.current);
          const ext = mime.includes("ogg") ? "ogg" : mime.includes("mp4") ? "m4a" : "webm";
          const audioFile = new File([blob], `voice-${Date.now()}.${ext}`, { type: mime });

          setIsUploadingVoice(true);
          try {
            const uploaded = await uploadChatAttachment(audioFile);
            const voiceAttachment = {
              type: "audio" as const,
              url: uploaded.url,
              name: uploaded.name,
              size: uploaded.size,
              duration: formatVoiceDuration(durationSec),
            };
            // اگر کاربر هم‌زمان عکس/فایل/متن یا ارجاع در کادر دارد، ویس را به همان پیام اضافه کن تا عکس+ویس یک پیام شوند
            const hasPendingDraft =
              pendingAttachments.length > 0 ||
              messageText.trim().length > 0 ||
              attachedReferences.length > 0 ||
              Boolean(replyingTo);
            if (hasPendingDraft && pendingAttachments.length + attachedReferences.length < 5) {
              setPendingAttachments((prev) => [...prev, voiceAttachment].slice(0, 5));
              toast({
                title: "یادداشت صوتی به پیوست‌های پیام اضافه شد",
                description: "می‌توانید همراه عکس یا متن به‌صورت یک پیام واحد ارسال کنید.",
              });
            } else {
              await sendMut.mutateAsync({
                content: `🎤 یادداشت صوتی کارگاه (${toFa(durationSec)} ثانیه)`,
                attachments: [voiceAttachment],
                clientMessageId: createClientMessageId(),
                targetChannelId: activeTab === "channel" ? selectedChannel : undefined,
                targetRecipientId: activeTab === "direct" ? selectedUser?.id : undefined,
                targetConversationKey: activeServerConversationKey,
              });
              toast({ title: "پیام صوتی کارگاهی ارسال شد" });
            }
          } catch (err: any) {
            toast({
              title: "خطا در ارسال پیام صوتی",
              description: err?.message || "فایل صوتی آپلود نشد.",
              variant: "destructive",
            });
          } finally {
            setIsUploadingVoice(false);
          }
        };

        mediaRecorderRef.current = recorder;
        recorder.start(250);
        setIsRecordingVoice(true);
      } catch (err: any) {
        stopVoiceStream();
        toast({
          title: "عدم دسترسی به میکروفون",
          description: err?.message || "اجازهٔ دسترسی به میکروفون داده نشد.",
          variant: "destructive",
        });
      }
    } else {
      setIsRecordingVoice(false);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    }
  };

  const serverPins = pinnedMessagesQ.data ?? [];
  const currentPinnedMsg = serverPins[0]?.message ?? null;
  const activeConversationOutbox = React.useMemo(
    () =>
      filterChatOutboxForOperator(
        outboxItems,
        activeKioskOperatorId,
        isKioskSessionExpired,
      ).filter((item) => item.conversationKey === activeServerConversationKey),
    [outboxItems, activeKioskOperatorId, isKioskSessionExpired, activeServerConversationKey],
  );
  const currentChannelObj = allChannels.find((c) => c.id === selectedChannel);

  // اسکرول و برجسته‌سازی پیام مقصد (دیپ‌لینک ?message= یا کلیک روی ریپلای/سنجاق/ذخیره‌شده)
  React.useEffect(() => {
    if (!highlightedMessageId) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    const el = container.querySelector(`[data-message-id="${highlightedMessageId}"]`) as HTMLElement | null;
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    const timer = setTimeout(() => setHighlightedMessageId(null), 3500);
    return () => clearTimeout(timer);
  }, [highlightedMessageId, rawMessages.length]);

  const filteredUsers = otherUsers.filter(
    (u) =>
      u.fullName.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.username.toLowerCase().includes(userSearch.toLowerCase())
  );

  const normalizedChannelQuery = channelSearch.trim().toLowerCase();
  const activeChannelPool = conversationFilter === "PROJECTS" ? projectChannels : generalChannels;
  const filteredChannels = normalizedChannelQuery
    ? activeChannelPool.filter(
        (ch) =>
          ch.name.toLowerCase().includes(normalizedChannelQuery) ||
          (ch.desc && ch.desc.toLowerCase().includes(normalizedChannelQuery)) ||
          (ch.group?.productionOrderCode &&
            ch.group.productionOrderCode.toLowerCase().includes(normalizedChannelQuery)) ||
          ch.id.toLowerCase().includes(normalizedChannelQuery),
      )
    : activeChannelPool;

  const renderCollapsedChannelButton = (ch: ChannelItem) => {
    const isSelected = activeTab === "channel" && selectedChannel === ch.id;
    const unread = unreadChannels.get(ch.id) ?? 0;
    const tooltipLabel = unread > 0 ? `${ch.name} (${toFa(unread)} خوانده‌نشده)` : ch.name;

    return (
      <Tooltip key={ch.id}>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() => {
              setSelectedChannel(ch.id);
              setActiveTab("channel");
              setMobileShowChat(true);
            }}
            aria-label={ch.name}
            aria-current={isSelected ? "true" : undefined}
            title={tooltipLabel}
            className={cn(
              "relative flex size-10 shrink-0 items-center justify-center rounded-[10px] text-base transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
              isSelected
                ? "bg-primary/15 ring-1 ring-primary/40 shadow-xs"
                : "hover:bg-[var(--fill-quaternary)]",
            )}
          >
            <span>{ch.icon}</span>
            {unread > 0 && (
              <span
                data-testid={`chat-collapsed-channel-badge-${ch.id}`}
                className="absolute -top-1 -start-1 flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-black leading-none text-white tabular-nums shadow-xs ring-1 ring-card"
              >
                {toFa(unread > 99 ? "99+" : unread)}
              </span>
            )}
          </button>
        </TooltipTrigger>
        <TooltipContent side="left" sideOffset={8}>
          {tooltipLabel}
        </TooltipContent>
      </Tooltip>
    );
  };

  return (
    <div
      className="h-[calc(100dvh-5.5rem)] min-h-0 w-full flex bg-background text-foreground overflow-hidden rounded-xl border border-border/70"
      dir="rtl"
    >
      {/* ───────────────────────── ستون کناری کانال‌ها و همکاران ───────────────────────── */}
      <aside
        data-testid="chat-sidebar-aside"
        data-collapsed={sidebarCollapsed ? "true" : "false"}
        style={
          {
            "--chat-sidebar-w": `${sidebarCollapsed ? CHAT_SIDEBAR_COLLAPSED_WIDTH : sidebarWidth}px`,
          } as React.CSSProperties
        }
        className={cn(
          "relative border-e border-border/80 bg-card/60 flex-col min-h-0 h-full shrink-0 z-10 w-full md:w-[var(--chat-sidebar-w)]",
          !isResizing && "md:transition-[width] md:duration-200",
          // روی موبایل در صورت فعال بودن چت پنهان می‌شود
          mobileShowChat ? "hidden md:flex" : "flex",
        )}
      >
        <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
          {/* هدر بالای ستون کناری: عنوان پیام‌رسان و دکمه گروه جدید */}
          {sidebarCollapsed ? (
            <div className="flex h-14 shrink-0 items-center justify-center border-b border-border/80 bg-card px-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={toggleSidebarCollapsed}
                    aria-label="پیام‌رسان کاردو — باز کردن ستون"
                    className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary font-bold shadow-2xs transition-colors hover:bg-primary/20 cursor-pointer"
                  >
                    <MessageSquare className="size-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="left" sideOffset={8}>
                  پیام‌رسان کاردو — باز کردن ستون
                </TooltipContent>
              </Tooltip>
            </div>
          ) : (
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-border/80 bg-card px-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="size-8 shrink-0 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold shadow-2xs">
                  <MessageSquare className="size-4" />
                </div>
                <h2 className="truncate text-sm font-black text-foreground">پیام‌رسان کاردو</h2>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  data-testid="chat-my-avatar-btn"
                  onClick={() => setIsMyAvatarDialogOpen(true)}
                  aria-label="تغییر عکس پروفایل من"
                  title="افزودن یا تغییر عکس پروفایل من"
                  className="relative flex size-8 items-center justify-center rounded-full hover:ring-2 hover:ring-primary/40 transition-all cursor-pointer"
                >
                  <ProfileAvatar
                    assetId={myAvatarAssetId}
                    name={currentUser?.fullName || currentUser?.username}
                    className="size-7 border border-primary/25"
                    fallbackClassName="text-[11px]"
                  />
                  <span className="absolute -bottom-0.5 -left-0.5 flex size-3.5 items-center justify-center rounded-full border border-card bg-primary text-primary-foreground shadow-2xs">
                    <Camera className="size-2" />
                  </span>
                </button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={openCreateGroupModal}
                  className="size-8 rounded-lg hover:bg-muted text-primary"
                  title="ساخت گروه کاری جدید"
                >
                  <Plus className="size-4" />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => {
                    if (activeTab === "channel") channelMessagesQ.refetch();
                    else directMessagesQ.refetch();
                  }}
                  className="size-8 rounded-lg hover:bg-muted text-muted-foreground"
                  title="بروزرسانی پیام‌ها"
                >
                  <RefreshCw className={cn("size-3.5", (channelMessagesQ.isRefetching || directMessagesQ.isRefetching) && "animate-spin text-primary")} />
                </Button>
              </div>
            </div>
          )}

          {/* فیلترهای سه‌گانه: همکاران، گروه عمومی، گروه هر پروژه */}
          {!sidebarCollapsed && (
            <div className="p-2 border-b border-border/60 bg-muted/20 shrink-0">
              <div
                role="tablist"
                aria-label="دسته‌بندی گفتگوها"
                data-testid="chat-category-tabs"
                className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-card border border-border/60"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={conversationFilter === "DIRECT"}
                  data-testid="chat-category-direct"
                  onClick={() => setConversationFilter("DIRECT")}
                  className={cn(
                    "relative flex items-center justify-center gap-1 px-1 py-1.5 rounded-lg text-[11px] font-bold transition-all min-w-0 cursor-pointer",
                    conversationFilter === "DIRECT"
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "text-muted-foreground hover:bg-muted",
                  )}
                >
                  <Users className="size-3 shrink-0" />
                  <span className="truncate">همکاران</span>
                  <span className="text-[10px] opacity-80 tabular-nums">({toFa(otherUsers.length)})</span>
                  {directUnreadCount > 0 && (
                    <span
                      data-testid="chat-category-direct-unread"
                      className="shrink-0 rounded-full bg-rose-600 px-1 text-[9px] font-black leading-4 text-white tabular-nums"
                    >
                      {toFa(directUnreadCount > 99 ? "99+" : directUnreadCount)}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={conversationFilter === "GENERAL"}
                  data-testid="chat-category-general"
                  onClick={() => {
                    setConversationFilter("GENERAL");
                    setChannelSearch("");
                    setShowChannelSearch(false);
                  }}
                  className={cn(
                    "relative flex items-center justify-center gap-1 px-1 py-1.5 rounded-lg text-[11px] font-bold transition-all min-w-0 cursor-pointer",
                    conversationFilter === "GENERAL"
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "text-muted-foreground hover:bg-muted",
                  )}
                >
                  <Hash className="size-3 shrink-0" />
                  <span className="truncate">گروه عمومی</span>
                  <span className="text-[10px] opacity-80 tabular-nums">({toFa(generalChannels.length)})</span>
                  {generalUnreadCount > 0 && (
                    <span
                      data-testid="chat-category-general-unread"
                      className="shrink-0 rounded-full bg-rose-600 px-1 text-[9px] font-black leading-4 text-white tabular-nums"
                    >
                      {toFa(generalUnreadCount > 99 ? "99+" : generalUnreadCount)}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={conversationFilter === "PROJECTS"}
                  data-testid="chat-category-projects"
                  onClick={() => {
                    setConversationFilter("PROJECTS");
                    setChannelSearch("");
                    setShowChannelSearch(false);
                  }}
                  className={cn(
                    "relative flex items-center justify-center gap-1 px-1 py-1.5 rounded-lg text-[11px] font-bold transition-all min-w-0 cursor-pointer",
                    conversationFilter === "PROJECTS"
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "text-muted-foreground hover:bg-muted",
                  )}
                >
                  <FolderKanban className="size-3 shrink-0" />
                  <span className="truncate">گروه پروژه</span>
                  <span className="text-[10px] opacity-80 tabular-nums">({toFa(projectChannels.length)})</span>
                  {projectUnreadCount > 0 && (
                    <span
                      data-testid="chat-category-projects-unread"
                      className="shrink-0 rounded-full bg-rose-600 px-1 text-[9px] font-black leading-4 text-white tabular-nums"
                    >
                      {toFa(projectUnreadCount > 99 ? "99+" : projectUnreadCount)}
                    </span>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* فهرست پیمایشی گفتگوها */}
          {sidebarCollapsed ? (
            <div className="min-h-0 flex-1 overflow-y-auto p-2 flex flex-col items-center gap-1.5">
              {generalChannels.map(renderCollapsedChannelButton)}

              {projectChannels.length > 0 && (
                <>
                  <div className="my-1 h-px w-8 shrink-0 bg-border/80" />
                  {projectChannels.map(renderCollapsedChannelButton)}
                </>
              )}

              {otherUsers.length > 0 && (
                <div className="my-1 h-px w-8 shrink-0 bg-border/80" />
              )}

              {otherUsers.map((u) => {
                const isSelected = activeTab === "direct" && selectedUser?.id === u.id;
                const unread = unreadDirect.get(u.id) ?? 0;
                const roleLabel = ROLE_LABELS[u.role] || u.role;
                const tooltipLabel =
                  unread > 0
                    ? `${u.fullName} • ${roleLabel} (${toFa(unread)} خوانده‌نشده)`
                    : `${u.fullName} • ${roleLabel}`;

                return (
                  <Tooltip key={u.id}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedUser(u);
                          setActiveTab("direct");
                          setMobileShowChat(true);
                        }}
                        aria-label={u.fullName}
                        aria-current={isSelected ? "true" : undefined}
                        title={tooltipLabel}
                        className={cn(
                          "relative flex size-10 shrink-0 items-center justify-center rounded-[10px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]",
                          isSelected
                            ? "bg-primary/15 ring-1 ring-primary/40 shadow-xs"
                            : "hover:bg-[var(--fill-quaternary)]",
                        )}
                      >
                        <div className="relative">
                          <ProfileAvatar
                            assetId={u.avatarAssetId}
                            name={u.fullName}
                            className="size-8 border border-primary/20 shadow-2xs"
                            fallbackClassName="text-xs font-bold"
                          />
                          <span className="absolute bottom-0 right-0 size-2 rounded-full bg-emerald-500 ring-2 ring-card" />
                        </div>
                        {unread > 0 && (
                          <span
                            data-testid={`chat-collapsed-user-badge-${u.id}`}
                            className="absolute -top-1 -start-1 flex h-[16px] min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-black leading-none text-white tabular-nums shadow-xs ring-1 ring-card"
                          >
                            {toFa(unread > 99 ? "99+" : unread)}
                          </span>
                        )}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="left" sideOffset={8}>
                      {tooltipLabel}
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-2.5">
              {/* بخش گروه عمومی یا گروه هر پروژه */}
              {(conversationFilter === "GENERAL" || conversationFilter === "PROJECTS") && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between px-2 py-1 text-[11px] font-bold text-muted-foreground">
                    <span className="flex items-center gap-1">
                      {conversationFilter === "PROJECTS" ? (
                        <FolderKanban className="size-3 text-primary" />
                      ) : (
                        <Hash className="size-3 text-primary" />
                      )}
                      {conversationFilter === "PROJECTS" ? "گروه هر پروژه" : "گروه‌های عمومی"}
                    </span>
                    <button
                      type="button"
                      data-testid="chat-channel-search-toggle"
                      onClick={() => {
                        setShowChannelSearch((prev) => {
                          const next = !prev;
                          if (!next) setChannelSearch("");
                          else requestAnimationFrame(() => channelSearchInputRef.current?.focus());
                          return next;
                        });
                      }}
                      aria-label={
                        conversationFilter === "PROJECTS"
                          ? "جستجو در گروه‌های پروژه"
                          : "جستجو در گروه‌های عمومی"
                      }
                      title={
                        conversationFilter === "PROJECTS"
                          ? "جستجو در گروه‌های پروژه"
                          : "جستجو در گروه‌های عمومی"
                      }
                      className={cn(
                        "p-1 rounded-md transition-colors cursor-pointer",
                        showChannelSearch || channelSearch
                          ? "text-primary bg-primary/10"
                          : "text-muted-foreground/70 hover:text-foreground hover:bg-muted/60",
                      )}
                    >
                      <Search className="size-3" />
                    </button>
                  </div>

                  {showChannelSearch && (
                    <div className="relative px-1 mb-1">
                      <Search className="size-3 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <Input
                        ref={channelSearchInputRef}
                        data-testid="chat-channel-search-input"
                        value={channelSearch}
                        onChange={(e) => setChannelSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            setChannelSearch("");
                            setShowChannelSearch(false);
                          }
                        }}
                        placeholder={
                          conversationFilter === "PROJECTS"
                            ? "جستجوی نام پروژه یا کد سفارش..."
                            : "جستجوی کانال یا گروه عمومی..."
                        }
                        className="h-7 ps-7 pe-6 text-[11px] bg-muted/40 border-border/60 rounded-lg"
                      />
                      {channelSearch && (
                        <button
                          type="button"
                          onClick={() => {
                            setChannelSearch("");
                            channelSearchInputRef.current?.focus();
                          }}
                          aria-label="پاک کردن جستجوی گروه"
                          className="absolute end-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <X className="size-3" />
                        </button>
                      )}
                    </div>
                  )}

                  {filteredChannels.length === 0 ? (
                    <p className="px-2 py-4 text-[11px] text-muted-foreground text-center">
                      {conversationFilter === "PROJECTS"
                        ? normalizedChannelQuery
                          ? "گروه پروژه‌ای یافت نشد."
                          : "هنوز گروه پروژه‌ای ایجاد نشده است."
                        : "گروه یا کانالی یافت نشد."}
                    </p>
                  ) : (
                    filteredChannels.map((ch) => {
                    const isSelected = activeTab === "channel" && selectedChannel === ch.id;
                    const unread = unreadChannels.get(ch.id) ?? 0;
                    const subLabel =
                      ch.desc ||
                      (ch.group?.productionOrderCode ? `کد سفارش: ${ch.group.productionOrderCode}` : undefined);

                    return (
                      <button
                        key={ch.id}
                        onClick={() => {
                          setSelectedChannel(ch.id);
                          setActiveTab("channel");
                          setMobileShowChat(true);
                        }}
                        className={cn(
                          "w-full text-start px-2.5 py-2 rounded-xl text-xs font-medium transition-all flex items-center gap-2.5 border",
                          isSelected
                            ? "bg-primary/10 text-primary font-bold border-primary/30 shadow-2xs ring-1 ring-primary/20"
                            : "border-transparent text-muted-foreground hover:bg-card hover:text-foreground"
                        )}
                      >
                        <div className="size-8 rounded-lg bg-card border border-border/80 flex items-center justify-center shrink-0 text-sm shadow-2xs">
                          {ch.icon}
                        </div>
                        <div className="flex flex-col min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-foreground font-semibold">{ch.name}</span>
                            <div className="flex shrink-0 items-center gap-1">
                              {mutedConversationSet.has(ch.id) && (
                                <BellOff
                                  className="size-3 text-muted-foreground"
                                  aria-label="بی‌صدا شده"
                                />
                              )}
                              {unread > 0 && (
                                <span className="rounded-full bg-rose-600 px-1.5 text-[9px] font-black text-white">
                                  {toFa(unread)}
                                </span>
                              )}
                              {!ch.isDefault && (
                                <span
                                  className={cn(
                                    "text-[9px] border px-1 rounded font-bold",
                                    ch.group?.productionOrderId
                                      ? "bg-primary/10 text-primary border-primary/25"
                                      : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
                                  )}
                                >
                                  {ch.group?.productionOrderId ? "پروژه" : "گروه"}
                                </span>
                              )}
                            </div>
                          </div>
                          {subLabel && (
                            <span className="text-[10px] text-muted-foreground font-normal truncate mt-0.5">
                              {subLabel}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                    })
                  )}
                </div>
              )}

              {/* بخش همکاران و پیام مستقیم */}
              {conversationFilter === "DIRECT" && (
                <div className="space-y-1 pt-1">
                  <div className="px-2 py-1 flex items-center justify-between text-[11px] font-bold text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Users className="size-3 text-primary" />
                      همکاران
                    </span>
                    <span className="font-mono text-[10px]">{toFa(filteredUsers.length)} نفر</span>
                  </div>

                  <div className="relative px-1 mb-1.5">
                    <Search className="size-3.5 text-muted-foreground absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="جستجوی نام همکار..."
                      className="h-8 ps-8 text-xs bg-card border-border/80 rounded-lg"
                    />
                  </div>

                  {filteredUsers.length === 0 ? (
                    <p className="px-2 py-4 text-[11px] text-muted-foreground text-center">
                      همکاری یافت نشد.
                    </p>
                  ) : (
                    filteredUsers.map((u) => {
                    const isSelected = activeTab === "direct" && selectedUser?.id === u.id;
                    const unread = unreadDirect.get(u.id) ?? 0;

                    return (
                      <button
                        key={u.id}
                        onClick={() => {
                          setSelectedUser(u);
                          setActiveTab("direct");
                          setMobileShowChat(true);
                        }}
                        className={cn(
                          "w-full text-right p-2.5 rounded-xl text-xs font-medium transition-all flex items-center gap-2.5 border",
                          isSelected
                            ? "bg-primary/10 text-primary font-bold border-primary/30 shadow-2xs ring-1 ring-primary/20"
                            : "border-transparent text-muted-foreground hover:bg-card hover:text-foreground"
                        )}
                      >
                        <div className="relative shrink-0">
                          <ProfileAvatar
                            assetId={u.avatarAssetId}
                            name={u.fullName}
                            className="size-8.5 border border-primary/20 shadow-2xs"
                            fallbackClassName="text-xs font-bold"
                          />
                          <span className="absolute bottom-0 right-0 size-2.5 rounded-full bg-emerald-500 ring-2 ring-card" />
                        </div>
                        <div className="flex flex-col min-w-0 flex-1">
                          <span className="truncate text-foreground font-semibold">{u.fullName}</span>
                          <span className="text-[10px] text-muted-foreground font-mono">
                            {ROLE_LABELS[u.role] || u.role}
                          </span>
                        </div>
                        {unread > 0 && (
                          <span className="shrink-0 rounded-full bg-rose-600 px-1.5 py-0.5 text-[9px] font-black text-white">
                            {toFa(unread)}
                          </span>
                        )}
                      </button>
                    );
                    })
                  )}
                </div>
              )}
            </div>
          )}

          {/* نوار پایینی ستون کناری + دکمه جمع/باز کردن مشابه منوی اصلی */}
          <div
            className={cn(
              "hidden md:flex shrink-0 items-center border-t border-[var(--separator)] bg-card/80 px-3 py-2",
              sidebarCollapsed ? "flex-col justify-center gap-2 px-2" : "justify-between gap-2",
            )}
          >
            {sidebarCollapsed && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => setIsMyAvatarDialogOpen(true)}
                    aria-label="عکس پروفایل من"
                    className="relative flex size-8 items-center justify-center rounded-full hover:ring-2 hover:ring-primary/40 transition-all cursor-pointer"
                  >
                    <ProfileAvatar
                      assetId={myAvatarAssetId}
                      name={currentUser?.fullName || currentUser?.username}
                      className="size-7 border border-primary/25"
                      fallbackClassName="text-[11px]"
                    />
                    <span className="absolute -bottom-0.5 -left-0.5 flex size-3.5 items-center justify-center rounded-full border border-card bg-primary text-primary-foreground shadow-2xs">
                      <Camera className="size-2" />
                    </span>
                  </button>
                </TooltipTrigger>
                <TooltipContent side="left" sideOffset={8}>
                  تغییر عکس پروفایل من
                </TooltipContent>
              </Tooltip>
            )}
            {!sidebarCollapsed && (
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground min-w-0">
                <span className="size-2 shrink-0 rounded-full bg-emerald-500" />
                <span className="truncate font-medium">
                  {toFa(generalChannels.length)} عمومی · {toFa(projectChannels.length)} پروژه · {toFa(otherUsers.length)} همکار
                </span>
              </div>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-testid="chat-sidebar-footer-toggle"
              onClick={toggleSidebarCollapsed}
              aria-expanded={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? "باز کردن ستون گفتگوها" : "جمع کردن ستون گفتگوها"}
              title={sidebarCollapsed ? "باز کردن ستون گفتگوها" : "جمع کردن ستون گفتگوها"}
              className="size-7 shrink-0 rounded-full text-muted-foreground hover:bg-[var(--fill-quaternary)] hover:text-foreground"
            >
              {sidebarCollapsed ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />}
            </Button>
          </div>
        </div>

        {/* دستگیره تغییر عرض ستون گفتگوها (مشابه منوی اصلی) */}
        {!sidebarCollapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="تغییر عرض ستون گفتگوها"
            aria-valuemin={CHAT_SIDEBAR_MIN_WIDTH}
            aria-valuemax={CHAT_SIDEBAR_MAX_WIDTH}
            aria-valuenow={sidebarWidth}
            tabIndex={0}
            data-testid="chat-sidebar-resize-handle"
            title="برای تغییر عرض بکشید (دوبار کلیک برای عرض پیش‌فرض)"
            onPointerDown={handleResizePointerDown}
            onDoubleClick={handleResizeDoubleClick}
            onKeyDown={handleResizeKeyDown}
            className="group/resize absolute inset-y-0 -end-1.5 z-20 hidden w-3 cursor-col-resize touch-none items-center justify-center focus-visible:outline-none md:flex"
          >
            <span
              aria-hidden="true"
              className={cn(
                "h-full w-[2px] rounded-full transition-colors duration-150",
                isResizing
                  ? "bg-primary"
                  : "bg-transparent group-hover/resize:bg-primary/60 group-focus-visible/resize:bg-primary",
              )}
            />
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute top-1/2 -translate-y-1/2 h-9 w-1 rounded-full transition-all duration-150",
                isResizing
                  ? "scale-y-110 bg-primary opacity-100"
                  : "bg-muted-foreground/45 opacity-0 group-hover/resize:opacity-100 group-focus-visible/resize:opacity-100",
              )}
            />
          </div>
        )}
      </aside>

      {/* ───────────────────────── پنل اصلی نمایش گفتگو و پیام‌ها ───────────────────────── */}
      <main
        onDragEnter={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          fileDragDepth.current++;
          setDraggingFiles(true);
        }}
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = fileUploadBusy ? "none" : "copy";
        }}
        onDragLeave={() => {
          fileDragDepth.current = Math.max(0, fileDragDepth.current - 1);
          if (!fileDragDepth.current) setDraggingFiles(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length && !e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          fileDragDepth.current = 0;
          setDraggingFiles(false);
          void addFiles(Array.from(e.dataTransfer.files));
        }}
        className={cn(
          "flex-1 flex flex-col min-w-0 min-h-0 h-full bg-background relative",
          !mobileShowChat ? "hidden md:flex" : "flex"
        )}
      >
        {draggingFiles && (
          <div role="status" className="pointer-events-none absolute inset-3 z-40 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary bg-background/95 text-center">
            <Paperclip className="size-7 text-primary" />
            <strong className="text-sm">{fileUploadBusy ? "لطفاً کمی صبر کنید" : "فایل‌ها را اینجا رها کنید"}</strong>
            <span className="text-xs text-muted-foreground">همهٔ فرمت‌ها، تا ۵ پیوست، هر فایل حداکثر ۱۰ مگابایت</span>
          </div>
        )}
        {/* ۱. نوار سربرگ گفتگو */}
        <div className="h-14 border-b border-border/80 px-4 flex items-center justify-between bg-card shrink-0">
          <div className="flex items-center gap-3">
            {/* دکمه بازگشت در موبایل */}
            <button
              onClick={() => {
                setMobileShowChat(false);
                setSidebarCollapsed(false);
              }}
              className="md:hidden p-1.5 rounded-lg border border-border hover:bg-muted text-foreground flex items-center gap-1 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              <span>لیست گفتگوها</span>
            </button>

            {/* دکمه باز و بسته کردن ستون کناری روی دسکتاپ */}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-testid="chat-sidebar-toggle"
              onClick={toggleSidebarCollapsed}
              aria-expanded={!sidebarCollapsed}
              aria-label={sidebarCollapsed ? "باز کردن ستون گفتگوها" : "جمع کردن ستون گفتگوها"}
              title={sidebarCollapsed ? "باز کردن ستون گفتگوها" : "جمع کردن ستون گفتگوها"}
              className="hidden md:inline-flex size-7 shrink-0 rounded-full text-muted-foreground hover:bg-[var(--fill-quaternary)] hover:text-foreground"
            >
              {sidebarCollapsed ? <ChevronLeft className="size-4" /> : <ChevronRight className="size-4" />}
            </Button>

            {/* اطلاعات کانال یا کاربر فعال */}
            {activeTab === "channel" ? (
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-muted/60 border border-border shadow-2xs flex items-center justify-center text-lg">
                  {currentChannelObj?.icon || "📢"}
                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-black text-foreground">
                    کانال #{currentChannelObj?.name || (selectedChannel.startsWith("group:") ? "گروه کاری" : selectedChannel)}
                  </span>
                  {currentChannelObj?.desc && (
                    <span className="text-[10px] text-muted-foreground truncate max-w-xs sm:max-w-md">
                      {currentChannelObj.desc}
                    </span>
                  )}
                </div>
              </div>
            ) : activeDirectUser ? (
              <div className="flex items-center gap-2.5">
                <div className="relative">
                  <ProfileAvatar
                    assetId={activeDirectUser.avatarAssetId}
                    name={activeDirectUser.fullName}
                    className="size-9 border border-primary/30"
                    fallbackClassName="text-xs font-bold"
                  />
                  <span className="absolute bottom-0 right-0 size-2.5 rounded-full bg-emerald-500 ring-2 ring-card" />
                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-black text-foreground">
                    {activeDirectUser.fullName}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    {ROLE_LABELS[activeDirectUser.role] || activeDirectUser.role} • آنلاین
                  </span>
                </div>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">یک گفتگو را از فهرست انتخاب کنید</span>
            )}
          </div>

          {/* ابزارهای سربرگ: مدیریت گروه سفارشی، جستجو در پیام‌ها و نشانگر اتصال */}
          <div className="flex items-center gap-2">
            {activeTab === "channel" && currentChannelObj?.group?.productionOrderId && (
              <button
                type="button"
                data-testid="chat-header-project-info-btn"
                onClick={() => setIsProjectInfoExpanded((v) => !v)}
                className={cn(
                  "px-2 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer",
                  isProjectInfoExpanded
                    ? "bg-primary/15 text-primary border-primary/30"
                    : "bg-card border-border text-foreground hover:bg-muted",
                )}
              >
                <FolderKanban className="size-3.5 text-primary" />
                <span className="hidden sm:inline">اطلاعات پروژه</span>
              </button>
            )}
            {activeTab === "channel" && currentChannelObj?.isDefault && isCurrentUserManager && (
              <button
                type="button"
                data-testid="chat-edit-default-channel-btn"
                onClick={() => openEditDefaultChannelModal(currentChannelObj)}
                title="ویرایش گروه عمومی"
                aria-label="ویرایش گروه عمومی"
                className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-primary transition-colors cursor-pointer"
              >
                <Pencil className="size-3.5" />
              </button>
            )}
            {activeTab === "channel" && currentChannelObj?.group && (
              (currentChannelObj.group.productionOrderId
                ? Boolean(currentChannelObj.group.canManage) && isCurrentUserManager
                : (currentChannelObj.group.canManage ?? currentChannelObj.group.isCreator)) ? (
                <>
                  <button
                    type="button"
                    onClick={() => openEditGroupModal(currentChannelObj.group!)}
                    title="ویرایش گروه و اعضا"
                    className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-primary transition-colors"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(`گروه «${currentChannelObj.name}» و پیام‌های آن حذف شود؟`)) {
                        deleteGroupMut.mutate(currentChannelObj.group!.id);
                      }
                    }}
                    disabled={deleteGroupMut.isPending}
                    title="حذف گروه"
                    className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-destructive transition-colors"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`از گروه «${currentChannelObj.name}» خارج شوید؟`)) {
                      leaveGroupMut.mutate(currentChannelObj.group!.id);
                    }
                  }}
                  disabled={leaveGroupMut.isPending}
                  title="خروج از گروه"
                  className="p-1.5 rounded-lg border border-border bg-card text-muted-foreground hover:text-destructive transition-colors"
                >
                  <LogOut className="size-3.5" />
                </button>
              )
            )}
            <button
              type="button"
              data-testid="chat-mute-toggle"
              onClick={() => muteMut.mutate(!isCurrentConversationMuted)}
              disabled={muteMut.isPending || (activeTab === "direct" && !selectedUser?.id)}
              title={isCurrentConversationMuted ? "فعال‌کردن صدای این گفتگو" : "بی‌صدا کردن این گفتگو"}
              aria-label={isCurrentConversationMuted ? "فعال‌کردن صدای این گفتگو" : "بی‌صدا کردن این گفتگو"}
              className={cn(
                "p-1.5 rounded-lg border transition-all text-xs flex items-center gap-1 cursor-pointer disabled:opacity-50",
                isCurrentConversationMuted
                  ? "bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/30"
                  : "bg-card border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {isCurrentConversationMuted ? <BellOff className="size-3.5" /> : <Bell className="size-3.5" />}
            </button>

            <button
              type="button"
              data-testid="chat-bookmarks-toggle"
              onClick={() => setShowBookmarksPanel((v) => !v)}
              title="پیام‌های ذخیره‌شده"
              aria-label="پیام‌های ذخیره‌شده"
              className={cn(
                "p-1.5 rounded-lg border transition-all text-xs flex items-center gap-1 cursor-pointer",
                showBookmarksPanel
                  ? "bg-primary/10 text-primary border-primary/30"
                  : "bg-card border-border text-muted-foreground hover:text-foreground",
              )}
            >
              <Bookmark className="size-3.5" />
              <span className="hidden lg:inline text-[11px] font-bold">ذخیره‌شده</span>
            </button>

            <button
              onClick={() => setShowInChatSearch((s) => !s)}
              title="جستجو در پیام‌ها"
              className={cn(
                "p-1.5 rounded-lg border transition-all text-xs flex items-center gap-1",
                showInChatSearch
                  ? "bg-primary/10 text-primary border-primary/30"
                  : "bg-card border-border text-muted-foreground hover:text-foreground"
              )}
            >
              <Search className="size-4" />
              <span className="hidden sm:inline text-[11px] font-bold">جستجو</span>
            </button>

            {isOnline ? (
              <Badge variant="outline" className="hidden sm:inline-flex text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 font-bold">
                متصل به کاردو
              </Badge>
            ) : (
              <Badge
                data-testid="chat-offline-badge"
                variant="outline"
                className="inline-flex items-center gap-1 text-[10px] bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 font-bold"
              >
                <WifiOff className="size-3" />
                <span>آفلاین</span>
              </Badge>
            )}
          </div>
        </div>

        {/* پنل پیام‌های ذخیره‌شدهٔ کاربر (سرورمحور) */}
        {showBookmarksPanel && (
          <div
            data-testid="chat-bookmarks-panel"
            className="px-4 py-2.5 border-b border-border/80 bg-muted/30 shrink-0 max-h-56 overflow-y-auto space-y-2"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-foreground flex items-center gap-1.5">
                <Bookmark className="size-3.5 text-primary" />
                پیام‌های ذخیره‌شده من
              </span>
              <button
                type="button"
                onClick={() => setShowBookmarksPanel(false)}
                className="p-1 text-muted-foreground hover:text-foreground"
                aria-label="بستن پیام‌های ذخیره‌شده"
              >
                <X className="size-3.5" />
              </button>
            </div>
            {bookmarksQ.isLoading ? (
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground py-2">
                <Loader2 className="size-3.5 animate-spin text-primary" />
                <span>در حال دریافت پیام‌های ذخیره‌شده...</span>
              </div>
            ) : bookmarksQ.isError ? (
              <p className="text-[11px] text-destructive">دریافت پیام‌های ذخیره‌شده ناموفق بود.</p>
            ) : (bookmarksQ.data ?? []).length === 0 ? (
              <p className="text-[11px] text-muted-foreground">هنوز پیامی ذخیره نکرده‌اید.</p>
            ) : (
              <div className="space-y-1.5">
                {(bookmarksQ.data ?? []).map((bm) => (
                  <div
                    key={bm.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-xl bg-card border border-border/80 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => bm.message && jumpToMessage(bm.message)}
                      className="min-w-0 flex-1 text-right cursor-pointer hover:text-primary transition-colors"
                    >
                      <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                        <span className="font-bold text-foreground">
                          {bm.message?.sender?.fullName || "همکار"}
                        </span>
                        <span>•</span>
                        <span className="font-mono">{faTime(bm.message?.createdAt)}</span>
                      </div>
                      <p className="truncate text-[11px] mt-0.5">{bm.message?.content || "پیوست"}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => bm.message?.id && handleToggleBookmark(bm.message.id)}
                      title="حذف از ذخیره‌شده‌ها"
                      className="p-1 text-muted-foreground hover:text-destructive shrink-0"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* پنل اطلاعات زنده پروژه در گروه‌های سفارش */}
        {activeTab === "channel" && currentChannelObj?.group?.productionOrderId && (
          <ProjectGroupInfoPanel
            groupId={currentChannelObj.group.id}
            expanded={isProjectInfoExpanded}
            onToggleExpanded={() => setIsProjectInfoExpanded((v) => !v)}
            canAccessOrderPage={isCurrentUserManager}
            onOpenEditGroup={() =>
              currentChannelObj?.group && openEditGroupModal(currentChannelObj.group)
            }
          />
        )}

        {/* کادر جستجوی درون چت + جستجوی سرورمحور تاریخچه */}
        {showInChatSearch && (
          <div className="px-3 py-2 border-b border-border/80 bg-muted/40 space-y-2 shrink-0">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="size-3.5 text-muted-foreground absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="text"
                  placeholder="جستجو در پیام‌های این گفتگو..."
                  value={inChatSearch}
                  onChange={(e) => setInChatSearch(e.target.value)}
                  className="h-8 ps-8 pe-7 text-xs bg-background rounded-lg"
                />
                {inChatSearch && (
                  <button
                    type="button"
                    onClick={() => setInChatSearch("")}
                    className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                data-testid="chat-search-scope-toggle"
                onClick={() => setSearchAllConversations((v) => !v)}
                className={cn(
                  "px-2 py-1 rounded-lg border text-[10px] font-bold shrink-0 cursor-pointer transition-colors",
                  searchAllConversations
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-card border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {searchAllConversations ? "همه گفتگوها" : "همین گفتگو"}
              </button>
              <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                {toFa(messages.length)} پیام
              </span>
            </div>

            {debouncedInChatSearch.length >= 2 && (
              <div
                data-testid="chat-server-search-results"
                className="max-h-40 overflow-y-auto rounded-lg border border-border/70 bg-card p-1.5 space-y-1"
              >
                {serverSearchQ.isFetching ? (
                  <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-muted-foreground">
                    <Loader2 className="size-3 animate-spin text-primary" />
                    <span>در حال جستجو در آرشیو سرور...</span>
                  </div>
                ) : (serverSearchQ.data?.items ?? []).length === 0 ? (
                  <p className="px-2 py-1 text-[11px] text-muted-foreground">
                    نتیجه‌ای در سرور برای «{debouncedInChatSearch}» یافت نشد.
                  </p>
                ) : (
                  (serverSearchQ.data?.items ?? []).map((item: any) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => jumpToMessage(item)}
                      className="w-full text-right px-2 py-1.5 rounded-md hover:bg-muted/70 text-[11px] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-bold text-foreground">
                          {item.sender?.fullName || "همکار"}:{" "}
                        </span>
                        <span className="text-muted-foreground truncate">{item.content}</span>
                      </div>
                      <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                        {faTime(item.createdAt)}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* نوار پیام پین‌شده (سرورمحور) */}
        {currentPinnedMsg && (
          <div
            data-testid="chat-pinned-banner"
            className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 flex items-center justify-between text-xs shrink-0"
          >
            <button
              type="button"
              onClick={() => jumpToMessage(currentPinnedMsg)}
              className="flex items-center gap-2 truncate text-right flex-1 min-w-0 cursor-pointer hover:opacity-85"
            >
              <Pin className="size-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <div className="truncate text-foreground">
                <span className="font-bold text-amber-600 dark:text-amber-400 ml-1">
                  پیام سنجاق‌شده
                  {serverPins.length > 1 ? ` (${toFa(serverPins.length)})` : ""}:
                </span>
                <span>{currentPinnedMsg.content}</span>
              </div>
            </button>
            <button
              type="button"
              onClick={() => togglePinMessage(currentPinnedMsg)}
              title="حذف سنجاق"
              className="text-muted-foreground hover:text-foreground p-1 shrink-0"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {/* نوار موضوع فعال گفتگو (چت متمرکز روی یک پرونده یا سفارش) */}
        {activeTopic && (
          <div
            data-testid="chat-active-topic-banner"
            className="px-4 py-2 bg-primary/8 border-b border-primary/20 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0"
          >
            <div className="flex items-center gap-2 min-w-0">
              <MessageCircle className="size-3.5 text-primary shrink-0" />
              <span className="font-bold text-primary shrink-0">موضوع فعال گفتگو:</span>
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-card border border-border/80 font-bold shrink-0">
                {activeTopic.code}
              </span>
              <span className="font-semibold text-foreground truncate">{activeTopic.name}</span>
              {activeTopic.status && (
                <span className="text-[10px] text-muted-foreground hidden sm:inline">
                  ({activeTopic.status})
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setFilterByActiveTopic((v) => !v)}
                className={cn(
                  "inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer",
                  filterByActiveTopic
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-card text-foreground border-border hover:bg-muted",
                )}
              >
                <Filter className="size-3" />
                <span>
                  {filterByActiveTopic
                    ? "نمایش همه پیام‌ها"
                    : `فقط پیام‌های این مورد (${toFa(activeTopicMessageCount)})`}
                </span>
              </button>
              <Link
                href={activeTopic.url}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground text-[11px] font-bold"
              >
                <span>مشاهده</span>
                <ExternalLink className="size-3" />
              </Link>
              <button
                type="button"
                onClick={() => {
                  setActiveTopic(null);
                  setFilterByActiveTopic(false);
                }}
                title="بستن موضوع گفتگو"
                aria-label="بستن موضوع گفتگو"
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* ۲. کانتینر اسکرول پیام‌ها (کاملاً داخلی و بدون تأثیر روی صفحه بیرونی) */}
        <div
          ref={scrollContainerRef}
          className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5 space-y-4"
        >
          {canLoadOlder && (
            <div className="flex justify-center pb-1">
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1.5 text-[11px] font-bold"
                onClick={loadOlderMessages}
                disabled={olderLoading}
              >
                {olderLoading ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <History className="size-3" />
                )}
                بارگذاری پیام‌های قدیمی‌تر
              </Button>
            </div>
          )}
          {(activeTab === "channel" ? channelMessagesQ.isLoading : directMessagesQ.isLoading) &&
          messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-muted-foreground gap-2 py-12">
              <Loader2 className="size-6 animate-spin text-primary" />
              <p className="text-xs font-bold">در حال دریافت پیام‌ها از سرور...</p>
            </div>
          ) : (activeTab === "channel" ? channelMessagesQ.isError : directMessagesQ.isError) &&
            messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-muted-foreground gap-2.5 py-12 text-center">
              <AlertCircle className="size-7 text-destructive" />
              <p className="text-xs font-bold text-foreground">
                {Number(((activeTab === "channel" ? channelMessagesQ.error : directMessagesQ.error) as any)?.status) === 403 ||
                Number(((activeTab === "channel" ? channelMessagesQ.error : directMessagesQ.error) as any)?.status) === 404
                  ? "شما به این گفتگو دسترسی ندارید یا عضویت شما لغو شده است."
                  : "دریافت پیام‌ها با خطا مواجه شد."}
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  activeTab === "channel" ? channelMessagesQ.refetch() : directMessagesQ.refetch()
                }
              >
                تلاش مجدد
              </Button>
            </div>
          ) : messages.length === 0 && activeConversationOutbox.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-muted-foreground gap-2.5 py-12">
              <div className="size-14 rounded-2xl bg-muted/40 flex items-center justify-center border border-border/80">
                <MessageSquare className="size-7 text-muted-foreground/40" />
              </div>
              <p className="text-xs font-bold text-foreground">هنوز پیامی در این گفتگو ارسال نشده است.</p>
              <p className="text-[11px] text-muted-foreground">نخستین پیام یا نقشه کارگاهی را از کادر زیر ارسال نمایید.</p>
            </div>
          ) : (
            <>
              {messages.map((m: any) => {
                const isMe = m.senderId === currentUser?.id;
                const serverReactions: ChatReactionSummary[] = Array.isArray(m.reactions)
                  ? m.reactions
                  : [];
                const isHighlighted = highlightedMessageId === m.id;

                return (
                  <div
                    key={m.id}
                    data-message-id={m.id}
                    className={cn(
                      "flex flex-col max-w-[85%] sm:max-w-[75%] group relative transition-all rounded-2xl",
                      isMe ? "ms-auto items-end" : "me-auto items-start",
                      isHighlighted && "ring-2 ring-amber-400/80 ring-offset-2 ring-offset-background",
                    )}
                  >
                    {!isMe && (
                      <div className="flex items-center gap-1.5 mb-1 px-1">
                        <ProfileAvatar
                          assetId={m.sender?.avatarAssetId ?? usersById.get(m.senderId)?.avatarAssetId}
                          name={m.sender?.fullName || "همکار"}
                          className="size-5.5 border border-primary/20"
                          fallbackClassName="text-[10px] font-bold"
                        />
                        <span className="text-[11px] font-bold text-foreground">
                          {m.sender?.fullName || "همکار"}
                        </span>
                        {m.sender?.employee?.jobTitle && (
                          <span className="text-[10px] text-muted-foreground font-normal">
                            ({m.sender.employee.jobTitle})
                          </span>
                        )}
                      </div>
                    )}

                    {/* بالن پیام */}
                    <div
                      className={cn(
                        "max-w-full p-3 rounded-2xl text-xs leading-relaxed shadow-xs break-words space-y-2 relative transition-all",
                        isMe
                          ? "bg-primary text-primary-foreground rounded-ee-xs"
                          : "bg-card text-foreground rounded-es-xs border border-border/80"
                      )}
                    >
                      {/* پیش‌نمایش پیام مرجع در پاسخ ساختاری (replyToId) */}
                      {m.replyTo && (
                        <button
                          type="button"
                          onClick={() => jumpToMessage({ id: m.replyTo.id })}
                          className={cn(
                            "w-full text-right px-2.5 py-1.5 rounded-xl border-s-2 text-[11px] transition-opacity hover:opacity-90 cursor-pointer",
                            isMe
                              ? "bg-primary-foreground/15 border-primary-foreground/60 text-primary-foreground"
                              : "bg-muted/60 border-primary text-foreground",
                          )}
                        >
                          <div className="font-bold text-[10px] opacity-90">
                            پاسخ به {m.replyTo.sender?.fullName || "همکار"}
                          </div>
                          <div className="truncate opacity-80">
                            {m.replyTo.content || "پیوست"}
                          </div>
                        </button>
                      )}
                    {/* پیوست‌ها (ارجاع پرونده/سفارش، عکس‌ها، صوت‌ها و فایل‌ها) */}
                    {m.attachments && Array.isArray(m.attachments) && m.attachments.length > 0 && (
                      <div className="space-y-1.5 pb-1">
                        {m.attachments
                          .filter((att: any) => att?.type === "reference")
                          .map((att: ChatReferenceItem, idx: number) => (
                            <ChatReferenceCard
                              key={`ref-${idx}-${att.entityType}-${att.entityId}`}
                              reference={att}
                              isMe={isMe}
                              isActiveTopic={
                                !!activeTopic &&
                                referenceKey(activeTopic) === referenceKey(att)
                              }
                              onFocusTopic={(ref) => {
                                setActiveTopic(ref);
                                setFilterByActiveTopic(true);
                                textInputRef.current?.focus();
                              }}
                              onAttachReference={(ref) => {
                                attachReference(ref);
                                textInputRef.current?.focus();
                              }}
                            />
                          ))}
                        {m.attachments
                          .filter((att: any) => att?.type !== "reference")
                          .map((att: any, idx: number) => {
                            if (att.type === "image") {
                              return (
                                <div
                                  key={idx}
                                  className="rounded-xl overflow-hidden border border-border/40 cursor-pointer group/img relative max-w-sm"
                                  onClick={() => setLightboxImage({ url: att.url, title: att.name || "تصویر پیوست کارگاهی" })}
                                >
                                  <AuthChatImage
                                    url={att.url}
                                    alt={att.name || "پیوست"}
                                    className="max-h-60 w-full object-cover transition-transform group-hover/img:scale-102"
                                  />
                                  <div className="absolute inset-0 bg-black/30 opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center text-white gap-2">
                                    <Maximize2 className="size-4" />
                                    <span className="text-[11px] font-bold">بزرگ‌نمایی تصویر</span>
                                  </div>
                                </div>
                              );
                            }

                            if (att.type === "audio") {
                              return (
                                <AuthChatAudio
                                  key={idx}
                                  url={att.url}
                                  duration={att.duration}
                                />
                              );
                            }

                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => handleDownloadAttachment(att.url, att.name || "attachment")}
                                className="flex items-center gap-2 p-2 rounded-xl bg-muted/40 border border-border/60 hover:bg-muted/70 transition-colors w-full text-right cursor-pointer"
                                title="دانلود فایل پیوست"
                              >
                                <FileText className="size-4 text-primary shrink-0" />
                                <span className="truncate flex-1 font-mono text-[11px]">{att.name || "فایل پیوست"}</span>
                                {att.size && (
                                  <span className="text-[10px] text-muted-foreground font-mono shrink-0">{att.size}</span>
                                )}
                                <Download className="size-3.5 text-muted-foreground shrink-0" />
                              </button>
                            );
                          })}
                      </div>
                    )}

                    {/* متن پیام با برجسته‌سازی #ارجاع و @منشن */}
                    <p className="whitespace-pre-line leading-relaxed select-text">
                      {splitMessageTokens(m.content || "").map((part, idx) =>
                        part.type === "text" ? (
                          <React.Fragment key={idx}>{part.value}</React.Fragment>
                        ) : (
                          <span
                            key={idx}
                            className={cn(
                              "inline-block font-bold rounded px-1 py-0.2 mx-0.5",
                              isMe
                                ? "bg-primary-foreground/20 text-primary-foreground"
                                : part.type === "hash"
                                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                  : "bg-primary/15 text-primary",
                            )}
                          >
                            {part.value}
                          </span>
                        ),
                      )}
                    </p>

                    {/* منوی شناور ریپلای، پین و ری‌اکشن */}
                    <div
                      className={cn(
                        "absolute top-1 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 bg-card border border-border shadow-xs px-1.5 py-0.5 rounded-lg text-muted-foreground z-10",
                        isMe ? "left-1" : "right-1"
                      )}
                    >
                      <button
                        onClick={() => {
                          setReplyingTo(m);
                          textInputRef.current?.focus();
                        }}
                        title="پاسخ به این پیام"
                        className="hover:text-primary p-1"
                      >
                        <Reply className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePinMessage(m)}
                        title={m.isPinned ? "برداشتن سنجاق" : "سنجاق کردن پیام"}
                        className={cn("p-1", m.isPinned ? "text-amber-500" : "hover:text-amber-500")}
                      >
                        <Pin className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleBookmark(m.id)}
                        title={m.isBookmarked ? "حذف از ذخیره‌شده‌ها" : "ذخیره پیام"}
                        className={cn("p-1", m.isBookmarked ? "text-primary" : "hover:text-primary")}
                      >
                        <Bookmark className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddReaction(m.id, "👍")}
                        className="hover:scale-125 transition-transform p-0.5 text-xs"
                      >
                        👍
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddReaction(m.id, "❤️")}
                        className="hover:scale-125 transition-transform p-0.5 text-xs"
                      >
                        ❤️
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddReaction(m.id, "🔥")}
                        className="hover:scale-125 transition-transform p-0.5 text-xs"
                      >
                        🔥
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddReaction(m.id, "✅")}
                        className="hover:scale-125 transition-transform p-0.5 text-xs"
                      >
                        ✅
                      </button>
                    </div>
                  </div>

                  {/* واکنش‌های ثبت‌شده روی سرور */}
                  {serverReactions.length > 0 && (
                    <div className="flex items-center gap-1 mt-1 px-1 flex-wrap">
                      {serverReactions.map((r) => (
                        <button
                          key={r.emoji}
                          type="button"
                          onClick={() => handleAddReaction(m.id, r.emoji)}
                          className={cn(
                            "flex items-center gap-1 border px-1.5 py-0.5 rounded-full text-[11px] shadow-2xs transition-colors cursor-pointer",
                            r.reactedByMe
                              ? "bg-primary/15 border-primary/40 text-primary"
                              : "bg-card border-border/80 hover:border-primary/40",
                          )}
                        >
                          <span>{r.emoji}</span>
                          <span className="font-mono text-[10px] font-bold">{toFa(r.count)}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* زمان ارسال و وضعیت واقعی تأیید سرور / خوانده‌شدن DM */}
                  <div className="flex items-center gap-1 text-[10px] text-muted-foreground mt-1 px-1 font-mono">
                    {isMe && isCurrentUserManager && !isKioskSessionExpired && (
                      <button
                        type="button"
                        className="rounded-md p-1.5 hover:bg-muted hover:text-primary focus-visible:outline-primary"
                        title="ویرایش پیام"
                        aria-label="ویرایش پیام"
                        onClick={() => setEditingMessage({ id: m.id, content: m.content, hasAttachments: !!m.attachments?.length })}
                      >
                        <Pencil className="size-3.5" />
                      </button>
                    )}
                    {m.editedAt && <span className="font-sans" title={`${faDate(m.editedAt)}، ${faTime(m.editedAt)}`}>ویرایش‌شده</span>}
                    <span>{faTime(m.createdAt)}</span>
                    {isMe &&
                      (activeTab === "direct" && (m.isRead || m.readAt) ? (
                        <span
                          title={m.readAt ? `خوانده‌شده در ${faTime(m.readAt)}` : "خوانده‌شده"}
                          className="inline-flex items-center"
                        >
                          <CheckCheck className="size-3 text-sky-500" />
                        </span>
                      ) : (
                        <span title="ثبت‌شده در سرور" className="inline-flex items-center">
                          <Check className="size-3 text-muted-foreground" />
                        </span>
                      ))}
                  </div>
                </div>
              );
            })}

              {/* پیام‌های صف ارسال آفلاین (تا پیش از تأیید سرور هرگز تیک ارسال نمی‌گیرند) */}
              {activeConversationOutbox.map((queued) => (
                <div
                  key={queued.clientMessageId}
                  data-testid={`chat-outbox-item-${queued.clientMessageId}`}
                  className="flex flex-col max-w-[85%] sm:max-w-[75%] ms-auto items-end opacity-90"
                >
                  <div
                    className={cn(
                      "p-3 rounded-2xl rounded-ee-xs text-xs leading-relaxed border space-y-1.5",
                      queued.status === "FAILED"
                        ? "bg-rose-500/10 border-rose-500/40 text-foreground"
                        : "bg-amber-500/10 border-amber-500/35 text-foreground",
                    )}
                  >
                    {queued.replyPreview && (
                      <div className="px-2 py-1 rounded-lg bg-background/60 border-s-2 border-amber-500 text-[10px]">
                        <span className="font-bold">پاسخ به {queued.replyPreview.senderName}: </span>
                        <span className="truncate">{queued.replyPreview.content}</span>
                      </div>
                    )}
                    <p className="whitespace-pre-line">{queued.content}</p>
                    {Array.isArray(queued.attachments) && queued.attachments.length > 0 && (
                      <p className="text-[10px] text-muted-foreground font-mono">
                        {toFa(queued.attachments.length)} پیوست در انتظار تأیید سرور
                      </p>
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/50 text-[10px]">
                      <span className="inline-flex items-center gap-1 font-bold">
                        {queued.status === "FAILED" ? (
                          <>
                            <AlertCircle className="size-3 text-rose-600" />
                            <span className="text-rose-600">
                              ارسال ناموفق{queued.error ? `: ${queued.error}` : ""}
                            </span>
                          </>
                        ) : (
                          <>
                            <Clock className="size-3 text-amber-600" />
                            <span className="text-amber-700 dark:text-amber-300">
                              در صف ارسال (در انتظار تأیید سرور)
                            </span>
                          </>
                        )}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleRetryOutboxItem(queued)}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-card border border-border hover:text-primary cursor-pointer font-bold"
                        >
                          <RotateCcw className="size-3" />
                          <span>تلاش مجدد</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDiscardOutboxItem(queued.clientMessageId)}
                          className="px-1.5 py-0.5 rounded bg-card border border-border hover:text-destructive cursor-pointer font-bold"
                        >
                          حذف
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>

        {/* ۳. نوار پایینی ورودی پیام، دستورات سریع (/)، ارجاعات (#/@)، پیوست و ارسال */}
        <div className="relative p-3 sm:p-3.5 border-t border-border/80 bg-card shrink-0 space-y-2">
          {/* پاپ‌اور شناور دستورات اسلش (/) و انتخاب سفارش/پرونده/همکار (# و @) */}
          {activeTrigger && (
            <div
              data-testid="chat-trigger-popover"
              className="absolute bottom-full inset-x-3 mb-2 z-30 rounded-2xl border border-border bg-card shadow-2xl overflow-hidden animate-in fade-in-50 slide-in-from-bottom-2"
            >
              <div className="px-3 py-2 border-b border-border/70 bg-muted/40 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-1.5 font-bold text-foreground">
                  {activeTrigger.trigger === "/" ? (
                    <>
                      <Terminal className="size-3.5 text-primary" />
                      <span>دستورات سریع پیام‌رسان (/)</span>
                    </>
                  ) : activeTrigger.trigger === "#" ? (
                    <>
                      <Hash className="size-3.5 text-amber-500" />
                      <span>انتخاب سفارش یا پرونده (#)</span>
                    </>
                  ) : (
                    <>
                      <AtSign className="size-3.5 text-primary" />
                      <span>انتخاب همکار، پرونده یا سفارش (@)</span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  {(activeTrigger.trigger === "#" || activeTrigger.trigger === "@") && (
                    <>
                      {(
                        [
                          { id: "all", label: "همه" },
                          { id: "orders", label: "سفارش و فاکتور" },
                          { id: "cases", label: "پرونده و مشتری" },
                          { id: "inventory", label: "کالا" },
                          { id: "workshop", label: "دستگاه" },
                          { id: "hr", label: "مرخصی" },
                          ...(activeTrigger.trigger === "@"
                            ? [{ id: "staff" as const, label: "همکاران" }]
                            : []),
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setPickerScope(tab.id)}
                          className={cn(
                            "px-2 py-0.5 rounded-lg text-[10px] font-bold transition-colors cursor-pointer",
                            pickerScope === tab.id
                              ? "bg-primary text-primary-foreground"
                              : "bg-card text-muted-foreground hover:text-foreground border border-border/60",
                          )}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setDismissedTriggerKey(triggerSignature)}
                    aria-label="بستن منوی سریع"
                    className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              </div>

              <div className="max-h-64 overflow-y-auto p-1.5 space-y-1">
                {activeTrigger.trigger !== "/" && referencesQ.isFetching && popoverItems.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
                    <Loader2 className="size-4 animate-spin text-primary" />
                    <span>در حال جستجو در پرونده‌ها و سفارش‌ها...</span>
                  </div>
                ) : popoverItems.length === 0 ? (
                  <div className="py-5 text-center text-xs text-muted-foreground">
                    موردی مطابق «{activeTrigger.query || "..."}» یافت نشد.
                  </div>
                ) : (
                  popoverItems.map((entry, idx) => {
                    const isActive = idx === activeItemIndex;
                    if (entry.kind === "command") {
                      const cmd = entry.command;
                      return (
                        <button
                          key={entry.key}
                          type="button"
                          onMouseEnter={() => setActiveItemIndex(idx)}
                          onClick={() => handleSelectSlashCommand(cmd)}
                          className={cn(
                            "w-full text-right px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer",
                            isActive ? "bg-primary/12 text-foreground" : "hover:bg-muted/70 text-foreground",
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="font-mono font-bold text-[11px] px-2 py-0.5 rounded-lg bg-primary/10 text-primary shrink-0">
                              {cmd.command}
                            </span>
                            <div className="min-w-0">
                              <p className="font-bold truncate">{cmd.title}</p>
                              <p className="text-[10px] text-muted-foreground truncate">{cmd.description}</p>
                            </div>
                          </div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-muted text-muted-foreground shrink-0">
                            {cmd.badge}
                          </span>
                        </button>
                      );
                    }

                    if (entry.kind === "staff") {
                      const u = entry.user;
                      return (
                        <button
                          key={entry.key}
                          type="button"
                          onMouseEnter={() => setActiveItemIndex(idx)}
                          onClick={() => handleSelectColleague(u)}
                          className={cn(
                            "w-full text-right px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer",
                            isActive ? "bg-primary/12 text-foreground" : "hover:bg-muted/70 text-foreground",
                          )}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ProfileAvatar
                              assetId={u.avatarAssetId}
                              name={u.fullName}
                              className="size-7 shrink-0"
                              fallbackClassName="text-[11px] font-bold"
                            />
                            <div className="min-w-0">
                              <p className="font-bold truncate">{u.fullName}</p>
                              <p className="text-[10px] text-muted-foreground font-mono">
                                {ROLE_LABELS[u.role] || u.role}
                              </p>
                            </div>
                          </div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-primary/10 text-primary shrink-0">
                            همکار
                          </span>
                        </button>
                      );
                    }

                    const ref = entry.reference;
                    const meta = getReferenceEntityMeta(ref.entityType);
                    const RefIcon = meta.icon;
                    return (
                      <div
                        key={entry.key}
                        onMouseEnter={() => setActiveItemIndex(idx)}
                        className={cn(
                          "w-full px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 text-xs transition-colors",
                          isActive ? "bg-primary/12 text-foreground" : "hover:bg-muted/70 text-foreground",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectReference(ref)}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-right cursor-pointer"
                        >
                          <div className="size-8 rounded-lg bg-card border border-border/80 flex items-center justify-center shrink-0 text-primary">
                            <RefIcon className="size-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className={cn("text-[9px] font-bold px-1.5 py-0.2 rounded border shrink-0", meta.badgeClass)}>
                                {meta.label}
                              </span>
                              <span className="font-mono text-[10px] text-muted-foreground font-bold shrink-0">
                                {ref.code}
                              </span>
                              <span className="font-bold truncate text-foreground">{ref.name}</span>
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-muted-foreground mt-0.5 truncate">
                              {ref.subtitle && <span>{ref.subtitle}</span>}
                              {ref.status && <span>• {ref.status}</span>}
                              {ref.meta && <span className="font-mono">• {ref.meta}</span>}
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSelectReference(ref, { startTopic: true })}
                          title="شروع گفتگو روی این مورد"
                          className="px-2 py-1 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary text-[10px] font-bold shrink-0 cursor-pointer"
                        >
                          چت روی مورد
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* پیش‌نمایش ریپلای */}
          {replyingTo && (
            <div className="p-2 rounded-xl bg-muted/60 border border-border/80 flex items-center justify-between text-xs animate-in fade-in-50">
              <div className="flex items-center gap-2 truncate">
                <Reply className="size-3.5 text-primary shrink-0" />
                <span className="text-muted-foreground truncate">
                  پاسخ به <strong className="text-foreground">{replyingTo.sender?.fullName || "همکار"}</strong>: «{replyingTo.content.slice(0, 40)}...»
                </span>
              </div>
              <button onClick={() => setReplyingTo(null)} className="text-muted-foreground hover:text-foreground p-1">
                <X className="size-3.5" />
              </button>
            </div>
          )}

          {/* چیپ‌های پرونده‌ها و سفارش‌های انتخاب‌شده برای ارسال با پیام */}
          {attachedReferences.length > 0 && (
            <div
              data-testid="chat-attached-references"
              className="flex flex-wrap items-center gap-1.5 p-2 rounded-xl bg-amber-500/8 border border-amber-500/20"
            >
              {attachedReferences.map((ref) => {
                const meta = getReferenceEntityMeta(ref.entityType);
                const RefIcon = meta.icon;
                return (
                  <div
                    key={referenceKey(ref)}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-card border border-border text-[11px] shadow-2xs"
                  >
                    <RefIcon className="size-3 text-primary shrink-0" />
                    <span className="font-mono text-[10px] font-bold text-muted-foreground">{ref.code}</span>
                    <span className="font-bold text-foreground max-w-[160px] truncate">{ref.name}</span>
                    <button
                      type="button"
                      onClick={() => setActiveTopic(ref)}
                      title="گفتگو روی این مورد"
                      className="text-[10px] text-primary hover:underline px-1 cursor-pointer"
                    >
                      شروع گفتگو
                    </button>
                    <button
                      type="button"
                      onClick={() => removeAttachedReference(ref)}
                      aria-label={`حذف ${ref.name}`}
                      className="text-muted-foreground hover:text-destructive p-0.5 cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* پیش‌نمایش چند پیوست انتخاب‌شده (عکس + ویس + فایل تا ۵ مورد در یک پیام) */}
          {pendingAttachments.length > 0 && (
            <div
              data-testid="chat-pending-attachments"
              className="flex flex-wrap gap-2 p-2 rounded-xl bg-primary/5 border border-primary/20 text-xs animate-in fade-in-50"
            >
              {pendingAttachments.map((att, idx) => (
                <div
                  key={`${att.url}-${idx}`}
                  className="flex items-center gap-2 p-1.5 pe-2 rounded-lg bg-card border border-border/80 shadow-2xs max-w-full"
                >
                  {att.type === "image" ? (
                    <AuthChatImage
                      url={att.url}
                      alt={att.name || "پیش‌نمایش"}
                      className="size-9 rounded-md object-cover border border-primary/30 shrink-0"
                    />
                  ) : att.type === "audio" ? (
                    <Mic className="size-5 text-primary shrink-0" />
                  ) : (
                    <FileText className="size-5 text-primary shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="font-bold text-foreground text-[11px] truncate max-w-[160px]">
                      {att.name}
                    </p>
                    <p className="text-[10px] text-muted-foreground font-mono">
                      {[att.duration, att.size].filter(Boolean).join(" • ")}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setPendingAttachments((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label={`حذف ${att.name}`}
                    className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-destructive shrink-0"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* پاپ‌اور انتخاب اموجی سریع */}
          {showEmojiPicker && (
            <div className="p-2 rounded-xl bg-card border border-border shadow-lg flex items-center gap-1.5 overflow-x-auto">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    setMessageText((prev) => prev + em);
                    setShowEmojiPicker(false);
                    textInputRef.current?.focus();
                  }}
                  className="size-8 rounded-lg hover:bg-muted text-base flex items-center justify-center transition-transform hover:scale-120"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          {/* کادر ورود متن و دکمه‌های اقدام */}
          <div className="flex items-center gap-2">
            <input
              type="file"
              multiple
              ref={fileInputRef}
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                void addFiles(files);
              }}
              className="hidden"
            />

            {/* پیوست فایل و تصویر */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={fileUploadBusy}
              title="پیوست فایل با هر فرمت، با انتخاب یا کشیدن و رها کردن (حداکثر ۱۰ مگابایت برای هر فایل)"
              className="p-2.5 rounded-xl border border-border/80 bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-colors shrink-0 disabled:opacity-50"
            >
              {isUploadingAttachment ? <Loader2 className="size-4 animate-spin text-primary" /> : <Paperclip className="size-4" />}
            </button>

            {/* دکمه انتخاب اموجی */}
            <button
              type="button"
              onClick={() => setShowEmojiPicker((p) => !p)}
              title="افزودن اموجی"
              className={cn(
                "p-2.5 rounded-xl border border-border/80 bg-background hover:bg-muted transition-colors shrink-0",
                showEmojiPicker ? "text-primary border-primary/40 bg-primary/10" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Smile className="size-4" />
            </button>

            {/* دکمه دستورات سریع اسلش (/) */}
            <button
              type="button"
              data-testid="chat-slash-trigger"
              onClick={() => openQuickTrigger("/")}
              title="دستورات سریع (/)"
              aria-label="دستورات سریع"
              className={cn(
                "p-2.5 rounded-xl border border-border/80 bg-background hover:bg-muted transition-colors shrink-0",
                activeTrigger?.trigger === "/" ? "text-primary border-primary/40 bg-primary/10" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Slash className="size-4" />
            </button>

            {/* دکمه انتخاب پرونده و سفارش (#) */}
            <button
              type="button"
              data-testid="chat-hash-trigger"
              onClick={() => openQuickTrigger("#", "all")}
              title="ارجاع سفارش یا پرونده (#)"
              aria-label="ارجاع سفارش یا پرونده"
              className={cn(
                "p-2.5 rounded-xl border border-border/80 bg-background hover:bg-muted transition-colors shrink-0",
                activeTrigger?.trigger === "#" ? "text-amber-600 border-amber-500/40 bg-amber-500/10" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Hash className="size-4" />
            </button>

            {/* فیلد ورودی متن پیام */}
            <Input
              ref={textInputRef}
              value={messageText}
              onChange={(e) => {
                setMessageText(e.target.value);
                setCursorPos(e.target.selectionStart ?? e.target.value.length);
                setDismissedTriggerKey(null);
              }}
              onClick={(e) => {
                setCursorPos(e.currentTarget.selectionStart ?? e.currentTarget.value.length);
              }}
              onKeyUp={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") {
                  setCursorPos(e.currentTarget.selectionStart ?? e.currentTarget.value.length);
                }
              }}
              onKeyDown={handleKeyDown}
              placeholder={
                activeTab === "channel"
                  ? `پیام در کانال #${currentChannelObj?.name || selectedChannel}... (Enter برای ارسال)`
                  : `پیام مستقیم به ${selectedUser?.fullName || "همکار"}...`
              }
              className="flex-1 text-xs h-10 bg-background border-border/80 rounded-xl"
            />

            {/* نوار وضعیت ضبط ویس + لغو */}
            {isRecordingVoice && (
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 text-[11px] font-mono shrink-0">
                <span>{formatVoiceDuration(recordingSeconds)}</span>
                <button
                  type="button"
                  onClick={handleCancelVoiceRecording}
                  title="لغو ضبط"
                  className="hover:text-rose-800"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            )}

            {/* دکمه ضبط ویس */}
            <button
              type="button"
              onClick={handleSendVoiceMessage}
              disabled={isUploadingVoice || isUploadingAttachment}
              title={isRecordingVoice ? "پایان ضبط و ارسال ویس" : "ضبط یادداشت صوتی کارگاهی"}
              className={cn(
                "p-2.5 rounded-xl border transition-all shrink-0 disabled:opacity-50",
                isRecordingVoice
                  ? "bg-rose-500 text-white border-rose-600 animate-pulse"
                  : "border-border/80 bg-background hover:bg-muted text-muted-foreground hover:text-foreground"
              )}
            >
              {isUploadingVoice ? <Loader2 className="size-4 animate-spin text-primary" /> : <Mic className="size-4" />}
            </button>

            {/* دکمه ارسال نهایی */}
            <Button
              onClick={handleSendMessage}
              disabled={
                sendMut.isPending ||
                isUploadingAttachment ||
                isUploadingVoice ||
                (!messageText.trim() && pendingAttachments.length === 0 && attachedReferences.length === 0 && !activeTopic)
              }
              size="sm"
              className="h-10 px-4 bg-primary text-primary-foreground font-bold gap-1.5 shadow-xs rounded-xl shrink-0"
            >
              <Send className="size-3.5" />
              <span className="hidden sm:inline">ارسال</span>
            </Button>
          </div>
        </div>
      </main>

      {editingMessage && (
        <EditMessageDialog
          message={editingMessage}
          onClose={() => setEditingMessage(null)}
          onSaved={(updated) => {
            const refresh = (m: any) => {
              if (m?.id === updated.id) return { ...m, ...updated };
              if (m?.replyTo?.id === updated.id) return { ...m, replyTo: { ...m.replyTo, ...updated } };
              return m;
            };
            const key = activeTab === "channel"
              ? ["channel-messages", currentUser?.id, selectedChannel]
              : ["direct-messages", currentUser?.id, selectedUser?.id];
            queryClient.setQueryData<any[]>(key, (rows) => rows?.map(refresh));
            setOlderStore((prev) => {
              const page = prev[conversationKey];
              return page ? { ...prev, [conversationKey]: { ...page, messages: page.messages.map(refresh) } } : prev;
            });
            setReplyingTo(refresh);
            setEditingMessage(null);
            invalidateActiveMessages();
            for (const query of ["chat-pins", "chat-bookmarks", "chat-server-search"]) {
              queryClient.invalidateQueries({ queryKey: [query, currentUser?.id] });
            }
          }}
        />
      )}

      {/* ───────────────────────── مدال ساخت / ویرایش گروه کاری ───────────────────────── */}
      {newGroupModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4 animate-in fade-in-50 zoom-in-95">
            <div className="flex items-center justify-between border-b border-border/80 pb-3">
              <h3 className="font-bold text-base text-foreground flex items-center gap-2">
                <Users className="size-5 text-primary" />
                {editingDefaultChannelId
                  ? "ویرایش گروه عمومی"
                  : editingGroupId
                    ? "ویرایش گروه / کانال کاری"
                    : "ساخت گروه / کانال کاری جدید"}
              </h3>
              <button
                onClick={() => {
                  setNewGroupModalOpen(false);
                  setEditingGroupId(null);
                  setEditingDefaultChannelId(null);
                }}
                className="text-muted-foreground hover:text-foreground text-sm p-1"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="text-foreground block mb-1 font-bold">نام گروه:</label>
                <Input
                  value={newGroupForm.name}
                  onChange={(e) => setNewGroupForm({ ...newGroupForm, name: e.target.value })}
                  placeholder="هماهنگی برش CNC یا تیم نصاب‌های پاسداران"
                  className="bg-muted/40 text-xs rounded-xl"
                />
              </div>

              <div>
                <label className="text-foreground block mb-1 font-bold">هدف و شرح کاربری:</label>
                <Input
                  value={newGroupForm.desc}
                  onChange={(e) => setNewGroupForm({ ...newGroupForm, desc: e.target.value })}
                  placeholder="شرح کوتاه موضوع گروه برای اعضا..."
                  className="bg-muted/40 text-xs rounded-xl"
                />
              </div>

              <div>
                <label className="text-foreground block mb-1 font-bold">انتخاب نشان / آیکون گروه:</label>
                <div className="flex items-center gap-2 flex-wrap">
                  {["📢", "🔨", "💼", "📦", "📐", "🎨", "🚚", "⚙️", "🏢", "👥"].map((ico) => (
                    <button
                      key={ico}
                      type="button"
                      onClick={() => setNewGroupForm({ ...newGroupForm, icon: ico })}
                      className={cn(
                        "size-9 rounded-xl border text-base flex items-center justify-center transition-transform hover:scale-110",
                        newGroupForm.icon === ico
                          ? "bg-primary/10 border-primary text-primary shadow-2xs font-bold"
                          : "border-border/80 bg-card hover:bg-muted"
                      )}
                    >
                      {ico}
                    </button>
                  ))}
                </div>
              </div>

              {editingDefaultChannelId ? (
                <div className="rounded-xl border border-border/80 bg-muted/20 p-3 text-[11px] text-muted-foreground leading-relaxed">
                  این گروه عمومی به‌صورت پیش‌فرض برای همهٔ پرسنل فعال است و اعضای آن به‌طور خودکار هماهنگ می‌شوند.
                </div>
              ) : (
                <div>
                  <label className="text-foreground block mb-1 font-bold">
                    {editingGroupId ? "مدیریت اعضای گروه:" : "افزودن اعضای اولیه به گروه:"}
                  </label>
                  <div className="max-h-40 overflow-y-auto space-y-1 p-2 rounded-xl border border-border/80 bg-muted/20">
                    {(() => {
                      const editingGrp = editingGroupId
                        ? (chatGroupsQ.data || []).find((g) => g.id === editingGroupId)
                        : null;
                      const knownIds = new Set(otherUsers.map((u) => u.id));
                      const extraExistingMembers = (editingGrp?.members || [])
                        .filter((m) => m.id !== currentUser?.id && !knownIds.has(m.id))
                        .map((m) => ({ ...m, isInactive: true }));
                      const list = [
                        ...otherUsers.map((u) => ({ ...u, isInactive: false })),
                        ...extraExistingMembers,
                      ];
                      return list.map((u) => {
                        const isSelected = newGroupForm.selectedUserIds.includes(u.id);
                        return (
                          <label
                            key={u.id}
                            className="flex items-center justify-between p-1.5 rounded-lg hover:bg-card cursor-pointer transition-colors"
                          >
                            <div className="flex items-center gap-2">
                              <Checkbox
                                checked={isSelected}
                                onCheckedChange={() => {
                                  const updated = isSelected
                                    ? newGroupForm.selectedUserIds.filter((id) => id !== u.id)
                                    : [...newGroupForm.selectedUserIds, u.id];
                                  setNewGroupForm({ ...newGroupForm, selectedUserIds: updated });
                                }}
                              />
                              <ProfileAvatar
                                assetId={u.avatarAssetId}
                                name={u.fullName}
                                className="size-6 shrink-0"
                                fallbackClassName="text-[10px]"
                              />
                              <span className="text-xs text-foreground font-medium">
                                {u.fullName}
                                {u.isInactive && (
                                  <span className="ms-1 text-[10px] text-amber-600">(غیرفعال)</span>
                                )}
                              </span>
                            </div>
                            <span className="text-[10px] text-muted-foreground">{ROLE_LABELS[u.role] || u.role}</span>
                          </label>
                        );
                      });
                    })()}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border/80">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setNewGroupModalOpen(false);
                  setEditingGroupId(null);
                  setEditingDefaultChannelId(null);
                }}
                className="rounded-xl"
              >
                انصراف
              </Button>
              <Button
                size="sm"
                onClick={handleSaveGroup}
                disabled={
                  createGroupMut.isPending ||
                  updateGroupMut.isPending ||
                  updateDefaultChannelMut.isPending
                }
                className="bg-primary text-primary-foreground font-bold rounded-xl"
              >
                {editingGroupId || editingDefaultChannelId ? "ذخیره تغییرات" : "تأیید و ساخت گروه"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ───────────────────────── لایت‌باکس بزرگ‌نمایی تصویر (Image Lightbox) ───────────────────────── */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in-50"
          onClick={() => setLightboxImage(null)}
        >
          <div className="relative max-w-4xl max-h-[90vh] flex flex-col items-center" onClick={(e) => e.stopPropagation()}>
            <div className="w-full flex items-center justify-between pb-3 text-white">
              <span className="text-xs font-bold">{lightboxImage.title}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadAttachment(lightboxImage.url, lightboxImage.title)}
                  className="p-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white transition-colors"
                  title="دانلود تصویر"
                >
                  <Download className="size-4" />
                </button>
                <button
                  onClick={() => setLightboxImage(null)}
                  className="p-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white transition-colors"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>
            <AuthChatImage
              url={lightboxImage.url}
              alt={lightboxImage.title}
              className="max-h-[80vh] w-auto rounded-2xl shadow-2xl object-contain border border-white/20"
            />
          </div>
        </div>
      )}
      {/* ───────────────────────── مودال عکس پروفایل من در چت ───────────────────────── */}
      <ProfileAvatarDialog
        open={isMyAvatarDialogOpen}
        onOpenChange={setIsMyAvatarDialogOpen}
        title="عکس پروفایل من"
        subtitle="عکس پروفایل شما در پیام‌رسان و پرونده کارگزینی نمایش داده می‌شود"
        name={currentUser?.fullName || currentUser?.username}
        assetId={myAvatarAssetId}
        isPending={uploadAvatarMut.isPending || deleteAvatarMut.isPending}
        onUpload={async (file) => {
          await uploadAvatarMut.mutateAsync(file);
        }}
        onDelete={async () => {
          await deleteAvatarMut.mutateAsync();
        }}
      />
    </div>
  );
}

export default function ChatPage() {
  return (
    <React.Suspense
      fallback={
        <div className="h-full w-full flex items-center justify-center text-xs text-muted-foreground gap-2">
          <Loader2 className="size-4 animate-spin text-primary" />
          <span>در حال بارگذاری پیام‌رسان...</span>
        </div>
      }
    >
      <ChatPageContent />
    </React.Suspense>
  );
}
