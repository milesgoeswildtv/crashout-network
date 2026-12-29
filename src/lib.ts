import { createClient } from '@supabase/supabase-js';
const query = new URLSearchParams(window.location.search);
export const isAuthCallback = query.has('code') || query.has('error') || query.get('oauth') === 'signin'
  || /(?:^#|&)(?:access_token|type|error_description)=/.test(window.location.hash);
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const supabase = url && key ? createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce'}}) : null;
export const telegramAuthEnabled = import.meta.env.VITE_TELEGRAM_AUTH_ENABLED === 'true';
