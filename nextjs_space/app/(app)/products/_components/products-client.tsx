'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FadeIn, Stagger, StaggerItem } from '@/components/ui/animate';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/layouts/page-header';
import {
  LayoutGrid,
  Plus,
  Pencil,
  Trash2,
  ArrowUpRight,
} from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@/context/locale-context';
import { useLiveRefresh } from '@/context/live-updates-context';
import { cn } from '@/lib/utils';
import {
  TEAM_PRODUCT_ICONS,
  getTeamProductIcon,
  type TeamProductIconKey,
} from '@/lib/team-products';

type ProductDepartment = {
  departmentId: string;
  department: { id: string; name: string };
};

type TeamProduct = {
  id: string;
  title: string;
  description: string | null;
  url: string;
  iconKey: string;
  sortOrder: number;
  isActive: boolean;
  departments: ProductDepartment[];
};

type DepartmentOption = { id: string; name: string };

type FormState = {
  title: string;
  description: string;
  url: string;
  iconKey: TeamProductIconKey;
  sortOrder: string;
  isActive: boolean;
  departmentIds: string[];
};

const emptyForm = (): FormState => ({
  title: '',
  description: '',
  url: '',
  iconKey: 'link',
  sortOrder: '0',
  isActive: true,
  departmentIds: [],
});

