import React, { useMemo, useState } from 'react';
import { Check, Search, Swords, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { getRankLabel, normalizeUsername } from '../lib/gamification';
import { useLanguage } from '../lib/i18n';
import { AvatarWithFrame } from '../components/AvatarWithFrame';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { AnimatedNumber } from '../components/ui/MotionPrimitives';
import type { PageId } from '../types/database';
import type {
  Challenge,
  FriendRequest,
  PlayerProfile,
  PublicProfile,
} from '../types/gamification';

interface FriendsPageProps {
  profile: PlayerProfile | null;
  friends: PublicProfile[];
  friendUids: Set<string>;
  incomingRequests: FriendRequest[];
  outgoingRequests: FriendRequest[];
  challenges: Challenge[];
  onSearchUsers: (rawUsername: string) => Promise<PublicProfile[]>;
  onSendRequest: (target: PublicProfile) => Promise<{ ok: boolean; error?: string }>;
  onRespondRequest: (req: FriendRequest, accept: boolean) => Promise<{ ok: boolean; error?: string }>;
  onCancelRequest: (req: FriendRequest) => Promise<{ ok: boolean; error?: string }>;
  onRemoveFriend: (friendUid: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenProfile: (uid: string) => void;
  onNavigate: (page: PageId) => void;
}

type SortKey = 'username' | 'level' | 'online' | 'challenge';

function isOnlineRecently(lastSeenAt?: number | null): boolean {
  if (!lastSeenAt) return false;
  return Date.now() - lastSeenAt < 5 * 60_000;
}

export const FriendsPage: React.FC<FriendsPageProps> = ({
  profile,
  friends,
  friendUids,
  incomingRequests,
  outgoingRequests,
  challenges,
  onSearchUsers,
  onSendRequest,
  onRespondRequest,
  onCancelRequest,
  onRemoveFriend,
  onOpenProfile,
  onNavigate,
}) => {
  const { lang } = useLanguage();
  const ar = lang === 'ar';

  const [searchInput, setSearchInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<PublicProfile[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [filterText, setFilterText] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('online');
  const [removeTarget, setRemoveTarget] = useState<PublicProfile | null>(null);

  const onlineCount = useMemo(
    () => friends.filter((f) => isOnlineRecently(f.lastSeenAt)).length,
    [friends]
  );

  const activeChallengeByFriend = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of challenges) {
      if (c.status !== 'active') continue;
      for (const pUid of c.participantUids) {
        if (pUid !== profile?.uid && !map.has(pUid)) {
          map.set(pUid, c.name);
        }
      }
    }
    return map;
  }, [challenges, profile?.uid]);

  const sortedFriends = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    const list = friends.filter(
      (f) => !q || f.username.toLowerCase().includes(q) || f.displayName.toLowerCase().includes(q)
    );
    list.sort((a, b) => {
      if (sortBy === 'level') return b.level - a.level || a.username.localeCompare(b.username);
      if (sortBy === 'online') {
        const ao = isOnlineRecently(a.lastSeenAt) ? 1 : 0;
        const bo = isOnlineRecently(b.lastSeenAt) ? 1 : 0;
        return bo - ao || b.level - a.level || a.username.localeCompare(b.username);
      }
      if (sortBy === 'challenge') {
        const ac = activeChallengeByFriend.has(a.uid) ? 1 : 0;
        const bc = activeChallengeByFriend.has(b.uid) ? 1 : 0;
        return bc - ac || a.username.localeCompare(b.username);
      }
      return a.username.localeCompare(b.username);
    });
    return list;
  }, [friends, filterText, sortBy, activeChallengeByFriend]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = normalizeUsername(searchInput);
    if (!clean) return;
    setNotice(null);
    setSearching(true);
    setHasSearched(true);
    try {
      const found = await onSearchUsers(clean);
      setSearchResults(found);
      if (found.length === 0) {
        setNotice(
          ar ? `لم يتم العثور على مستخدم يطابق @${clean}.` : `No users found matching username @${clean}.`
        );
      }
    } finally {
      setSearching(false);
    }
  };

  const handleSendRequest = async (target: PublicProfile) => {
    setNotice(null);
    setBusyId(target.uid);
    const res = await onSendRequest(target);
    setBusyId(null);
    if (res.ok) {
      setNotice(ar ? `تم إرسال طلب الصداقة إلى @${target.username}.` : `Friend request sent to @${target.username}.`);
    } else if (res.error) {
      setNotice(res.error);
    }
  };

  const handleRespond = async (req: FriendRequest, accept: boolean) => {
    setNotice(null);
    setBusyId(req.id);
    const res = await onRespondRequest(req, accept);
    setBusyId(null);
    if (res.ok) {
      setNotice(
        accept
          ? ar
            ? `أصبحت أنت و@${req.fromUsername} أصدقاء الآن!`
            : `You and @${req.fromUsername} are now friends!`
          : ar
          ? 'تم رفض طلب الصداقة.'
          : 'Friend request declined.'
      );
    } else if (res.error) {
      setNotice(res.error);
    }
  };

  const handleConfirmRemove = async () => {
    if (!removeTarget) return;
    const target = removeTarget;
    setRemoveTarget(null);
    const res = await onRemoveFriend(target.uid);
    if (res.ok) {
      setNotice(ar ? `تم حذف @${target.username} من قائمة الأصدقاء.` : `Removed @${target.username} from friends.`);
    } else if (res.error) {
      setNotice(res.error);
    }
  };

  const isSelf = (u: PublicProfile) => u.uid === profile?.uid;
  const incomingFrom = (uid: string) => incomingRequests.find((r) => r.fromUid === uid);
  const outgoingTo = (uid: string) => outgoingRequests.find((r) => r.toUid === uid);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      {/* SOCIAL HUB HERO & SEARCH */}
      <section className="surface-obsidian relative overflow-hidden rounded-3xl p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px crimson-hairline opacity-70"
        />
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--md-accent,#dc2626)]">
              {ar ? 'الدائرة الاجتماعية' : 'Social Hub'}
            </p>
            <h1 className="mt-1.5 font-display text-3xl font-semibold tracking-tight text-white">
              {ar ? 'الأصدقاء' : 'Friends'}
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              {ar
                ? 'ابحث عن أصدقائك باسم المستخدم ونافسهم في التحديات الخاصة.'
                : 'Connect by unique @username to invite friends into private competitions.'}
            </p>
          </div>

          <div className="flex items-center gap-5">
            <div className="flex items-center gap-4 border-e border-white/[0.1] pe-5">
              <div>
                <p className="font-mono text-2xl font-semibold text-white">
                  <AnimatedNumber value={friends.length} />
                </p>
                <p className="text-[11px] text-zinc-500">{ar ? 'أصدقاء' : 'Friends'}</p>
              </div>
              <div>
                <p className="flex items-center gap-1.5 font-mono text-2xl font-semibold text-white">
                  <span className="h-2 w-2 rounded-full bg-[var(--md-accent,#dc2626)]" />
                  <AnimatedNumber value={onlineCount} />
                </p>
                <p className="text-[11px] text-zinc-500">{ar ? 'متصل' : 'Online'}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('challenges')}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.04] px-4 text-xs font-semibold text-white transition-all hover:border-[var(--md-accent,#dc2626)]/60 whitespace-nowrap"
            >
              <Swords className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
              <span>{ar ? 'المسابقات' : 'Competitions'}</span>
            </button>
          </div>
        </div>

        {/* Elevated Username Search */}
        <form onSubmit={(e) => void handleSearch(e)} className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              dir="ltr"
              placeholder={ar ? 'أدخل اسم المستخدم (مثال: ahmed_99)' : 'Search by @username (e.g. ahmed_99)'}
              className="h-12 w-full rounded-xl border border-white/[0.12] bg-black/50 ps-10 pe-4 text-sm text-white placeholder:text-zinc-500 transition-colors focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !searchInput.trim()}
            className="btn-crimson inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl px-6 text-sm font-semibold text-white disabled:opacity-45 whitespace-nowrap"
          >
            <Search className="h-4 w-4" />
            <span>{searching ? (ar ? 'جارٍ البحث...' : 'Searching...') : ar ? 'بحث' : 'Search'}</span>
          </button>
        </form>

        {/* Search Results */}
        {hasSearched && searchResults.length > 0 && (
          <div className="mt-4 space-y-2.5">
            {searchResults.map((result) => (
              <div
                key={result.uid}
                className="flex flex-col gap-4 rounded-2xl border border-white/[0.09] bg-black/45 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <button
                  type="button"
                  onClick={() => onOpenProfile(result.uid)}
                  className="group flex min-w-0 items-center gap-3.5 text-start"
                >
                  <AvatarWithFrame
                    displayName={result.displayName}
                    photoURL={result.photoURL}
                    avatarId={result.avatarId}
                    frameId={result.frameId}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-white group-hover:underline">
                      {result.displayName}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-zinc-400" dir="ltr">
                      @{result.username} · Lv.{result.level} · {getRankLabel(result.rank, lang)}
                    </p>
                  </div>
                </button>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(result.uid)}
                    className="h-9 rounded-lg border border-white/[0.12] bg-white/[0.04] px-3 text-xs text-zinc-200 hover:bg-white/[0.09]"
                  >
                    {ar ? 'عرض الملف' : 'View Profile'}
                  </button>
                  {isSelf(result) ? (
                    <span className="text-xs text-zinc-500">{ar ? 'هذا حسابك' : 'This is you'}</span>
                  ) : friendUids.has(result.uid) ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white">
                      <Check className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
                      {ar ? 'صديق' : 'Friends'}
                    </span>
                  ) : incomingFrom(result.uid) ? (
                    <button
                      type="button"
                      onClick={() => void handleRespond(incomingFrom(result.uid)!, true)}
                      className="btn-crimson inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold text-white"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {ar ? 'قبول الطلب' : 'Accept Request'}
                    </button>
                  ) : outgoingTo(result.uid) ? (
                    <span className="text-xs font-medium text-zinc-400">
                      {ar ? 'بانتظار القبول' : 'Request pending'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === result.uid}
                      onClick={() => void handleSendRequest(result)}
                      className="btn-crimson inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>{ar ? 'إضافة صديق' : 'Add Friend'}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {!profile?.username && (
        <div className="surface-crimson mt-5 flex flex-col gap-2 rounded-2xl px-5 py-3.5 text-sm text-zinc-100 sm:flex-row sm:items-center sm:justify-between">
          <span>
            {ar
              ? 'احجز اسم مستخدم فريد أولاً حتى يتمكن أصدقاؤك من إيجادك وإرسال الطلبات.'
              : 'Claim your unique @username first so friends can find and add you.'}
          </span>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="btn-crimson h-8 shrink-0 rounded-lg px-3.5 text-xs font-semibold text-white whitespace-nowrap"
          >
            {ar ? 'إعداد اسم المستخدم' : 'Set Username'}
          </button>
        </div>
      )}

      {notice && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-white/[0.12] bg-[#16161d]/95 px-4 py-3 text-sm text-zinc-100">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-zinc-400 hover:text-white" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* REQUESTS */}
      {(incomingRequests.length > 0 || outgoingRequests.length > 0) && (
        <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="surface-obsidian rounded-2xl p-5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
              {ar ? `طلبات واردة (${incomingRequests.length})` : `Incoming Requests (${incomingRequests.length})`}
            </h2>
            {incomingRequests.length === 0 ? (
              <p className="mt-4 text-xs text-zinc-500">{ar ? 'لا توجد طلبات واردة.' : 'No incoming requests.'}</p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {incomingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-col gap-3 rounded-xl border border-white/[0.07] bg-black/40 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProfile(req.fromUid)}
                      className="group flex min-w-0 items-center gap-3 text-start"
                    >
                      <AvatarWithFrame
                        displayName={req.fromDisplayName}
                        photoURL={req.fromPhotoURL}
                        avatarId={req.fromAvatarId}
                        frameId={req.fromFrameId}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white group-hover:underline">
                          {req.fromDisplayName}
                        </p>
                        <p className="font-mono text-xs text-zinc-400" dir="ltr">
                          @{req.fromUsername} · Lv.{req.fromLevel}
                        </p>
                      </div>
                    </button>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleRespond(req, true)}
                        className="btn-crimson inline-flex h-8 items-center gap-1 rounded-lg px-3.5 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        {ar ? 'قبول' : 'Accept'}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleRespond(req, false)}
                        className="inline-flex h-8 items-center rounded-lg border border-white/[0.1] bg-white/[0.03] px-3 text-xs text-zinc-300 hover:text-white"
                      >
                        {ar ? 'رفض' : 'Decline'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="surface-obsidian rounded-2xl p-5">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300">
              {ar ? `طلبات مرسلة (${outgoingRequests.length})` : `Sent Requests (${outgoingRequests.length})`}
            </h2>
            {outgoingRequests.length === 0 ? (
              <p className="mt-4 text-xs text-zinc-500">{ar ? 'لا توجد طلبات معلقة.' : 'No outgoing requests.'}</p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {outgoingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-black/40 p-3"
                  >
                    <button type="button" onClick={() => onOpenProfile(req.toUid)} className="group min-w-0 text-start">
                      <p className="truncate text-sm font-semibold text-white group-hover:underline">
                        {req.toDisplayName}
                      </p>
                      <p className="font-mono text-xs text-zinc-400" dir="ltr">
                        @{req.toUsername} · {ar ? 'بانتظار الموافقة' : 'Pending'}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void onCancelRequest(req)}
                      className="h-8 shrink-0 rounded-lg border border-white/[0.1] bg-white/[0.03] px-3 text-xs text-zinc-300 hover:border-red-500/40 hover:text-red-300"
                    >
                      {ar ? 'إلغاء' : 'Cancel'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* FRIENDS DIRECTORY GRID */}
      <section className="mt-7">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-300">
            {ar ? `الدائرة الحالية (${friends.length})` : `Your Circle (${friends.length})`}
          </h2>
          {friends.length > 0 && (
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder={ar ? 'تصفية...' : 'Filter friends...'}
                className="h-9 rounded-lg border border-white/[0.1] bg-black/45 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
              />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="h-9 rounded-lg border border-white/[0.1] bg-black/45 px-3 text-xs text-zinc-100 focus:border-[var(--md-accent,#dc2626)] focus:outline-none"
              >
                <option value="online">{ar ? 'الترتيب: المتصلون أولاً' : 'Sort: Online'}</option>
                <option value="level">{ar ? 'الترتيب: المستوى' : 'Sort: Level'}</option>
                <option value="username">{ar ? 'الترتيب: الاسم' : 'Sort: Username'}</option>
                <option value="challenge">{ar ? 'الترتيب: المسابقة النشطة' : 'Sort: Active Competition'}</option>
              </select>
            </div>
          )}
        </div>

        {sortedFriends.length === 0 ? (
          <div className="surface-obsidian rounded-2xl px-6 py-16 text-center">
            <Users className="mx-auto h-9 w-9 text-zinc-600" />
            <p className="mt-3 text-sm font-semibold text-white">
              {friends.length === 0
                ? ar
                  ? 'لا يوجد أصدقاء بعد'
                  : 'No friends yet'
                : ar
                ? 'لا توجد نتائج مطابقة'
                : 'No matching friends'}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              {ar
                ? 'ابحث عن صديقك باستخدام اسم المستخدم أعلاه وأرسل له طلب صداقة.'
                : 'Search by username above and send a friend request to build your circle.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {sortedFriends.map((friend, idx) => {
              const online = isOnlineRecently(friend.lastSeenAt);
              const activeComp = activeChallengeByFriend.get(friend.uid);
              return (
                <div
                  key={friend.uid}
                  style={{ '--stagger-delay': `${Math.min(idx, 9) * 35}ms` } as React.CSSProperties}
                  className="stagger-in surface-obsidian surface-interactive flex flex-col justify-between rounded-2xl p-4"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProfile(friend.uid)}
                    className="group flex items-start gap-3.5 text-start"
                  >
                    <div className="relative shrink-0">
                      <AvatarWithFrame
                        displayName={friend.displayName}
                        photoURL={friend.photoURL}
                        avatarId={friend.avatarId}
                        frameId={friend.frameId}
                        size="md"
                      />
                      <span
                        title={online ? (ar ? 'متصل الآن' : 'Online') : ar ? 'غير متصل' : 'Offline'}
                        className={`absolute bottom-0 end-0 h-3 w-3 rounded-full border-2 border-[#121217] ${
                          online ? 'bg-[var(--md-accent,#dc2626)] shadow-[0_0_8px_rgba(220,38,38,0.9)]' : 'bg-zinc-600'
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-white group-hover:underline">
                        {friend.displayName}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-xs text-zinc-400" dir="ltr">
                        @{friend.username}
                      </p>
                      <div className="mt-1.5 flex items-center gap-2 text-[11px] text-zinc-400">
                        <span className="font-mono font-semibold text-[var(--md-accent,#dc2626)]">
                          Lv.{friend.level}
                        </span>
                        <span className="text-zinc-700">·</span>
                        <span className="truncate">{getRankLabel(friend.rank, lang)}</span>
                      </div>
                    </div>
                  </button>

                  {activeComp && (
                    <div className="mt-3 flex items-center gap-1.5 rounded-lg border border-[var(--md-accent,#dc2626)]/25 bg-[var(--md-accent,#dc2626)]/10 px-2.5 py-1.5 text-[11px] text-zinc-200">
                      <Swords className="h-3 w-3 shrink-0 text-[var(--md-accent,#dc2626)]" />
                      <span className="truncate">{activeComp}</span>
                    </div>
                  )}

                  <div className="mt-3.5 flex items-center justify-between border-t border-white/[0.06] pt-3">
                    <span className="text-[11px] text-zinc-500">
                      {online ? (ar ? 'متصل الآن' : 'Active now') : ar ? 'غير متصل' : 'Offline'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(friend.uid)}
                        className="rounded-lg border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/[0.1] hover:text-white"
                      >
                        {ar ? 'الملف' : 'Profile'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRemoveTarget(friend)}
                        title={ar ? 'إزالة صديق' : 'Remove friend'}
                        aria-label={ar ? 'إزالة صديق' : 'Remove friend'}
                        className="rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-red-950/60 hover:text-red-300"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title={ar ? 'إزالة الصديق' : 'Remove Friend'}
        description={
          removeTarget
            ? ar
              ? `هل أنت متأكد من إزالة @${removeTarget.username} من قائمة أصدقائك؟`
              : `Are you sure you want to remove @${removeTarget.username} from your friends list?`
            : ''
        }
        confirmLabel={ar ? 'إزالة' : 'Remove'}
        cancelLabel={ar ? 'إلغاء' : 'Cancel'}
        danger
        onConfirm={() => void handleConfirmRemove()}
        onCancel={() => setRemoveTarget(null)}
      />
    </div>
  );
};
