/**
 * Resolves when the test opens the gate `name`, like a slow data request in a setup. Every caller
 * of one name waits on the same gate, and the test can see how many are waiting.
 */
export function gate(name: string): Promise<void> {
  const gates = (window as any).__gates ??= {}
  const entry = gates[name] ??= { waiting: 0 }
  entry.waiting++
  entry.promise ??= new Promise<void>(resolve => entry.open = resolve)
  return entry.promise
}
