"use client";

import * as React from "react";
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
  ChevronRight,
  PanelRightClose,
  PanelRightOpen,
  Phone,
  Clock,
  Sparkle,
} from "lucide-react";

import {
  getChannelMessages,
  getDirectMessages,
  sendInternalMessage,
  getUsers,
} from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { faTime, faDate, toFa, ROLE_LABELS } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

// کانال‌های پیش‌فرض و استاندارد سازمانی کاردو
const DEFAULT_CHANNELS = [
  { id: "general", name: "عمومی و اعلانات کاردو", desc: "اطلاعیه‌های رسمی، بخشنامه‌ها و گفتگوی عمومی", icon: "📢", isDefault: true },
  { id: "workshop", name: "کارگاه، CNC و تولید چوب", desc: "هماهنگی خط تولید، برش، لبه‌چسبان و مونتاژ", icon: "🔨", isDefault: true },
  { id: "sales", name: "فروش، بازرگانی و CRM", desc: "پیگیری سفارشات، مشتریان، پیش‌فاکتور و تسویه", icon: "💼", isDefault: true },
  { id: "warehouse", name: "انبار متریال و پرتی‌ها", desc: "ورود بار MDF، ورق، یراق‌آلات و پرتی‌های قابل مصرف", icon: "📦", isDefault: true },
  { id: "installers", name: "نصاب‌ها و تحویل در محل", desc: "هماهنگی اعزام نصاب، تراز پروژه و رفع ایراد کارگاهی", icon: "📐", isDefault: true },
  { id: "design", name: "آتلیه طراحی و رندر ۳D", desc: "مدل‌سازی سه‌بعدی، نقشه‌های شاپ و تایید کارفرما", icon: "🎨", isDefault: true },
];

interface CustomChannel {
  id: string;
  name: string;
  desc: string;
  icon: string;
  members: string[];
  createdAt: string;
}

const QUICK_EMOJIS = ["👍", "❤️", "🔥", "✅", "👏", "🙏", "👌", "💯", "😊", "🎉"];

