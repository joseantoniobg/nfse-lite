// Redireciona qualquer outro host para o canônico e entrega os assets com
// cabeçalhos de segurança. O site é estático: não há rota dinâmica aqui.
const CABECALHOS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname !== env.HOST_CANONICO) {
      return Response.redirect(`https://${env.HOST_CANONICO}${url.pathname}${url.search}`, 301);
    }
    const resposta = await env.ASSETS.fetch(request);
    const r = new Response(resposta.body, resposta);
    for (const [k, v] of Object.entries(CABECALHOS)) r.headers.set(k, v);
    return r;
  },
};
