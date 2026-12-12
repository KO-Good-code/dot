// One Typert descriptor for Host and Web. The Web bundle gets this same function at build time.
export function contract(z) {
  const input = z.strictObject({
    sessionId: z.string().regex(/^[\w-]{1,160}$/),
    op: z.string().min(1).max(40),
    args: z.record(z.string().min(1).max(30),z.union([z.string().max(3000), z.number().int(), z.boolean()]))
  })
  return {
    id: 'dotAssistant/manage', service: 'dotAssistant', namespace: 'dotAssistant', method: 'manage',
    invocation: { kind: 'direct' }, parameters: [{ name: 'request', wire: 'request', source: 'json',
      codec: { mode: 'strict', typeSymbol: 'DotRequest', create: () => input } }],
    result: { mode: 'strict', typeSymbol: 'DotResponse', create: () => z.looseObject({ok: z.boolean()}) }
  }
}
