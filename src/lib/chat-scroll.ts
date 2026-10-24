export function scrollChatEnd(target: Pick<HTMLElement,'scrollIntoView'> | null): void {
  // Explicitly discard extension/polyfill return values: React accepts only a function cleanup.
  target?.scrollIntoView({block:'end'});
}