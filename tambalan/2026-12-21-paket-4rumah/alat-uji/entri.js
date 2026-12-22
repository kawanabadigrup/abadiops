// Pembungkus uji: PINTU dan ASSETS tiruan, lalu Worker rumah yang asli.
import w from 'RUMAH_SRC';
export default { fetch(r, env, ctx) { const e = { ...env, PINTU: { fetch: async () => new Response(JSON.stringify({ success: true, switches: { [env.RUMAH]: 'supabase' } })) }, ASSETS: { fetch: async () => new Response('', { status: 404 }) } }; return w.fetch(r, e, ctx); } };
