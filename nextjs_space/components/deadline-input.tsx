'use client';

import { useMemo, useState } from 'react';
import { addDays, startOfDay } from 'date-fns';
import { enUS, ru, uk } from 'date-fns/locale';
import { Calendar as CalendarIcon, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  composeDeadlineInputValue,
  deadlineApiToInputValue,
  deadlineValueToLocalParts,
  parseDeadlineInput,
} from '@/lib/date-format';
import { useTranslation } from '@/context/locale-context';
import type { Locale } from '@/lib/i18n/types';
import { cn } from '@/lib/utils';

type DeadlineInputProps = {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
};

const DATE_FNS_LOCALE = {
  ua: uk,
  ru,
  en: enUS,
} as const;

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTE_STEPS = [0, 15, 30, 45];

function buildPresets(t: (key: string) => string) {
  const today = startOfDay(new Date());
  return [
    { key: 'today', label: t('common.deadlineToday'), date: today },
    { key: 'tomorrow', label: t('common.deadlineTomorrow'), date: addDays(today, 1) },
    { key: 'in3', label: t('common.deadlineIn3Days'), date: addDays(today, 3) },
    { key: 'in7', label: t('common.deadlineInWeek'), date: addDays(today, 7) },
  ] as const;
}

function minuteOptions(current: number | null): number[] {
  if (current == null || MINUTE_STEPS.includes(current)) return MINUTE_STEPS;
  return [...MINUTE_STEPS, current].sort((a, b) => a - b);
}

/** Date + optional time picker for deadline. */
export function DeadlineInput({
  value,
  onChange,
  className,
  required,
  disabled,
  id,
}: DeadlineInputProps) {
  const { t, locale } = useTranslation();
  const [open, setOpen] = useState(false);
  const parts = useMemo(() => deadlineValueToLocalParts(value), [value]);
  const selected = useMemo(() => {
    if (!parts) return undefined;
    return new Date(parts.year, parts.month, parts.day);
  }, [parts]);
  const hasTime = parts?.hours != null && parts?.minutes != null;
  const presets = useMemo(() => buildPresets(t), [t]);
  const dayPickerLocale = DATE_FNS_LOCALE[locale as Locale] ?? uk;
  const now = new Date();
  const fromYear = now.getFullYear() - 1;
  const toYear = now.getFullYear() + 5;
  const minutesList = minuteOptions(parts?.minutes ?? null);

  const time =
    hasTime && parts
      ? { hours: parts.hours as number, minutes: parts.minutes as number }
      : null;

  function emit(date: Date, nextTime: { hours: number; minutes: number } | null) {
    onChange(composeDeadlineInputValue(date.getFullYear(), date.getMonth(), date.getDate(), nextTime));
  }

  function selectDate(date: Date | undefined) {
    if (!date) {
      onChange('');
      return;
    }
    emit(date, time);
  }

  function applyPreset(date: Date) {
    emit(date, time);
  }

  function setHour(raw: string) {
    if (!selected) return;
    if (raw === '') {
      emit(selected, null);
      return;
    }
    const hours = Number(raw);
    const minutes = time?.minutes ?? 0;
    emit(selected, { hours, minutes });
  }

  function setMinute(raw: string) {
    if (!selected || !time) return;
    emit(selected, { hours: time.hours, minutes: Number(raw) });
  }

  const selectClass =
    'h-9 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <div className={cn('flex gap-1.5', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            disabled={disabled}
            aria-required={required}
            aria-label={t('common.deadlinePickAria')}
            className={cn(
              'h-10 flex-1 justify-start gap-2 px-3 font-normal',
              !selected && 'text-muted-foreground',
            )}
          >
            <CalendarIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="truncate">
              {value.trim() || t('common.deadlinePlaceholder')}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <div className="flex flex-wrap gap-1.5 border-b border-border p-2">
            {presets.map((preset) => (
              <Button
                key={preset.key}
                type="button"
                size="xs"
                variant="secondary"
                className="font-normal"
                onClick={() => applyPreset(preset.date)}
              >
                {preset.label}
              </Button>
            ))}
          </div>
          <Calendar
            mode="single"
            selected={selected}
            onSelect={selectDate}
            locale={dayPickerLocale}
            captionLayout="dropdown-buttons"
            fromYear={fromYear}
            toYear={toYear}
            initialFocus
            defaultMonth={selected ?? now}
            classNames={{
              caption_label: 'hidden',
              caption_dropdowns: 'flex items-center justify-center gap-2',
              dropdown:
                'h-8 rounded-md border border-input bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              dropdown_month: 'capitalize',
              dropdown_year: '',
              vhidden: 'sr-only',
            }}
          />
          <div className="space-y-2 border-t border-border p-3">
            <p className="text-xs text-muted-foreground">{t('common.deadlineTimeOptional')}</p>
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor={`${id ?? 'deadline'}-hour`}>
                {t('common.deadlineHour')}
              </label>
              <select
                id={`${id ?? 'deadline'}-hour`}
                className={cn(selectClass, 'min-w-[5.5rem]')}
                value={hasTime ? String(time!.hours) : ''}
                disabled={!selected}
                onChange={(e) => setHour(e.target.value)}
              >
                <option value="">{t('common.deadlineNoTime')}</option>
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, '0')}
                  </option>
                ))}
              </select>
              <span className="text-muted-foreground" aria-hidden>
                :
              </span>
              <label className="sr-only" htmlFor={`${id ?? 'deadline'}-minute`}>
                {t('common.deadlineMinute')}
              </label>
              <select
                id={`${id ?? 'deadline'}-minute`}
                className={cn(selectClass, 'min-w-[4.5rem]')}
                value={hasTime ? String(time!.minutes) : '0'}
                disabled={!selected || !hasTime}
                onChange={(e) => setMinute(e.target.value)}
              >
                {minutesList.map((m) => (
                  <option key={m} value={m}>
                    {String(m).padStart(2, '0')}
                  </option>
                ))}
              </select>
            </div>
            <Button type="button" size="sm" className="w-full" onClick={() => setOpen(false)}>
              {t('common.deadlineDone')}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      {selected && !disabled && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="h-10 w-10 shrink-0"
          aria-label={t('common.deadlineClear')}
          onClick={() => onChange('')}
        >
          <X className="h-4 w-4" aria-hidden />
        </Button>
      )}
    </div>
  );
}

export { deadlineApiToInputValue, parseDeadlineInput };
