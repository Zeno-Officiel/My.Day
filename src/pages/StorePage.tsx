import React, { useMemo, useState } from 'react';
import { Check, Coins, Eye, Lock, Package, Play, ShoppingBag, Sparkles, Zap } from 'lucide-react';
import { getThemeMeta, STORE_ITEMS } from '../lib/gamification';
import { applyThemeAndAccent, playSoundPack } from '../lib/themes';
import { useLanguage } from '../lib/i18n';
import { AvatarWithFrame } from '../components/AvatarWithFrame';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { AnimatedNumber } from '../components/ui/MotionPrimitives';
import type {
  AchievementClaim,
  InventoryItem,
  PlayerProfile,
  StoreCategory,
  StoreItemDef,
} from '../types/gamification';

interface StorePageProps {
  profile: PlayerProfile | null;
  inventory: InventoryItem[];
  ownedItemIds: Set<string>;
  claims: AchievementClaim[];
  onPurchase: (itemId: string) => Promise<{ ok: boolean; error?: string }>;
  onActivateBoost: (itemId: string) => Promise<{ ok: boolean; error?: string }>;
  onEquip: (
    patch: Partial<
      Pick<
        PlayerProfile,
        'equippedTheme' | 'equippedAccent' | 'equippedSound' | 'equippedFrame' | 'equippedAvatar'
      >
    >
  ) => Promise<{ ok: boolean; error?: string }>;
}