export default function ChatPage() {
  const currentUser = useAuthStore((s) => s.user);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // ناوبری و حالت‌های نمایش
  const [conversationFilter, setConversationFilter] = React.useState<"ALL" | "CHANNELS" | "DIRECT">("ALL");
  const [activeTab, setActiveTab] = React.useState<"channel" | "direct">("channel");
  const [selectedChannel, setSelectedChannel] = React.useState("general");
  const [selectedUser, setSelectedUser] = React.useState<any | null>(null);

  // حالت واکنش‌گرا و بستن سایدبار در صفحات کوچک
  const [mobileShowChat, setMobileShowChat] = React.useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = React.useState(true);

  // پیام، جستجو و پیوست‌ها
  const [messageText, setMessageText] = React.useState("");
  const [userSearch, setUserSearch] = React.useState("");
  const [inChatSearch, setInChatSearch] = React.useState("");
  const [showInChatSearch, setShowInChatSearch] = React.useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = React.useState(false);
  const [selectedAttachment, setSelectedAttachment] = React.useState<{
    type: "image" | "file";
    url: string;
    name: string;
    size?: string;
  } | null>(null);

  // ریپلای و پیام پین‌شده
  const [replyingTo, setReplyingTo] = React.useState<any | null>(null);
  const [pinnedMessages, setPinnedMessages] = React.useState<Record<string, any>>({});

  // ری‌اکشن‌ها (MessageId -> Emoji -> Count)
  const [messageReactions, setMessageReactions] = React.useState<Record<string, Record<string, number>>>({});

  // مدال گروه جدید
  const [newGroupModalOpen, setNewGroupModalOpen] = React.useState(false);
  const [customChannels, setCustomChannels] = React.useState<CustomChannel[]>([]);
  const [newGroupForm, setNewGroupForm] = React.useState({
    name: "",
    desc: "",
    icon: "🔨",
    selectedUserIds: [] as string[],
  });

  // لایت‌باکس عکس (بزرگ‌نمایی تصویر)
  const [lightboxImage, setLightboxImage] = React.useState<{ url: string; title: string } | null>(null);

  // ویس رکوردر (پیام صوتی کارگاهی)
  const [isRecordingVoice, setIsRecordingVoice] = React.useState(false);
  const [recordingSeconds, setRecordingSeconds] = React.useState(0);
  const [playingVoiceId, setPlayingVoiceId] = React.useState<string | null>(null);

  // رفرنس به کانتینر اسکرول پیام‌ها (اسکرول کاملاً داخلی و بدون پرش صفحه)
  const scrollContainerRef = React.useRef<HTMLDivElement>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const textInputRef = React.useRef<HTMLInputElement>(null);

  // بازیابی کانال‌های سفارشی و پیام‌های پین‌شده از localStorage
  React.useEffect(() => {
    try {
      const savedChannels = localStorage.getItem("kardo:custom-chat-channels");
      if (savedChannels) setCustomChannels(JSON.parse(savedChannels));
      const savedPins = localStorage.getItem("kardo:pinned-chat-messages");
      if (savedPins) setPinnedMessages(JSON.parse(savedPins));
      const savedReactions = localStorage.getItem("kardo:chat-reactions");
      if (savedReactions) setMessageReactions(JSON.parse(savedReactions));
    } catch {}
  }, []);

  const saveReactions = (updated: Record<string, Record<string, number>>) => {
    setMessageReactions(updated);
    try {
      localStorage.setItem("kardo:chat-reactions", JSON.stringify(updated));
    } catch {}
  };

  // تایمر ضبط ویس
  React.useEffect(() => {
    let interval: any;
    if (isRecordingVoice) {
      interval = setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
    } else {
      setRecordingSeconds(0);
    }
    return () => clearInterval(interval);
  }, [isRecordingVoice]);

  // فهرست کاربران و همکاران
  const usersQ = useQuery({
    queryKey: ["users"],
    queryFn: getUsers,
  });

  const otherUsers = (usersQ.data || []).filter((u) => u.id !== currentUser?.id);

  // ترکیب کانال‌های پیش‌فرض و سفارشی
  const allChannels = [
    ...DEFAULT_CHANNELS,
    ...customChannels.map((c) => ({
      id: c.id,
      name: c.name,
      desc: c.desc,
      icon: c.icon,
      isDefault: false,
    })),
  ];

  // پیام‌های کانال جاری
  const channelMessagesQ = useQuery({
    queryKey: ["channel-messages", selectedChannel],
    queryFn: () => getChannelMessages(selectedChannel),
    enabled: activeTab === "channel",
    refetchInterval: 4000,
  });

  // پیام‌های گفتگوی مستقیم جاری
  const directMessagesQ = useQuery({
    queryKey: ["direct-messages", selectedUser?.id],
    queryFn: () => getDirectMessages(selectedUser.id),
    enabled: activeTab === "direct" && !!selectedUser?.id,
    refetchInterval: 4000,
  });

  const sendMut = useMutation({
    mutationFn: async (payload: { content: string; attachments?: any }) => {
      return sendInternalMessage({
        content: payload.content,
        channelId: activeTab === "channel" ? selectedChannel : undefined,
        recipientId: activeTab === "direct" ? selectedUser?.id : undefined,
        attachments: payload.attachments,
      });
    },
    onSuccess: () => {
      setMessageText("");
      setSelectedAttachment(null);
      setReplyingTo(null);
      if (activeTab === "channel") {
        queryClient.invalidateQueries({ queryKey: ["channel-messages", selectedChannel] });
      } else {
        queryClient.invalidateQueries({ queryKey: ["direct-messages", selectedUser?.id] });
      }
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

  const rawMessages = activeTab === "channel" ? (channelMessagesQ.data || []) : (directMessagesQ.data || []);

  // فیلتر جستجوی درون چت
  const messages = inChatSearch.trim()
    ? rawMessages.filter((m: any) =>
        (m.content || "").toLowerCase().includes(inChatSearch.toLowerCase()) ||
        (m.sender?.fullName || "").toLowerCase().includes(inChatSearch.toLowerCase())
      )
    : rawMessages;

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
    if (messages.length > prevCountRef.current) {
      scrollToBottom(true);
    }
    prevCountRef.current = messages.length;
  }, [messages.length]);

  // ارسال پیام
  const handleSendMessage = () => {
    if (!messageText.trim() && !selectedAttachment) return;

    let finalContent = messageText.trim();
    if (replyingTo) {
      finalContent = `[پاسخ به ${replyingTo.sender?.fullName || "همکار"}: «${replyingTo.content.slice(0, 35)}...»]\n${finalContent}`;
    }

    sendMut.mutate({
      content: finalContent || (selectedAttachment?.name ? `[ارسال فایل: ${selectedAttachment.name}]` : "[تصویر پیوست]"),
      attachments: selectedAttachment ? [selectedAttachment] : undefined,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // انتخاب تصویر یا فایل
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      setSelectedAttachment({
        type: file.type.startsWith("image/") ? "image" : "file",
        url: dataUrl,
        name: file.name,
        size: `${(file.size / 1024).toFixed(1)} KB`,
      });
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  // ایجاد گروه کاری جدید
  const handleCreateGroup = () => {
    if (!newGroupForm.name.trim()) {
      toast({ title: "نام گروه را وارد کنید", variant: "destructive" });
      return;
    }

    const newId = `group-${Date.now()}`;
    const newChan: CustomChannel = {
      id: newId,
      name: newGroupForm.name.trim(),
      desc: newGroupForm.desc.trim() || "گروه کاری هماهنگی پرسنل",
      icon: newGroupForm.icon,
      members: newGroupForm.selectedUserIds,
      createdAt: new Date().toISOString(),
    };

    const updated = [...customChannels, newChan];
    setCustomChannels(updated);
    try {
      localStorage.setItem("kardo:custom-chat-channels", JSON.stringify(updated));
    } catch {}

    setNewGroupModalOpen(false);
    setNewGroupForm({ name: "", desc: "", icon: "🔨", selectedUserIds: [] });
    setSelectedChannel(newId);
    setActiveTab("channel");
    setMobileShowChat(true);

    toast({
      title: "گروه کاری ایجاد شد",
      description: `گروه «${newChan.name}» با موفقیت افزوده شد.`,
    });
  };

  // سنجاق کردن پیام
  const togglePinMessage = (msg: any) => {
    const currentKey = activeTab === "channel" ? selectedChannel : (selectedUser?.id || "");
    const updated = { ...pinnedMessages };
    if (updated[currentKey]?.id === msg.id) {
      delete updated[currentKey];
      toast({ title: "پیام از حالت سنجاق خارج شد" });
    } else {
      updated[currentKey] = msg;
      toast({ title: "پیام در بالای گفتگو سنجاق شد", description: msg.content.slice(0, 45) });
    }
    setPinnedMessages(updated);
    try {
      localStorage.setItem("kardo:pinned-chat-messages", JSON.stringify(updated));
    } catch {}
  };

  // ری‌اکشن
  const handleAddReaction = (msgId: string, emoji: string) => {
    const updated = { ...messageReactions };
    if (!updated[msgId]) updated[msgId] = {};
    updated[msgId][emoji] = (updated[msgId][emoji] || 0) + 1;
    saveReactions(updated);
  };

  // ارسال ویس
  const handleSendVoiceMessage = () => {
    if (!isRecordingVoice) {
      setIsRecordingVoice(true);
    } else {
      setIsRecordingVoice(false);
      const voiceDuration = recordingSeconds > 0 ? recordingSeconds : 3;
      sendMut.mutate({
        content: `🎤 یادداشت صوتی کارگاه (${voiceDuration} ثانیه)`,
        attachments: [
          {
            type: "audio",
            url: "#voice-sample",
            name: `صوت_کارگاهی_${voiceDuration}s.ogg`,
            duration: `0:0${voiceDuration}`,
          },
        ],
      });
      toast({ title: "پیام صوتی کارگاهی ارسال شد" });
    }
  };

  const currentPinnedMsg = pinnedMessages[activeTab === "channel" ? selectedChannel : (selectedUser?.id || "")];
  const currentChannelObj = allChannels.find((c) => c.id === selectedChannel);

  const filteredUsers = otherUsers.filter(
    (u) =>
      u.fullName.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.username.toLowerCase().includes(userSearch.toLowerCase())
  );

  return (
    <div className="h-full w-full flex min-h-0 bg-background text-foreground overflow-hidden" dir="rtl">
      {/* ───────────────────────── ستون کناری کانال‌ها و همکاران ───────────────────────── */}
      <aside
        className={cn(
          "border-e border-border/80 bg-card/60 flex flex-col shrink-0 transition-all duration-200 z-10",
          // روی موبایل در صورت فعال بودن چت پنهان می‌شود
          mobileShowChat ? "hidden md:flex" : "flex",
          isSidebarOpen ? "w-full md:w-80 lg:w-88" : "hidden"
        )}
      >
        {/* هدر بالای ستون کناری: عنوان پیام‌رسان و دکمه گروه جدید */}
        <div className="p-3.5 border-b border-border/80 flex items-center justify-between bg-card">
          <div className="flex items-center gap-2.5">
            <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold shadow-2xs">
              <MessageSquare className="size-4.5" />
            </div>
            <div>
              <h2 className="text-sm font-black text-foreground">پیام‌رسان کاردو</h2>
              <p className="text-[10px] text-muted-foreground">چت سازمانی، خط تولید و نصاب‌ها</p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              onClick={() => setNewGroupModalOpen(true)}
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

        {/* فیلترهای سه‌گانه: همه، گروه‌ها، همکاران */}
        <div className="p-2 border-b border-border/60 bg-muted/20">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-card border border-border/60">
            <button
              onClick={() => {
                setConversationFilter("ALL");
                setActiveTab("channel");
              }}
              className={cn(
                "flex-1 py-1 rounded-lg text-xs font-bold transition-all text-center",
                conversationFilter === "ALL"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:bg-muted"
              )}
            >
              همه
            </button>
            <button
              onClick={() => {
                setConversationFilter("CHANNELS");
                setActiveTab("channel");
              }}
              className={cn(
                "flex-1 py-1 rounded-lg text-xs font-bold transition-all text-center flex items-center justify-center gap-1",
                conversationFilter === "CHANNELS"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:bg-muted"
              )}
            >
              <Hash className="size-3" />
              کانال‌ها ({toFa(allChannels.length)})
            </button>
            <button
              onClick={() => {
                setConversationFilter("DIRECT");
                setActiveTab("direct");
                if (!selectedUser && otherUsers.length > 0) {
                  setSelectedUser(otherUsers[0]);
                }
              }}
              className={cn(
                "flex-1 py-1 rounded-lg text-xs font-bold transition-all text-center flex items-center justify-center gap-1",
                conversationFilter === "DIRECT"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:bg-muted"
              )}
            >
              <Users className="size-3" />
              همکاران ({toFa(otherUsers.length)})
            </button>
          </div>
        </div>

        {/* فهرست پیمایشی گفتگوها */}
        <div className="flex-1 overflow-y-auto p-2 space-y-3">
          {/* بخش کانال‌ها و گروه‌ها */}
          {(conversationFilter === "ALL" || conversationFilter === "CHANNELS") && (
            <div className="space-y-1">
              <div className="flex items-center justify-between px-2 py-1 text-[11px] font-bold text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Hash className="size-3 text-primary" />
                  کانال‌های تخصصی کارگاه و شرکت:
                </span>
              </div>

              {allChannels.map((ch) => {
                const isSelected = activeTab === "channel" && selectedChannel === ch.id;

                return (
                  <button
                    key={ch.id}
                    onClick={() => {
                      setSelectedChannel(ch.id);
                      setActiveTab("channel");
                      setMobileShowChat(true);
                    }}
                    className={cn(
                      "w-full text-right p-2.5 rounded-xl text-xs font-medium transition-all flex items-start gap-2.5 border",
                      isSelected
                        ? "bg-primary/10 text-primary font-bold border-primary/30 shadow-2xs ring-1 ring-primary/20"
                        : "border-transparent text-muted-foreground hover:bg-card hover:text-foreground"
                    )}
                  >
                    <div className="size-8 rounded-lg bg-card border border-border/80 flex items-center justify-center shrink-0 mt-0.5 text-sm shadow-2xs">
                      {ch.icon}
                    </div>
                    <div className="flex flex-col min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <span className="truncate text-foreground font-semibold">{ch.name}</span>
                        {!ch.isDefault && (
                          <span className="text-[9px] bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 px-1 rounded font-bold">
                            گروه
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-muted-foreground font-normal truncate mt-0.5">
                        {ch.desc}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* بخش همکاران و پیام مستقیم */}
          {(conversationFilter === "ALL" || conversationFilter === "DIRECT") && (
            <div className="space-y-1 pt-1">
              <div className="px-2 py-1 flex items-center justify-between text-[11px] font-bold text-muted-foreground">
                <span className="flex items-center gap-1">
                  <Users className="size-3 text-primary" />
                  پیام مستقیم به همکاران:
                </span>
                <span className="font-mono text-[10px]">{toFa(filteredUsers.length)} نفر</span>
              </div>

              <div className="relative px-1 mb-1.5">
                <Search className="size-3.5 text-muted-foreground absolute right-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="جستجوی نام همکار..."
                  className="h-8 pr-8 text-xs bg-card border-border/80 rounded-lg"
                />
              </div>

              {filteredUsers.map((u) => {
                const isSelected = activeTab === "direct" && selectedUser?.id === u.id;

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
                      <div className="size-8.5 rounded-full bg-primary/15 text-primary font-bold text-xs flex items-center justify-center shadow-2xs border border-primary/20">
                        {u.fullName.charAt(0)}
                      </div>
                      <span className="absolute bottom-0 right-0 size-2.5 rounded-full bg-emerald-500 ring-2 ring-card" />
                    </div>
                    <div className="flex flex-col min-w-0 flex-1">
                      <span className="truncate text-foreground font-semibold">{u.fullName}</span>
                      <span className="text-[10px] text-muted-foreground font-mono">
                        {ROLE_LABELS[u.role] || u.role}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* ───────────────────────── پنل اصلی نمایش گفتگو و پیام‌ها ───────────────────────── */}
      <main
        className={cn(
          "flex-1 flex flex-col min-w-0 h-full bg-background relative",
          !mobileShowChat ? "hidden md:flex" : "flex"
        )}
      >
        {/* ۱. نوار سربرگ گفتگو */}
        <div className="h-14 border-b border-border/80 px-4 flex items-center justify-between bg-card shrink-0">
          <div className="flex items-center gap-3">
            {/* دکمه بازگشت در موبایل */}
            <button
              onClick={() => setMobileShowChat(false)}
              className="md:hidden p-1.5 rounded-lg border border-border hover:bg-muted text-foreground flex items-center gap-1 text-xs font-bold"
            >
              <ArrowRight className="size-4" />
              <span>لیست گفتگوها</span>
            </button>

            {/* دکمه باز و بسته کردن سایدبار روی دسکتاپ */}
            <button
              onClick={() => setIsSidebarOpen((o) => !o)}
              className="hidden md:flex p-1.5 rounded-lg border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
              title={isSidebarOpen ? "بستن ستون کناری" : "نمایش ستون کناری"}
            >
              {isSidebarOpen ? <PanelRightClose className="size-4" /> : <PanelRightOpen className="size-4" />}
            </button>

            {/* اطلاعات کانال یا کاربر فعال */}
            {activeTab === "channel" ? (
              <div className="flex items-center gap-2.5">
                <div className="size-9 rounded-xl bg-muted/60 border border-border shadow-2xs flex items-center justify-center text-lg">
                  {currentChannelObj?.icon || "📢"}
                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-black text-foreground">
                    کانال #{currentChannelObj?.name}
                  </span>
                  <span className="text-[10px] text-muted-foreground truncate max-w-xs sm:max-w-md">
                    {currentChannelObj?.desc}
                  </span>
                </div>
              </div>
            ) : selectedUser ? (
              <div className="flex items-center gap-2.5">
                <div className="relative">
                  <div className="size-9 rounded-full bg-primary/20 text-primary font-bold text-xs flex items-center justify-center border border-primary/30">
                    {selectedUser.fullName.charAt(0)}
                  </div>
                  <span className="absolute bottom-0 right-0 size-2.5 rounded-full bg-emerald-500 ring-2 ring-card" />
                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-black text-foreground">
                    {selectedUser.fullName}
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    {ROLE_LABELS[selectedUser.role] || selectedUser.role} • آنلاین
                  </span>
                </div>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">یک گفتگو را از فهرست انتخاب کنید</span>
            )}
          </div>

          {/* ابزارهای سربرگ: جستجو در پیام‌ها و نشانگر اتصال */}
          <div className="flex items-center gap-2">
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

            <Badge variant="outline" className="hidden sm:inline-flex text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 font-bold">
              متصل به کاردو
            </Badge>
          </div>
        </div>

        {/* کادر جستجوی درون چت */}
        {showInChatSearch && (
          <div className="px-4 py-2 border-b border-border/80 bg-muted/40 flex items-center gap-2 shrink-0 animate-in fade-in-50">
            <Search className="size-3.5 text-muted-foreground" />
            <input
              type="text"
              placeholder="جستجو در پیام‌ها و فایل‌های این گفتگو..."
              value={inChatSearch}
              onChange={(e) => setInChatSearch(e.target.value)}
              className="flex-1 bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {inChatSearch && (
              <button onClick={() => setInChatSearch("")} className="text-muted-foreground hover:text-foreground">
                <X className="size-3.5" />
              </button>
            )}
            <span className="text-[10px] text-muted-foreground font-mono">
              {toFa(messages.length)} پیام
            </span>
          </div>
        )}

        {/* نوار پیام پین‌شده */}
        {currentPinnedMsg && (
          <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/20 flex items-center justify-between text-xs shrink-0">
            <div className="flex items-center gap-2 truncate">
              <Pin className="size-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              <div className="truncate text-foreground">
                <span className="font-bold text-amber-600 dark:text-amber-400 ml-1">
                  پیام سنجاق‌شده:
                </span>
                <span>{currentPinnedMsg.content}</span>
              </div>
            </div>
            <button
              onClick={() => togglePinMessage(currentPinnedMsg)}
              title="حذف سنجاق"
              className="text-muted-foreground hover:text-foreground p-1"
            >
              <X className="size-3.5" />
            </button>
          </div>
        )}

        {/* ۲. کانتینر اسکرول پیام‌ها (کاملاً داخلی و بدون تأثیر روی صفحه بیرونی) */}
        <div
          ref={scrollContainerRef}
          className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4"
        >
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-muted-foreground gap-2.5 py-12">
              <div className="size-14 rounded-2xl bg-muted/40 flex items-center justify-center border border-border/80">
                <MessageSquare className="size-7 text-muted-foreground/40" />
              </div>
              <p className="text-xs font-bold text-foreground">هنوز پیامی در این گفتگو ارسال نشده است.</p>
              <p className="text-[11px] text-muted-foreground">نخستین پیام یا نقشه کارگاهی را از کادر زیر ارسال نمایید.</p>
            </div>
          ) : (
            messages.map((m: any) => {
              const isMe = m.senderId === currentUser?.id;
              const reactions = messageReactions[m.id] || {};

              return (
                <div
                  key={m.id}
                  className={cn(
                    "flex flex-col max-w-[85%] sm:max-w-[75%] group relative transition-all",
                    isMe ? "ms-auto items-end" : "me-auto items-start"
                  )}
                >
                  {!isMe && (
                    <div className="flex items-center gap-1.5 mb-1 px-1">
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
                      "p-3 rounded-2xl text-xs leading-relaxed shadow-xs break-words space-y-2 relative transition-all",
                      isMe
                        ? "bg-primary text-primary-foreground rounded-ee-xs"
                        : "bg-card text-foreground rounded-es-xs border border-border/80"
                    )}
                  >
                    {/* پیوست‌ها (عکس‌ها، صوت‌ها و فایل‌ها) */}
                    {m.attachments && Array.isArray(m.attachments) && m.attachments.length > 0 && (
                      <div className="space-y-1.5 pb-1">
                        {m.attachments.map((att: any, idx: number) => {
                          if (att.type === "image") {
                            return (
                              <div
                                key={idx}
                                className="rounded-xl overflow-hidden border border-border/40 cursor-pointer group/img relative max-w-sm"
                                onClick={() => setLightboxImage({ url: att.url, title: att.name || "تصویر پیوست کارگاهی" })}
                              >
                                <img
                                  src={att.url}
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
                            const isPlaying = playingVoiceId === m.id;
                            return (
                              <div
                                key={idx}
                                className="flex items-center gap-3 p-2.5 rounded-xl bg-muted/40 border border-border/60 text-foreground w-64"
                              >
                                <button
                                  type="button"
                                  onClick={() => setPlayingVoiceId(isPlaying ? null : m.id)}
                                  className="size-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-xs"
                                >
                                  {isPlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5 ms-0.5" />}
                                </button>
                                <div className="flex-1 space-y-1">
                                  <div className="flex items-center gap-1 h-3">
                                    <div className={cn("w-1 rounded-full bg-primary", isPlaying ? "h-3 animate-pulse" : "h-1.5")} />
                                    <div className={cn("w-1 rounded-full bg-primary", isPlaying ? "h-4 animate-pulse delay-75" : "h-2.5")} />
                                    <div className={cn("w-1 rounded-full bg-primary", isPlaying ? "h-2 animate-pulse delay-150" : "h-1")} />
                                    <div className={cn("w-1 rounded-full bg-primary", isPlaying ? "h-3.5 animate-pulse" : "h-3")} />
                                    <div className={cn("w-1 rounded-full bg-primary", isPlaying ? "h-2.5 animate-pulse delay-100" : "h-2")} />
                                  </div>
                                  <div className="flex justify-between text-[10px] text-muted-foreground font-mono">
                                    <span>صوت کارگاهی</span>
                                    <span>{att.duration || "0:04"}</span>
                                  </div>
                                </div>
                              </div>
                            );
                          }

                          return (
                            <div
                              key={idx}
                              className="flex items-center gap-2 p-2 rounded-xl bg-muted/40 border border-border/60"
                            >
                              <FileText className="size-4 text-primary shrink-0" />
                              <span className="truncate flex-1 font-mono text-[11px]">{att.name}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* متن پیام */}
                    <p className="whitespace-pre-line leading-relaxed select-text">{m.content}</p>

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
                        onClick={() => togglePinMessage(m)}
                        title="سنجاق کردن پیام"
                        className="hover:text-amber-500 p-1"
                      >
                        <Pin className="size-3.5" />
                      </button>
                      <button
                        onClick={() => handleAddReaction(m.id, "👍")}
                        className="hover:scale-125 transition-transform p-0.5 text-xs"
                      >
                        👍
                      </button>
                      <button
                        onClick={() => handleAddReaction(m.id, "❤️")}
                        className="hover:scale-125 transition-transform p-0.5 text-xs"
                      >
                        ❤️
                      </button>
                      <button
                        onClick={() => handleAddReaction(m.id, "🔥")}
                        className="hover:scale-125 transition-transform p-0.5 text-xs"
                      >
                        🔥
                      </button>
                      <button
                        onClick={() => handleAddReaction(m.id, "✅")}
                        className="hover:scale-125 transition-transform p-0.5 text-xs"
                      >
                        ✅
                      </button>
                    </div>
                  </div>

                  {/* ری‌اکشن‌های ثبت‌شده */}
                  {Object.keys(reactions).length > 0 && (
                    <div className="flex items-center gap-1 mt-1 px-1 flex-wrap">
                      {Object.entries(reactions).map(([emoji, count]) => (
                        <button
                          key={emoji}
                          onClick={() => handleAddReaction(m.id, emoji)}
                          className="flex items-center gap-1 bg-card border border-border/80 px-1.5 py-0.5 rounded-full text-[11px] shadow-2xs hover:border-primary/40"
                        >
                          <span>{emoji}</span>
                          <span className="font-mono text-[10px] text-muted-foreground font-bold">{toFa(count)}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* زمان ارسال و وضعیت تیک دوتایی */}
                  <div className="flex items-center gap-1 text-[10px] text-muted-foreground mt-1 px-1 font-mono">
                    <span>{faTime(m.createdAt)}</span>
                    {isMe && <CheckCheck className="size-3 text-primary" />}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* ۳. نوار پایینی ورودی پیام، پیوست و ارسال */}
        <div className="p-3 sm:p-3.5 border-t border-border/80 bg-card shrink-0 space-y-2">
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

          {/* پیش‌نمایش پیوست انتخاب‌شده */}
          {selectedAttachment && (
            <div className="p-2.5 rounded-xl bg-primary/5 border border-primary/20 flex items-center justify-between text-xs animate-in fade-in-50">
              <div className="flex items-center gap-2.5">
                {selectedAttachment.type === "image" ? (
                  <img
                    src={selectedAttachment.url}
                    alt="پیش‌نمایش"
                    className="size-10 rounded-lg object-cover border border-primary/30"
                  />
                ) : (
                  <FileText className="size-6 text-primary" />
                )}
                <div>
                  <p className="font-bold text-foreground text-xs">{selectedAttachment.name}</p>
                  <p className="text-[10px] text-muted-foreground">{selectedAttachment.size}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedAttachment(null)}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
              </button>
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
              ref={fileInputRef}
              onChange={handleFileChange}
              accept="image/*,application/pdf"
              className="hidden"
            />

            {/* پیوست فایل و تصویر */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="پیوست تصویر نقشه، رندر یا سند کارگاهی"
              className="p-2.5 rounded-xl border border-border/80 bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-colors shrink-0"
            >
              <Paperclip className="size-4" />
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

            {/* فیلد ورودی متن پیام */}
            <Input
              ref={textInputRef}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                activeTab === "channel"
                  ? `پیام در کانال #${currentChannelObj?.name}... (Enter برای ارسال)`
                  : `پیام مستقیم به ${selectedUser?.fullName || "همکار"}...`
              }
              className="flex-1 text-xs h-10 bg-background border-border/80 rounded-xl"
            />

            {/* دکمه ضبط ویس */}
            <button
              type="button"
              onClick={handleSendVoiceMessage}
              title={isRecordingVoice ? "پایان ضبط و ارسال ویس" : "ضبط یادداشت صوتی کارگاهی"}
              className={cn(
                "p-2.5 rounded-xl border transition-all shrink-0",
                isRecordingVoice
                  ? "bg-rose-500 text-white border-rose-600 animate-pulse"
                  : "border-border/80 bg-background hover:bg-muted text-muted-foreground hover:text-foreground"
              )}
            >
              <Mic className="size-4" />
            </button>

            {/* دکمه ارسال نهایی */}
            <Button
              onClick={handleSendMessage}
              disabled={sendMut.isPending || (!messageText.trim() && !selectedAttachment)}
              size="sm"
              className="h-10 px-4 bg-primary text-primary-foreground font-bold gap-1.5 shadow-xs rounded-xl shrink-0"
            >
              <Send className="size-3.5" />
              <span className="hidden sm:inline">ارسال</span>
            </Button>
          </div>
        </div>
      </main>

      {/* ───────────────────────── مدال ساخت گروه کاری جدید ───────────────────────── */}
      {newGroupModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-card border border-border rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4 animate-in fade-in-50 zoom-in-95">
            <div className="flex items-center justify-between border-b border-border/80 pb-3">
              <h3 className="font-bold text-base text-foreground flex items-center gap-2">
                <Users className="size-5 text-primary" />
                ساخت گروه / کانال کاری جدید
              </h3>
              <button onClick={() => setNewGroupModalOpen(false)} className="text-muted-foreground hover:text-foreground text-sm p-1">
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
                  {["🔨", "📐", "🎨", "🚚", "💼", "📢", "⚙️", "🏢"].map((ico) => (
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

              <div>
                <label className="text-foreground block mb-1 font-bold">افزودن اعضای اولیه به گروه:</label>
                <div className="max-h-40 overflow-y-auto space-y-1 p-2 rounded-xl border border-border/80 bg-muted/20">
                  {otherUsers.map((u) => {
                    const isSelected = newGroupForm.selectedUserIds.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        className="flex items-center justify-between p-1.5 rounded-lg hover:bg-card cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {
                              const updated = isSelected
                                ? newGroupForm.selectedUserIds.filter((id) => id !== u.id)
                                : [...newGroupForm.selectedUserIds, u.id];
                              setNewGroupForm({ ...newGroupForm, selectedUserIds: updated });
                            }}
                            className="size-3.5 rounded text-primary"
                          />
                          <span className="text-xs text-foreground font-medium">{u.fullName}</span>
                        </div>
                        <span className="text-[10px] text-muted-foreground">{ROLE_LABELS[u.role] || u.role}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border/80">
              <Button variant="outline" size="sm" onClick={() => setNewGroupModalOpen(false)} className="rounded-xl">
                انصراف
              </Button>
              <Button size="sm" onClick={handleCreateGroup} className="bg-primary text-primary-foreground font-bold rounded-xl">
                تأیید و ساخت گروه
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
                <a
                  href={lightboxImage.url}
                  download={lightboxImage.title}
                  className="p-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white transition-colors"
                  title="دانلود تصویر"
                >
                  <Download className="size-4" />
                </a>
                <button
                  onClick={() => setLightboxImage(null)}
                  className="p-1.5 rounded-lg bg-white/20 hover:bg-white/30 text-white transition-colors"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.title}
              className="max-h-[80vh] w-auto rounded-2xl shadow-2xl object-contain border border-white/20"
            />
          </div>
        </div>
      )}
    </div>
  );
}
