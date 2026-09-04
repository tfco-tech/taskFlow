'use client';

import { FadeIn } from '@/components/ui/animate';
import { GitBranch } from 'lucide-react';
import { OrgChartView } from '@/components/org-chart-view';
import { HelpTip } from '@/components/ui/help-tip';
import { PageHeader } from '@/components/layouts/page-header';
import { useTranslation } from '@/context/locale-context';

export function TeamClient() {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <FadeIn>
        <PageHeader
          title={t('orgChart.title')}
          description={t('orgChart.subtitle')}
          icon={<GitBranch className="h-7 w-7 text-primary" aria-hidden />}
          tip={<HelpTip text={t('orgChart.helpTip')} />}
        />
      </FadeIn>

      <OrgChartView />
    </div>
  );
}
