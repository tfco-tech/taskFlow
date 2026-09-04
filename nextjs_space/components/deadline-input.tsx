'use client';

import { Input } from '@/components/ui/input';
import { deadlineApiToInputValue, parseDeadlineInput } from '@/lib/date-format';
import { cn } from '@/lib/utils';
import { useTranslation } from '@/context/locale-context';

type DeadlineInputProps = {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
};

/** Text input for deadline in DD.MM.YYYY format */
export function DeadlineInput({ value, onChange, className, required, disabled, id }: DeadlineInputProps) {
  const { t } = useTranslation();

  return (
    <Input
      id={id}
      type="text"
      inputMode="numeric"
      placeholder={t('common.deadlinePlaceholder')}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(className)}
      required={required}
      disabled={disabled}
      pattern="\d{1,2}[./]\d{1,2}[./]\d{4}"
      title={t('common.deadlineFormatHint')}
    />
  );
}

export { deadlineApiToInputValue, parseDeadlineInput };
