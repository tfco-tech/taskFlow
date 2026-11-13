'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Handshake, KanbanSquare, LayoutList, Plus, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layouts/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/context/locale-context';
import { useLiveRefresh } from '@/context/live-updates-context';
import { OFFER_STAGES, offerDisplayTitle } from '@/lib/offer-stages';
import { OfferCard, type OfferListItem } from '@/components/offer-card';
import { OfferStageDot } from '@/components/offer-stage-badge';
import { moveOfferStage, OfferRejectDialog, offerStageNeedsDialog } from '@/components/offer-stage-dialog';
import { CreateOfferDialog } from './create-offer-dialog';

const VIEW_KEY = 'taskflow_offers_view';

type Scope = '' | 'mine' | 'unassigned';
type Person = { id: string; name: string };

/** Pill-style segmented control used for scope and view switches. */
function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: React.ReactNode; count?: number }>;
}) {
  return (
    <div role="tablist" className="inline-flex shrink-0 items-center rounded-lg border border-input bg-background p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex h-9 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm transition-colors',
            value === o.value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {o.label}
          {o.count != null && o.count > 0 && (
            <span
              className={cn(
                'rounded-full px-1.5 text-[11px] font-semibold tabular-nums',
                value === o.value ? 'bg-primary-foreground/20' : 'bg-muted text-foreground/80',
              )}
            >
              {o.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

export function OffersClient({
  userId,
  isManager,
  sharesDepartment = false,
  canViewAll = false,
}: {
  userId: string;
  isManager: boolean;
  /** Buyer whose department shares requests: sees teammates' requests too. */
  sharesDepartment?: boolean;
  /** Observer (e.g. head of buying): sees every request, read and comment only. */
  canViewAll?: boolean;
}) {
  const { t } = useTranslation();
  const [items, setItems] = useState<OfferListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [stage, setStage] = useState('');
  const [scope, setScope] = useState<Scope>('');
  const [geo, setGeo] = useState('');
  const [buyerId, setBuyerId] = useState('');
  const [buyers, setBuyers] = useState<Person[]>([]);
  const [unassignedCount, setUnassignedCount] = useState(0);
  const [view, setView] = useState<'list' | 'kanban'>('kanban');
  const [showCreate, setShowCreate] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [pendingMove, setPendingMove] = useState<{ offer: OfferListItem; toStage: string } | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      if (saved === 'list' || saved === 'kanban') setView(saved);
    } catch {
      /* storage unavailable */
    }
  }, []);

  useEffect(() => {
    if (!isManager && !canViewAll) return;
    fetch('/api/offers/people')
      .then((r) => r.json())
      .then((d) => setBuyers(Array.isArray(d?.buyers) ? d.buyers : []))
      .catch(() => undefined);
  }, [isManager, canViewAll]);

  useEffect(() => {
    const h = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(h);
  }, [search]);

  const fetchItems = useCallback(async () => {
    const qs = new URLSearchParams();
    if (debounced) qs.set('q', debounced);
    // Columns already split by stage; the stage filter only applies to the list view.
    if (stage && view === 'list') qs.set('stage', stage);
    if (scope) qs.set('scope', scope);
    if (geo.trim()) qs.set('geo', geo.trim());
    if (buyerId) qs.set('buyerId', buyerId);
    try {
      const [res, unassigned] = await Promise.all([
        fetch(`/api/offers?${qs.toString()}`),
        isManager ? fetch('/api/offers?scope=unassigned&open=1') : Promise.resolve(null),
      ]);
      if (!res.ok) throw new Error();
      setItems(await res.json());
      if (unassigned?.ok) setUnassignedCount(((await unassigned.json()) as unknown[]).length);
    } catch {
      toast.error(t('common.serverError'));
    } finally {
      setLoading(false);
    }
  }, [debounced, stage, view, scope, geo, buyerId, isManager, t]);

  useEffect(() => {
    void fetchItems();
  }, [fetchItems]);

  useLiveRefresh(['offers'], () => void fetchItems());

  const byStage = useMemo(() => {
    const map = new Map<string, OfferListItem[]>(OFFER_STAGES.map((s) => [s, []]));
    for (const o of items) map.get(o.stage)?.push(o);
    return map;
  }, [items]);

  const changeView = (v: 'list' | 'kanban') => {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* storage unavailable */
    }
  };

  async function handleDrop(offerId: string, toStage: string) {
    const offer = items.find((o) => o.id === offerId);
    if (!offer || offer.stage === toStage) return;
    if (offerStageNeedsDialog(toStage)) {
      setPendingMove({ offer, toStage });
      return;
    }
    const prev = items;
    setItems((list) => list.map((o) => (o.id === offerId ? { ...o, stage: toStage, stageChangedAt: new Date().toISOString() } : o)));
    const ok = await moveOfferStage(offerId, { toStage }, t);
    if (!ok) setItems(prev);
    void fetchItems();
  }

  const hasFilters = !!(debounced || (stage && view === 'list') || scope || geo.trim() || buyerId);
  function resetFilters() {
    setSearch('');
    setStage('');
    setScope('');
    setGeo('');
    setBuyerId('');
  }
  const selectCls = 'h-10 rounded-lg border border-input bg-background px-3 text-sm';
  const ownMark = sharesDepartment || isManager || canViewAll;

  const empty = (
    <Card>
      <CardContent className="p-10 text-center">
        <div className="mx-auto mb-3 inline-flex rounded-full bg-primary/10 p-3">
          <Handshake className="h-6 w-6 text-primary" />
        </div>
        <p className="font-medium">{hasFilters ? t('offers.emptyFiltered') : t('offers.emptyNone')}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {hasFilters ? t('offers.emptyFilteredHint') : isManager ? t('offers.emptyManagerHint') : t('offers.emptyBuyerHint')}
        </p>
        {hasFilters ? (
          <Button variant="outline" onClick={resetFilters} className="mt-4 gap-2">
            <X className="h-4 w-4" /> {t('offers.resetFilters')}
          </Button>
        ) : (
          <Button onClick={() => setShowCreate(true)} className="mt-4 gap-2">
            <Plus className="h-4 w-4" /> {t('offers.create')}
          </Button>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-4">
      <PageHeader
        className="pb-2"
        title={t('offers.title')}
        description={
          isManager
            ? t('offers.subtitleManager')
            : canViewAll
              ? t('offers.subtitleObserver')
              : sharesDepartment
                ? t('offers.subtitleBuyerDept')
                : t('offers.subtitleBuyer')
        }
        icon={<Handshake className="h-6 w-6 text-primary" />}
        actions={
          <Button onClick={() => setShowCreate(true)} className="gap-2" size="lg">
            <Plus className="h-4 w-4" /> {t('offers.create')}
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {isManager && (
          <Segmented<Scope>
            value={scope}
            onChange={setScope}
            options={[
              { value: '', label: t('offers.scopeAll') },
              { value: 'mine', label: t('offers.scopeMine') },
              { value: 'unassigned', label: t('offers.scopeUnassigned'), count: unassignedCount },
            ]}
          />
        )}
        {canViewAll && (
          <Segmented<Scope>
            value={scope}
            onChange={setScope}
            options={[
              { value: '', label: t('offers.scopeAll') },
              { value: 'mine', label: t('offers.scopeMine') },
            ]}
          />
        )}
        {sharesDepartment && !canViewAll && (
          <Segmented<Scope>
            value={scope}
            onChange={setScope}
            options={[
              { value: '', label: t('offers.scopeDepartment') },
              { value: 'mine', label: t('offers.scopeMine') },
            ]}
          />
        )}
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder={t('offers.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10"
          />
        </div>
        <Input className="w-[110px] uppercase placeholder:normal-case" placeholder={t('offers.geoFilter')} value={geo} onChange={(e) => setGeo(e.target.value)} />
        {(isManager || canViewAll) && buyers.length > 0 && (
          <select className={cn(selectCls, 'max-w-[200px]')} value={buyerId} onChange={(e) => setBuyerId(e.target.value)}>
            <option value="">{t('offers.allBuyers')}</option>
            {buyers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
        {view === 'list' && (
          <select className={selectCls} value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="">{t('offers.allStages')}</option>
            {OFFER_STAGES.map((s) => (
              <option key={s} value={s}>
                {t(`offers.stage.${s}`)}
              </option>
            ))}
          </select>
        )}
        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={resetFilters} className="gap-1 text-muted-foreground">
            <X className="h-3.5 w-3.5" /> {t('offers.resetFilters')}
          </Button>
        )}
        <div className="ml-auto">
          <Segmented<'kanban' | 'list'>
            value={view}
            onChange={changeView}
            options={[
              { value: 'kanban', label: <><KanbanSquare className="h-4 w-4" /> <span className="hidden sm:inline">{t('tasks.viewKanban')}</span></> },
              { value: 'list', label: <><LayoutList className="h-4 w-4" /> <span className="hidden sm:inline">{t('tasks.viewList')}</span></> },
            ]}
          />
        </div>
      </div>

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-48 rounded-lg" />
          ))}
        </div>
      ) : view === 'list' ? (
        items.length === 0 ? (
          empty
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {items.map((o) => (
              <OfferCard key={o.id} offer={o} isOwn={ownMark && o.buyer?.id === userId} showManagerHints={isManager} />
            ))}
          </div>
        )
      ) : items.length === 0 && !isManager ? (
        empty
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">{isManager ? t('offers.kanbanHint') : t('offers.kanbanHintBuyer')}</p>
          <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-4 xl:mx-0 xl:grid xl:grid-cols-4 xl:overflow-visible xl:px-0">
            {OFFER_STAGES.map((col) => {
              const colItems = byStage.get(col) ?? [];
              const over = dragOver === col;
              return (
                <section
                  key={col}
                  aria-label={t(`offers.stage.${col}`)}
                  className="flex w-[82vw] max-w-[300px] shrink-0 snap-start flex-col rounded-xl bg-muted/30 xl:w-auto xl:max-w-none"
                >
                  <header className="flex items-center justify-between gap-2 px-3 pb-1.5 pt-3">
                    <span className="flex items-center gap-2 text-sm font-medium text-foreground/90">
                      <OfferStageDot stage={col} />
                      {t(`offers.stage.${col}`)}
                    </span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {colItems.length}
                    </span>
                  </header>
                  <div
                    onDragOver={(e) => {
                      if (!isManager || !draggingId) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOver !== col) setDragOver(col);
                    }}
                    onDragLeave={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragOver((c) => (c === col ? null : c));
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const id = e.dataTransfer.getData('text/plain') || draggingId;
                      setDragOver(null);
                      setDraggingId(null);
                      if (id) void handleDrop(id, col);
                    }}
                    className={cn(
                      'kanban-col flex min-h-[160px] flex-1 flex-col gap-2.5 rounded-b-xl p-2 transition-colors',
                      over && 'bg-primary/10 ring-2 ring-inset ring-primary/40',
                    )}
                  >
                    {colItems.length === 0 ? (
                      <div
                        className={cn(
                          'flex flex-1 items-center justify-center rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground',
                          over ? 'border-primary/60' : 'border-border/70',
                        )}
                      >
                        {over ? t('tasks.kanbanDropHere') : isManager && draggingId ? t('offers.dropHint') : t('offers.columnEmpty')}
                      </div>
                    ) : (
                      colItems.map((o) => (
                        <div key={o.id} className={cn('transition-opacity', draggingId === o.id && 'opacity-40')}>
                          <OfferCard
                            offer={o}
                            compact
                            hideStage
                            isOwn={ownMark && o.buyer?.id === userId}
                            showManagerHints={isManager}
                            draggable={isManager}
                            onDragStart={(e) => {
                              if (!isManager) return;
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', o.id);
                              setDraggingId(o.id);
                            }}
                            onDragEnd={() => {
                              setDraggingId(null);
                              setDragOver(null);
                            }}
                          />
                        </div>
                      ))
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}

      {showCreate && (
        <CreateOfferDialog
          isManager={isManager}
          currentUserId={userId}
          onClose={() => setShowCreate(false)}
          onCreated={() => {
            setShowCreate(false);
            void fetchItems();
          }}
        />
      )}
      {pendingMove && (
        <OfferRejectDialog
          offerId={pendingMove.offer.id}
          offerName={offerDisplayTitle(pendingMove.offer)}
          onClose={() => setPendingMove(null)}
          onDone={() => {
            setPendingMove(null);
            void fetchItems();
          }}
        />
      )}
    </div>
  );
}
