type MessageValue = string | Messages | MessageValue[];
export type Messages = { [key: string]: MessageValue };

export function getMessage(messages: Messages, key: string): string | undefined {
  const parts = key.split('.');
  let current: MessageValue | undefined = messages;

  for (const part of parts) {
    if (
      typeof current !== 'object' ||
      current === null ||
      Array.isArray(current) ||
      !(part in current)
    ) {
      return undefined;
    }
    current = current[part];
  }

  return typeof current === 'string' ? current : undefined;
}

export function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? `{${name}}`));
}
