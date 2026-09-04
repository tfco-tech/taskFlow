'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Lightbulb,
  X,
  ChevronDown,
  ChevronUp,
  Building2,
  Users,
  ListTodo,
  ArrowRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/context/locale-context';
import type { Messages } from '@/lib/i18n/get-message';

const STEP_ICONS = [Building2, Users, ListTodo, ArrowRight];

function getOnboardingSteps(messages: Messages, roleKey: string) {
  const onboarding = messages.onboarding as Messages | undefined;
  const steps = onboarding?.steps as Messages | undefined;
  const roleSteps = steps?.[roleKey];
  return Array.isArray(roleSteps) ? (roleSteps as { title: string; text: string }[]) : [];
}

export function OnboardingGuide({ role, isSuperAdmin = false }: { role: string; isSuperAdmin?: boolean }) {
  const storageKey = 'taskflow_onboarding_hidden';
  const [mounted, setMounted] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const { t, messages } = useTranslation();

  useEffect(() => {
    setMounted(true);
    try {
      setHidden(localStorage.getItem(storageKey) === '1');
    } catch {}
  }, []);

  function dismiss() {
    setHidden(true);
    try { localStorage.setItem(storageKey, '1'); } catch {}
  }

  if (!mounted || hidden) return null;

  const roleKey = role === 'ADMIN' || isSuperAdmin ? 'ADMIN' : role === 'HEAD' ? 'HEAD' : 'EMPLOYEE';
  const intro = t(`onboarding.intro.${roleKey}`);
  const steps = getOnboardingSteps(messages, roleKey);

  return (
    <Card className="border-primary/25 bg-primary/5">
      <CardContent className="p-5">
        <div className="flex items-start gap-3">
          <div className="rounded-md bg-primary/15 p-2 shrink-0">
            <Lightbulb className="h-5 w-5 text-primary" aria-hidden />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-semibold text-lg">{t('onboarding.welcome')}</h2>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="icon-sm" onClick={() => setCollapsed((c) => !c)} aria-label={collapsed ? t('common.expand') : t('common.collapse')}>
                  {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                </Button>
                <Button variant="ghost" size="icon-sm" onClick={dismiss} aria-label={t('common.hideHint')}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <p className="text-sm text-muted-foreground mt-1">{intro} {t('onboarding.startHint')}</p>

            {!collapsed && (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
                  {steps.map((s, i) => {
                    const Icon = STEP_ICONS[i] ?? ListTodo;
                    return (
                      <div key={i} className="rounded-lg border border-border bg-card/60 p-3">
                        <div className="flex items-center gap-2 mb-1.5">
                          <Icon className="h-4 w-4 text-primary shrink-0" />
                          <span className="text-sm font-medium">{s.title}</span>
                        </div>
                        <p className="text-xs text-muted-foreground leading-relaxed">{s.text}</p>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-4 rounded-lg bg-muted/40 px-3 py-2 flex items-center gap-2 flex-wrap text-xs">
                  <span className="text-muted-foreground">{t('onboarding.flowLabel')}</span>
                  <span className="font-medium px-2 py-0.5 rounded-full bg-primary/15 text-primary">{t('onboarding.flowManager')}</span>
                  <ArrowRight className="h-3 w-3 text-muted-foreground" />
                  <span className="font-medium px-2 py-0.5 rounded-full bg-primary/15 text-primary">{t('onboarding.flowDept')}</span>
                  <ArrowRight className="h-3 w-3 text-muted-foreground" />
                  <span className="font-medium px-2 py-0.5 rounded-full bg-primary/15 text-primary">{t('onboarding.flowExecutor')}</span>
                </div>
                <button onClick={dismiss} className="mt-3 text-xs text-muted-foreground hover:text-foreground underline underline-offset-2">
                  {t('onboarding.dismiss')}
                </button>
              </>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
