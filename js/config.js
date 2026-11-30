// Configuración pública. La anon key es pública por diseño: la seguridad la da RLS (ver supabase/schema.sql).
// Pega aquí los valores de tu proyecto (Supabase → Project Settings → API). NUNCA pongas la service_role key.
export const SUPABASE_URL = 'https://vvdntrpiulhlplzfzfpv.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_p-edy-dPZqhYdDc0raoxIg_JdNdYac6';

// Se activa al conectar un proveedor SMS (Twilio) en Supabase → Authentication → Providers → Phone.
export const PHONE_AUTH_ENABLED = false;

export const MIN_PASSWORD = 10;
export const APP_URL = 'https://luishpaz96.github.io/gym_tracker/';

export const isConfigured = () => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

// URL de la función de Supabase que analiza fotos con IA (ver supabase/functions/scan-food/README.md).
// Por defecto sale de SUPABASE_URL (connect-src ya permite *.supabase.co). Si la función no está desplegada (404) o responde 503, la app lo avisa y ofrece el buscador de Platillos.
export const SCAN_FUNCTION_URL = SUPABASE_URL ? `${SUPABASE_URL}/functions/v1/scan-food` : '';

// Enlace de donaciones (Ko-fi, PayPal.me, Mercado Pago, etc.). Vacío = no se muestra el botón. Solo https.
export const DONATE_URL = '';