export const StorePage: React.FC<StorePageProps> = ({
  profile,
  inventory,
  ownedItemIds,
  claims,
  onPurchase,
  onActivateBoost,
  onEquip,
}) => {
  const { lang } = useLanguage();
  const ar = lang === 'ar';

  const [activeTab, setActiveTab] = useState<StoreCategory | 'inventory'>('themes');
  const [confirmItem, setConfirmItem] = useState<StoreItemDef | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const items = useMemo(() => {
    if (activeTab === 'inventory') {
      return STORE_ITEMS.filter(
        (it) =>
          ownedItemIds.has(it.id) ||
          (it.consumable && (inventory.find((i) => i.itemId === it.id)?.quantity ?? 0) > 0)
      );
    }
    return STORE_ITEMS.filter((it) => it.category === activeTab);
  }, [activeTab, ownedItemIds, inventory]);

  if (!profile) return null;

  const isEquipped = (item: StoreItemDef): boolean => {
    if (item.themeId) return profile.equippedTheme === item.themeId;
    if (item.accentId) return profile.equippedAccent === item.accentId;
    if (item.soundId) return profile.equippedSound === item.soundId;
    if (item.frameId) return profile.equippedFrame === item.frameId;
    if (item.avatarId) return profile.equippedAvatar === item.avatarId;
    return false;
  };

  const handleEquip = async (item: StoreItemDef) => {
    setBusyId(item.id);
    setFeedback(null);
    try {
      const patch: Partial<PlayerProfile> = {};
      if (item.themeId) patch.equippedTheme = item.themeId;
      if (item.accentId) patch.equippedAccent = item.accentId;
      if (item.soundId) patch.equippedSound = item.soundId;
      if (item.frameId) patch.equippedFrame = item.frameId;
      if (item.avatarId) patch.equippedAvatar = item.avatarId;
      const res = await onEquip(patch);
      if (res.ok) {
        if (item.soundId) playSoundPack(item.soundId, true);
        setFeedback(ar ? 'تم التفعيل بنجاح.' : 'Equipped.');
      } else {
        setFeedback(res.error ?? 'Failed');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handlePreview = (item: StoreItemDef) => {
    if (item.soundId) {
      playSoundPack(item.soundId, true);
    } else if (item.themeId) {
      applyThemeAndAccent(item.themeId, profile.equippedAccent);
      window.setTimeout(() => applyThemeAndAccent(profile.equippedTheme, profile.equippedAccent), 3000);
    } else if (item.accentId) {
      applyThemeAndAccent(profile.equippedTheme, item.accentId);
      window.setTimeout(() => applyThemeAndAccent(profile.equippedTheme, profile.equippedAccent), 3000);
    }
  };

  const categories: Array<{ id: StoreCategory | 'inventory'; label: string }> = [
    { id: 'themes', label: ar ? 'الثيمات' : 'Themes' },
    { id: 'accents', label: ar ? 'الألوان' : 'Accents' },
    { id: 'sounds', label: ar ? 'الأصوات' : 'Sounds' },
    { id: 'avatars', label: ar ? 'الأفاتار' : 'Avatars' },
    { id: 'frames', label: ar ? 'الإطارات' : 'Frames' },
    { id: 'boosts_xp', label: ar ? 'مضاعفة XP' : '2x XP' },
    { id: 'boosts_coins', label: ar ? 'مضاعفة العملات' : '2x Coins' },
    { id: 'exclusive', label: ar ? 'حصرية' : 'Exclusive' },
    { id: 'inventory', label: ar ? 'حقيبتي' : 'Inventory' },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      {/* Storefront Hero Banner */}
      <header className="relative overflow-hidden rounded-2xl surface-crimson p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -end-12 h-72 w-72 rounded-full opacity-20 blur-3xl"
          style={{ background: 'radial-gradient(circle, var(--md-accent, #dc2626), transparent 70%)' }}
        />
        <div className="relative z-10 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-medium tracking-wider text-zinc-300">
              {ar ? 'متجر التخصيص' : 'Digital Storefront'}
            </p>
            <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              {ar ? 'متجر My Day' : 'My Day Store'}
            </h1>
            <p className="mt-2 max-w-xl text-sm text-zinc-300">
              {ar
                ? 'خصّص مظهرك وأصواتك وفعّل مضاعفات XP والعملات باستخدام عملاتك المكتسبة.'
                : 'Customize themes, accents, sounds, avatars, frames, and boosts with your earned Coins.'}
            </p>
          </div>

          <div className="flex items-center gap-6 shrink-0 border-t border-white/[0.1] pt-4 sm:border-t-0 sm:pt-0">
            <div>
              <p className="text-xs text-zinc-400">{ar ? 'رصيدك' : 'Balance'}</p>
              <p className="mt-1 flex items-center gap-2 font-mono text-2xl font-bold text-white sm:text-3xl">
                <Coins className="h-5 w-5 text-[var(--md-accent,#dc2626)]" />
                <AnimatedNumber value={profile.coins} />
              </p>
            </div>
            <div className="h-10 w-px bg-white/[0.1]" aria-hidden="true" />
            <div>
              <p className="text-xs text-zinc-400">{ar ? 'المملوك' : 'Owned'}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-white sm:text-3xl">
                <AnimatedNumber value={ownedItemIds.size} />
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Horizontal Category Shelf */}
      <nav className="mt-6 flex gap-1.5 overflow-x-auto pb-2" aria-label={ar ? 'فئات المتجر' : 'Store categories'}>
        {categories.map((cat) => {
          const active = activeTab === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setActiveTab(cat.id);
                setFeedback(null);
              }}
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border px-4 text-xs font-medium transition-all whitespace-nowrap ${
                active
                  ? 'border-[var(--md-accent,#dc2626)] bg-[var(--md-accent,#dc2626)] text-white shadow-[0_8px_20px_-8px_rgba(220,38,38,0.65)]'
                  : 'border-white/[0.09] bg-[#141418]/85 text-zinc-300 hover:border-white/25 hover:text-white'
              }`}
            >
              {cat.id === 'inventory' && <Package className="h-3.5 w-3.5" />}
              {cat.label}
            </button>
          );
        })}
      </nav>

      {feedback && (
        <div className="mt-3 rounded-xl border border-white/[0.14] bg-[#141418]/90 px-4 py-2.5 text-sm text-white">
          {feedback}
        </div>
      )}

      {/* Product Showcase Grid */}
      {items.length === 0 ? (
        <div className="mt-6 surface-obsidian rounded-2xl px-6 py-16 text-center">
          <Package className="mx-auto h-8 w-8 text-zinc-600" />
          <p className="mt-3 text-sm text-zinc-400">
            {ar ? 'لا توجد عناصر في هذه الفئة بعد.' : 'No items in this category yet.'}
          </p>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, idx) => {
            const owned = ownedItemIds.has(item.id);
            const invQty = inventory.find((i) => i.itemId === item.id)?.quantity ?? 0;
            const equipped = isEquipped(item);
            const meetsLevel = !item.requiredLevel || profile.level >= item.requiredLevel;
            const meetsAch =
              !item.requiredAchievementId ||
              claims.some((c) => c.achievementId === item.requiredAchievementId);
            const locked = Boolean(item.exclusive && (!meetsLevel || !meetsAch) && !owned);
            const canPreview = Boolean(item.soundId || item.themeId || item.accentId);

            return (
              <article
                key={item.id}
                style={{ '--stagger-delay': `${Math.min(idx * 35, 240)}ms` } as React.CSSProperties}
                className={`stagger-in group flex flex-col justify-between overflow-hidden rounded-2xl transition-all duration-200 ${
                  equipped ? 'surface-crimson' : 'surface-obsidian surface-interactive'
                }`}
              >
                {/* Full-bleed Visual Showcase Bay */}
                <div className="relative flex h-40 items-center justify-center overflow-hidden border-b border-white/[0.08] bg-[#0c0c10]">
                  {item.themeId ? (
                    item.imageUrl ? (
                      <>
                        <img
                          src={item.imageUrl}
                          alt={ar ? item.nameAr : item.nameEn}
                          loading="lazy"
                          className={`h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105 ${
                            item.themeId === 'animated_crimson' ? 'animate-bg-float' : ''
                          }`}
                        />
                        <div
                          className="pointer-events-none absolute inset-0"
                          style={{ background: 'linear-gradient(to top, rgba(12,12,16,0.68), transparent 58%)' }}
                        />
                      </>
                    ) : (
                      <div
                        className="h-full w-full transition-transform duration-500 group-hover:scale-105"
                        style={{
                          background: `${getThemeMeta(item.themeId).overlay}, ${getThemeMeta(item.themeId).bg}`,
                        }}
                      />
                    )
                  ) : item.frameId ? (
                    <div className="transition-transform duration-300 group-hover:scale-105">
                      <AvatarWithFrame
                        displayName={profile.displayName}
                        photoURL={profile.photoURL}
                        avatarId={profile.equippedAvatar}
                        frameId={item.frameId}
                        size="xl"
                      />
                    </div>
                  ) : item.avatarId && item.category === 'avatars' ? (
                    <div className="transition-transform duration-300 group-hover:scale-105">
                      <AvatarWithFrame
                        displayName={profile.displayName}
                        photoURL={profile.photoURL}
                        avatarId={item.avatarId}
                        frameId={profile.equippedFrame}
                        size="xl"
                      />
                    </div>
                  ) : item.imageUrl ? (
                    item.id === 'exclusive_achievement_effect' ||
                    item.id === 'exclusive_habit_effect' ||
                    item.id === 'exclusive_level_up_effect' ? (
                      <img
                        src={item.imageUrl}
                        alt={ar ? item.nameAr : item.nameEn}
                        loading="lazy"
                        className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <img
                        src={item.imageUrl}
                        alt={ar ? item.nameAr : item.nameEn}
                        loading="lazy"
                        className={`p-3 object-contain drop-shadow-[0_10px_22px_rgba(0,0,0,0.65)] transition-transform duration-300 group-hover:scale-105 ${
                          item.id.includes('_name_effect') ? 'h-full w-full' : 'h-32 w-32'
                        }`}
                      />
                    )
                  ) : item.accentId ? (
                    <div
                      className="h-12 w-12 rounded-full shadow-[0_0_26px_rgba(255,255,255,0.12)] transition-transform duration-300 group-hover:scale-110"
                      style={{ backgroundColor: item.accentHex }}
                    />
                  ) : item.avatarId ? (
                    <AvatarWithFrame
                      displayName={profile.displayName}
                      photoURL={profile.photoURL}
                      avatarId={item.avatarId}
                      frameId={profile.equippedFrame}
                      size="lg"
                    />
                  ) : item.boostType === 'double_xp' ? (
                    <Zap className="h-10 w-10 text-[var(--md-accent,#dc2626)] transition-transform duration-300 group-hover:scale-110" />
                  ) : item.boostType === 'double_coins' ? (
                    <Coins className="h-10 w-10 text-zinc-100 transition-transform duration-300 group-hover:scale-110" />
                  ) : (
                    <Sparkles className="h-9 w-9 text-zinc-300 transition-transform duration-300 group-hover:scale-110" />
                  )}

                  {canPreview && (
                    <button
                      type="button"
                      onClick={() => handlePreview(item)}
                      title={ar ? 'معاينة' : 'Preview'}
                      className="absolute top-3 end-3 flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.14] bg-black/65 text-zinc-200 backdrop-blur-md transition-colors hover:border-[var(--md-accent,#dc2626)] hover:text-white"
                    >
                      {item.soundId ? <Play className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <h2 className="text-base font-semibold text-white">{ar ? item.nameAr : item.nameEn}</h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                      {ar ? item.descAr : item.descEn}
                    </p>
                    {item.consumable && invQty > 0 && (
                      <p className="mt-2 font-mono text-xs tabular-nums text-zinc-200">
                        {ar ? `في حقيبتك: ${invQty}` : `Owned qty: ${invQty}`}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-white/[0.08] pt-3.5">
                    <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold tabular-nums text-white">
                      {item.exclusive ? (
                        <span className="text-zinc-300">{ar ? 'حصري' : 'Exclusive'}</span>
                      ) : item.price === 0 ? (
                        <span className="text-zinc-300">{ar ? 'مجاني' : 'Free'}</span>
                      ) : (
                        <>
                          <Coins className="h-3.5 w-3.5 text-[var(--md-accent,#dc2626)]" />
                          <span>{item.price.toLocaleString()}</span>
                        </>
                      )}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {locked ? (
                        <span className="inline-flex h-9 items-center gap-1.5 text-xs text-zinc-500">
                          <Lock className="h-3.5 w-3.5" />
                          {item.requiredLevel ? `Lv ${item.requiredLevel}` : ar ? 'مغلق' : 'Locked'}
                        </span>
                      ) : item.consumable && invQty > 0 ? (
                        <>
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={async () => {
                              setBusyId(item.id);
                              const res = await onActivateBoost(item.id);
                              setFeedback(
                                res.ok ? (ar ? 'تم التفعيل!' : 'Boost activated!') : res.error ?? 'Failed'
                              );
                              setBusyId(null);
                            }}
                            className="btn-crimson h-9 rounded-xl px-3.5 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            {ar ? 'تفعيل' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmItem(item)}
                            className="h-9 rounded-xl border border-white/[0.12] px-2.5 font-mono text-xs text-zinc-200 transition-colors hover:bg-white/[0.08] hover:text-white"
                          >
                            +1
                          </button>
                        </>
                      ) : owned && !item.consumable ? (
                        equipped ? (
                          <span className="inline-flex h-9 items-center gap-1.5 text-xs font-semibold text-white">
                            <Check className="h-4 w-4 text-[var(--md-accent,#dc2626)]" />
                            {ar ? 'مُفعّل' : 'Equipped'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleEquip(item)}
                            className="h-9 rounded-xl border border-white/[0.16] bg-white/[0.06] px-4 text-xs font-medium text-white transition-colors hover:border-[var(--md-accent,#dc2626)] hover:bg-white/[0.12]"
                          >
                            {ar ? 'تطبيق' : 'Equip'}
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmItem(item)}
                          className="btn-crimson inline-flex h-9 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white"
                        >
                          <ShoppingBag className="h-3.5 w-3.5" />
                          {ar ? 'شراء' : 'Buy'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={confirmItem !== null}
        title={ar ? 'تأكيد الشراء' : 'Confirm Purchase'}
        description={
          confirmItem
            ? ar
              ? `هل تريد شراء "${confirmItem.nameAr}" مقابل ${confirmItem.price} عملة؟`
              : `Purchase "${confirmItem.nameEn}" for ${confirmItem.price} Coins?`
            : ''
        }
        onCancel={() => setConfirmItem(null)}
        onConfirm={async () => {
          if (!confirmItem) return;
          const res = await onPurchase(confirmItem.id);
          setFeedback(
            res.ok ? (ar ? 'تمت عملية الشراء بنجاح!' : 'Purchase completed!') : res.error ?? 'Failed'
          );
          setConfirmItem(null);
        }}
      />
    </div>
  );
};