export function ProductsClient({ canManage }: { canManage: boolean }) {
  const { t } = useTranslation();
  const [products, setProducts] = useState<TeamProduct[]>([]);
  const [departments, setDepartments] = useState<DepartmentOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [showDialog, setShowDialog] = useState(false);
  const [editing, setEditing] = useState<TeamProduct | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);

  const fetchData = useCallback(() => {
    setLoading(true);
    const productsUrl = canManage ? '/api/products?manage=1' : '/api/products';
    const requests: Promise<unknown>[] = [fetch(productsUrl).then((r) => r.json())];
    if (canManage) {
      requests.push(fetch('/api/departments').then((r) => r.json()));
    }
    Promise.all(requests)
      .then(([productsData, departmentsData]) => {
        setProducts(Array.isArray(productsData) ? productsData : []);
        if (canManage) {
          const list = Array.isArray(departmentsData) ? departmentsData : [];
          setDepartments(list.map((d: DepartmentOption) => ({ id: d.id, name: d.name })));
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [canManage]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useLiveRefresh(canManage ? ['products', 'departments'] : ['products'], () => {
    fetchData();
  });

  function openCreate() {
    setEditing(null);
    setForm(emptyForm());
    setShowDialog(true);
  }

  function openEdit(product: TeamProduct) {
    setEditing(product);
    setForm({
      title: product.title,
      description: product.description ?? '',
      url: product.url,
      iconKey: (product.iconKey as TeamProductIconKey) || 'link',
      sortOrder: String(product.sortOrder ?? 0),
      isActive: product.isActive,
      departmentIds: (product.departments ?? []).map((d) => d.departmentId),
    });
    setShowDialog(true);
  }

  function toggleDepartment(id: string) {
    setForm((prev) => ({
      ...prev,
      departmentIds: prev.departmentIds.includes(id)
        ? prev.departmentIds.filter((x) => x !== id)
        : [...prev.departmentIds, id],
    }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const url = editing ? `/api/products/${editing.id}` : '/api/products';
      const method = editing ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: form.title,
          description: form.description,
          url: form.url,
          iconKey: form.iconKey,
          sortOrder: Number(form.sortOrder) || 0,
          isActive: form.isActive,
          departmentIds: form.departmentIds,
        }),
      });
      if (!res.ok) {
        const data = await res.json();
        toast.error(data?.error ?? t('common.error'));
        return;
      }
      toast.success(editing ? t('products.updated') : t('products.created'));
      setShowDialog(false);
      fetchData();
    } catch {
      toast.error(t('common.serverError'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm(t('products.deleteConfirm'))) return;
    try {
      const res = await fetch(`/api/products/${id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json();
        toast.error(data?.error ?? t('common.error'));
        return;
      }
      toast.success(t('products.deleted'));
      fetchData();
    } catch {
      toast.error(t('common.error'));
    }
  }

  function accessLabel(product: TeamProduct): string {
    const depts = product.departments ?? [];
    if (depts.length === 0) return t('products.accessAll');
    return depts.map((d) => d.department?.name).filter(Boolean).join(', ');
  }

  const visible = canManage ? products : products.filter((p) => p.isActive);

  return (
    <div className="space-y-6">
      <FadeIn>
        <PageHeader
          title={t('products.title')}
          description={t('products.subtitle')}
          icon={<LayoutGrid className="h-6 w-6 text-primary" aria-hidden />}
          actions={
            canManage ? (
              <Button onClick={openCreate} className="gap-2 shrink-0">
                <Plus className="h-4 w-4" />
                {t('products.add')}
              </Button>
            ) : undefined
          }
        />
      </FadeIn>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-36 rounded-lg" />
          ))}
        </div>
      ) : visible.length === 0 ? (
        <Card>
          <CardContent className="p-10 text-center text-muted-foreground">
            {canManage ? t('products.emptyAdmin') : t('products.empty')}
          </CardContent>
        </Card>
      ) : (
        <Stagger staggerDelay={0.05}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {visible.map((product) => {
              const Icon = getTeamProductIcon(product.iconKey);
              return (
                <StaggerItem key={product.id}>
                  <Card
                    className={cn(
                      'group h-full transition-colors hover:border-primary/40',
                      !product.isActive && 'opacity-60',
                    )}
                  >
                    <CardContent className="p-5 flex flex-col h-full gap-4">
                      <div className="flex items-start gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-medium text-lg leading-snug truncate">
                              {product.title}
                            </h3>
                            {canManage && (
                              <div className="flex gap-0.5 shrink-0">
                                <Button
                                  size="icon-sm"
                                  variant="ghost"
                                  onClick={() => openEdit(product)}
                                  aria-label={t('common.edit')}
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button
                                  size="icon-sm"
                                  variant="ghost"
                                  onClick={() => handleDelete(product.id)}
                                  aria-label={t('common.delete')}
                                >
                                  <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                              </div>
                            )}
                          </div>
                          {!product.isActive && canManage && (
                            <p className="text-xs text-amber-400 mt-0.5">{t('products.inactive')}</p>
                          )}
                          <p className="text-xs text-muted-foreground mt-1">
                            {t('products.accessLabel')}: {accessLabel(product)}
                          </p>
                          {product.description && (
                            <p className="text-sm text-muted-foreground mt-1 line-clamp-3">
                              {product.description}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="mt-auto">
                        <Button asChild variant="outline" className="w-full justify-between gap-2">
                          <a href={product.url} target="_blank" rel="noopener noreferrer">
                            <span className="truncate">{t('products.open')}</span>
                            <ArrowUpRight className="h-4 w-4 shrink-0 opacity-70 group-hover:opacity-100" />
                          </a>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </StaggerItem>
              );
            })}
          </div>
        </Stagger>
      )}

      {canManage && (
        <Dialog open={showDialog} onOpenChange={setShowDialog}>
          <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {editing ? t('products.editTitle') : t('products.createTitle')}
              </DialogTitle>
            </DialogHeader>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="product-title">{t('products.nameLabel')}</Label>
                <Input
                  id="product-title"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder={t('products.namePlaceholder')}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="product-url">{t('products.urlLabel')}</Label>
                <Input
                  id="product-url"
                  type="url"
                  value={form.url}
                  onChange={(e) => setForm({ ...form, url: e.target.value })}
                  placeholder="https://"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="product-desc">{t('products.descriptionLabel')}</Label>
                <Textarea
                  id="product-desc"
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder={t('products.descriptionPlaceholder')}
                  rows={3}
                />
              </div>
              <div className="space-y-2">
                <Label>{t('products.iconLabel')}</Label>
                <div className="grid grid-cols-4 gap-2">
                  {TEAM_PRODUCT_ICONS.map(({ key, Icon, label }) => (
                    <button
                      key={key}
                      type="button"
                      title={label}
                      onClick={() => setForm({ ...form, iconKey: key })}
                      className={cn(
                        'flex h-10 items-center justify-center rounded-lg border transition-colors',
                        form.iconKey === key
                          ? 'border-primary bg-primary/15 text-primary'
                          : 'border-border text-muted-foreground hover:bg-accent',
                      )}
                    >
                      <Icon className="h-4 w-4" />
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <Label>{t('products.departmentsLabel')}</Label>
                <p className="text-xs text-muted-foreground">{t('products.departmentsHint')}</p>
                <div className="max-h-40 overflow-y-auto rounded-lg border border-border p-2 space-y-1">
                  {departments.length === 0 ? (
                    <p className="text-sm text-muted-foreground px-1 py-2">{t('products.noDepartments')}</p>
                  ) : (
                    departments.map((dept) => (
                      <label
                        key={dept.id}
                        className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={form.departmentIds.includes(dept.id)}
                          onChange={() => toggleDepartment(dept.id)}
                          className="rounded border-input"
                        />
                        <span className="truncate">{dept.name}</span>
                      </label>
                    ))
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="product-order">{t('products.orderLabel')}</Label>
                  <Input
                    id="product-order"
                    type="number"
                    value={form.sortOrder}
                    onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="product-active">{t('products.activeLabel')}</Label>
                  <label
                    htmlFor="product-active"
                    className="flex h-10 items-center gap-2 rounded-lg border border-border px-3 text-sm"
                  >
                    <input
                      id="product-active"
                      type="checkbox"
                      checked={form.isActive}
                      onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                      className="rounded border-input"
                    />
                    {t('products.activeHint')}
                  </label>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="ghost" onClick={() => setShowDialog(false)}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" loading={saving}>
                  {t('common.save')}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
